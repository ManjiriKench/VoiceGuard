import { useCallback, useEffect, useRef, useState } from 'react';

export interface AudioMonitorHandle {
  isMicActive: boolean;
  micError: string | null;
  analyser: AnalyserNode | null;
  getCurrentEnergy: () => number;
  startMic: () => Promise<boolean>;
  stopMic: () => void;
}

/**
 * Manages live microphone capture via the Web Audio API.
 * Privacy guarantee: never writes audio to disk or persists raw PCM buffers.
 * Tracks are immediately released on stop or unmount.
 */
export function useAudioMonitor(): AudioMonitorHandle {
  const [isMicActive, setIsMicActive] = useState(false);
  const [micError, setMicError] = useState<string | null>(null);
  const [analyser, setAnalyser] = useState<AnalyserNode | null>(null);

  const streamRef = useRef<MediaStream | null>(null);
  const contextRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);

  const stopMic = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (contextRef.current) {
      void contextRef.current.close().catch(() => {});
      contextRef.current = null;
    }
    analyserRef.current = null;
    setAnalyser(null);
    setIsMicActive(false);
  }, []);

  const startMic = useCallback(async (): Promise<boolean> => {
    setMicError(null);
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setMicError('Microphone API is unavailable in this browser context. Use HTTPS or localhost, or switch to a simulated call sample.');
      return false;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: false,
          autoGainControl: false,
        },
      });
      const audioCtx = new AudioContext();
      const source = audioCtx.createMediaStreamSource(stream);
      const node = audioCtx.createAnalyser();
      node.fftSize = 512;
      node.smoothingTimeConstant = 0.72;
      source.connect(node);

      streamRef.current = stream;
      contextRef.current = audioCtx;
      analyserRef.current = node;
      setAnalyser(node);
      setIsMicActive(true);
      return true;
    } catch (err) {
      const msg =
        err instanceof DOMException && err.name === 'NotAllowedError'
          ? 'Microphone permission denied. Grant permission or select a simulated call stream.'
          : 'Unable to access microphone device. Switch to a simulated call stream or audio upload.';
      setMicError(msg);
      stopMic();
      return false;
    }
  }, [stopMic]);

  const getCurrentEnergy = useCallback((): number => {
    const node = analyserRef.current;
    if (!node) return 0;
    const arr = new Uint8Array(node.frequencyBinCount);
    node.getByteTimeDomainData(arr);
    let sumSq = 0;
    for (let i = 0; i < arr.length; i++) {
      const v = (arr[i] - 128) / 128;
      sumSq += v * v;
    }
    return Math.sqrt(sumSq / arr.length);
  }, []);

  useEffect(() => {
    return () => {
      stopMic();
    };
  }, [stopMic]);

  return {
    isMicActive,
    micError,
    analyser,
    getCurrentEnergy,
    startMic,
    stopMic,
  };
}
