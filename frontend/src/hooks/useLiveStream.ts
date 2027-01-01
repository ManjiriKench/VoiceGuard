import { useCallback, useEffect, useRef, useState } from 'react';
import { getToken, getWsBaseUrl, request } from '@/services/api';
import type { InferenceResult, LanguageCode, TransactionContext } from '@/types/voiceguard';

export type LiveSource = 'live_mic' | 'tab_audio' | 'file_stream';

interface StartOptions {
  source: LiveSource;
  file?: File | null;
  sourceLabel: string;
  language: LanguageCode;
  context: TransactionContext;
  speakerCheck: boolean;
  onResult: (result: InferenceResult) => void;
  onNotice: (severity: 'info' | 'warning' | 'success' | 'critical', message: string) => void;
}

const SAMPLE_RATE = 16000;

/** Captures real audio and streams it to the backend as 16 kHz PCM. Nothing is stored in the browser. */
export function useLiveStream() {
  const [analyser, setAnalyser] = useState<AnalyserNode | null>(null);
  const audioRef = useRef<AudioContext | null>(null);
  const mediaRef = useRef<MediaStream | null>(null);
  const playerRef = useRef<HTMLAudioElement | null>(null);
  const socketRef = useRef<WebSocket | null>(null);
  const sessionRef = useRef<string | null>(null);

  const release = useCallback(() => {
    mediaRef.current?.getTracks().forEach((track) => track.stop());
    mediaRef.current = null;
    if (playerRef.current) {
      playerRef.current.pause();
      URL.revokeObjectURL(playerRef.current.src);
      playerRef.current = null;
    }
    void audioRef.current?.close().catch(() => {});
    audioRef.current = null;
    socketRef.current?.close();
    socketRef.current = null;
    setAnalyser(null);
  }, []);

  useEffect(() => release, [release]);

  /** Returns the server session id. Throws with a readable message if capture or connection fails. */
  const start = useCallback(
    async (options: StartOptions): Promise<string> => {
      release();
      const audio = new AudioContext({ sampleRate: SAMPLE_RATE });
      audioRef.current = audio;
      let input: AudioNode;

      try {
        if (options.source === 'file_stream') {
          if (!options.file) throw new Error('Choose an audio file to play as the call.');
          const player = new Audio(URL.createObjectURL(options.file));
          playerRef.current = player;
          input = audio.createMediaElementSource(player);
          input.connect(audio.destination); // let the room hear the "call"
        } else {
          const stream =
            options.source === 'tab_audio'
              ? await navigator.mediaDevices.getDisplayMedia({ video: true, audio: true })
              : await navigator.mediaDevices.getUserMedia({
                  audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
                });
          mediaRef.current = stream;
          if (stream.getAudioTracks().length === 0) {
            throw new Error('No audio was shared. Pick the call tab and tick "Also share tab audio".');
          }
          stream.getVideoTracks().forEach((track) => track.stop());
          input = audio.createMediaStreamSource(new MediaStream(stream.getAudioTracks()));
        }

        const session = await request<{ id: string }>('/api/sessions', {
          method: 'POST',
          json: {
            source_label: options.sourceLabel,
            language: options.language,
            context: options.context,
            speaker_check: options.speakerCheck,
          },
        });
        sessionRef.current = session.id;

        await audio.audioWorklet.addModule('/pcm-worklet.js');
        const sender = new AudioWorkletNode(audio, 'pcm-sender');
        const meter = audio.createAnalyser();
        meter.fftSize = 512;
        input.connect(meter);
        input.connect(sender);
        // a silent path to the output keeps the browser pulling audio through the worklet
        const mute = audio.createGain();
        mute.gain.value = 0;
        sender.connect(mute).connect(audio.destination);
        setAnalyser(meter);

        const socket = new WebSocket(`${getWsBaseUrl()}/ws/sessions/${session.id}`);
        socketRef.current = socket;
        await new Promise<void>((resolve, reject) => {
          socket.onopen = () => {
            socket.send(JSON.stringify({ type: 'auth', token: getToken() }));
            resolve();
          };
          socket.onerror = () => reject(new Error('Could not open the live connection to the backend.'));
        });

        socket.onmessage = (event) => {
          const message = JSON.parse(event.data);
          if (message.type === 'challenge') {
            options.onNotice(
              message.passed ? 'success' : 'critical',
              message.passed ? 'Challenge phrase repeated correctly.' : 'Challenge phrase FAILED.'
            );
          } else if (!message.type) {
            options.onResult({ ...(message as InferenceResult), is_simulated: false });
          }
        };
        socket.onclose = () => {
          if (socketRef.current === socket) {
            options.onNotice('warning', 'Live connection closed. Press Stop to save what was analysed.');
          }
        };

        sender.port.onmessage = (event) => {
          if (socket.readyState === WebSocket.OPEN) socket.send(event.data as ArrayBuffer);
        };

        if (playerRef.current) {
          playerRef.current.onended = () => options.onNotice('info', 'Audio file finished. Press Stop to save.');
          await playerRef.current.play();
        }
        return session.id;
      } catch (error) {
        release();
        throw error;
      }
    },
    [release]
  );

  /** Stops capture and asks the server for the verdict. */
  const stop = useCallback(
    async (save: boolean) => {
      const id = sessionRef.current;
      sessionRef.current = null;
      release();
      if (!id) return null;
      return request<{
        session: { id: string; risk_level: string } | null;
        incident: { id: string } | null;
        transaction: { id: string } | null;
      }>(`/api/sessions/${id}/end`, { method: 'POST', json: { save } });
    },
    [release]
  );

  const challenge = useCallback(async () => {
    const id = sessionRef.current;
    if (!id) return null;
    return request<{ phrase: string; seconds: number }>(`/api/sessions/${id}/challenge`, { method: 'POST' });
  }, []);

  const checkChallenge = useCallback(() => {
    socketRef.current?.send(JSON.stringify({ type: 'check_challenge' }));
  }, []);

  return { analyser, start, stop, challenge, checkChallenge };
}
