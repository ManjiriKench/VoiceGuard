import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  Fingerprint,
  Lock,
  Mic,
  Radio,
  ShieldAlert,
  ShieldCheck,
  Square,
  Volume2,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  AudioQualityBadge,
  Button,
  PageHeader,
  RiskBadge,
} from '@/components/ui';
import { RiskGauge } from '@/components/RiskGauge';
import { WaveformCanvas } from '@/components/WaveformCanvas';
import { SpotlightCard } from '@/components/SpotlightCard';
import { useAudioMonitor } from '@/hooks/useAudioMonitor';
import { useVoiceGuard } from '@/services/store';
import { simulateStreamWindow } from '@/services/api';
import { useLiveStream, type LiveSource } from '@/hooks/useLiveStream';
import { getContextSensitivity } from '@/services/riskEngine';
import type {
  InferenceResult,
  LanguageCode,
  MonitoringSession,
  RiskLevel,
  TimelineEvent,
  TransactionContext,
} from '@/types/voiceguard';
import { formatDuration, formatINR, formatTime, getActionLabel, riskColorHex } from '@/utils/format';
import { cn } from '@/utils/cn';

type SimulatedScenario = 'cfo_clone' | 'genuine_call' | 'noisy_uncertain' | 'live_mic';
type SourceOption = SimulatedScenario | 'tab_audio' | 'file_stream';

/** Sources offered when the backend is connected: every one of them sends real audio. */
const LIVE_SOURCE_OPTIONS: Array<{ id: LiveSource; label: string; sub: string }> = [
  { id: 'live_mic', label: 'Live Microphone', sub: 'Someone speaking in the room' },
  { id: 'tab_audio', label: 'Call in a Browser Tab', sub: 'Meet, Zoom or WhatsApp Web audio' },
  { id: 'file_stream', label: 'Play a Recording', sub: 'Streams a file as if it were a call' },
];

const SOURCE_OPTIONS: Array<{
  id: SourceOption;
  label: string;
  sub: string;
}> = [
    {
      id: 'cfo_clone',
      label: 'CFO Impersonation Call',
      sub: 'Simulated synthetic stream · ₹15L request',
    },
    {
      id: 'genuine_call',
      label: 'Genuine Executive Call',
      sub: 'Clean human baseline stream',
    },
    {
      id: 'noisy_uncertain',
      label: 'Noisy / Poor Audio Line',
      sub: 'Tests insufficient-evidence handling',
    },
    {
      id: 'live_mic',
      label: 'Live Microphone',
      sub: 'Real browser capture (not stored)',
    },
  ];

export function LiveMonitoringPage() {
  const {
    health,
    thresholds,
    privacy,
    addSession,
    addIncident,
    addTransaction,
    pushToast,
    live,
    refreshData,
  } = useVoiceGuard();
  const liveStream = useLiveStream();
  const navigate = useNavigate();
  const { analyser, micError, getCurrentEnergy, startMic, stopMic } = useAudioMonitor();

  const [source, setSource] = useState<SourceOption>('cfo_clone');
  const [language, setLanguage] = useState<LanguageCode>('en');
  const [speakerEnabled, setSpeakerEnabled] = useState(false);
  const [micConsentGiven, setMicConsentGiven] = useState(false);
  const [showEventLog, setShowEventLog] = useState(false);
  const [showContextForm, setShowContextForm] = useState(false);

  const [isMonitoring, setIsMonitoring] = useState(false);
  const [callFile, setCallFile] = useState<File | null>(null);
  const [captureError, setCaptureError] = useState<string | null>(null);
  const [challengePhrase, setChallengePhrase] = useState<string | null>(null);
  const isLiveRef = useRef(false);
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [connectionState, setConnectionState] = useState<'IDLE' | 'CONNECTING' | 'STREAMING' | 'SIMULATED'>('IDLE');
  const [processingState, setProcessingState] = useState<'Idle' | 'Buffering speech' | 'Running inference' | 'Stopped'>('Idle');

  const [context, setContext] = useState<TransactionContext>({
    claimed_caller: 'Rajesh Kulkarni',
    claimed_role: 'Company CFO',
    transaction_amount: 1500000,
    transaction_purpose: 'Urgent off-cycle vendor payment',
    caller_known: true,
    urgency_claimed: true,
    confidentiality_requested: true,
    independent_verification_completed: false,
  });

  const [latestResult, setLatestResult] = useState<InferenceResult | null>(null);
  const [results, setResults] = useState<InferenceResult[]>([]);
  const [events, setEvents] = useState<TimelineEvent[]>([]);

  const timerRef = useRef<number | null>(null);
  const windowTimerRef = useRef<number | null>(null);
  const startedAtRef = useRef<string | null>(null);
  const elapsedRef = useRef(0);
  const seqRef = useRef(0);
  const lastRiskRef = useRef<RiskLevel | null>(null);
  const latestResultRef = useRef<InferenceResult | null>(null);
  const resultsRef = useRef<InferenceResult[]>([]);
  const eventsRef = useRef<TimelineEvent[]>([]);

  useEffect(() => {
    latestResultRef.current = latestResult;
  }, [latestResult]);
  useEffect(() => {
    resultsRef.current = results;
  }, [results]);
  useEffect(() => {
    eventsRef.current = events;
  }, [events]);

  const appendEvent = useCallback(
    (severity: TimelineEvent['severity'], category: TimelineEvent['category'], message: string) => {
      const ev: TimelineEvent = {
        id: `EV-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        timestamp: new Date().toISOString(),
        severity,
        category,
        message,
      };
      setEvents((prev) => [ev, ...prev].slice(0, 60));
    },
    []
  );

  const applyInferenceResult = useCallback(
    (res: InferenceResult) => {
      setLatestResult(res);
      setResults((prev) => [...prev.slice(-39), res]);
      setProcessingState('Running inference');

      if (lastRiskRef.current !== res.risk_level) {
        lastRiskRef.current = res.risk_level;
        const sev =
          res.risk_level === 'HIGH'
            ? 'critical'
            : res.risk_level === 'VERIFY'
              ? 'warning'
              : res.risk_level === 'LOW'
                ? 'success'
                : 'info';
        appendEvent(
          sev,
          'RISK',
          `Risk state changed to ${res.risk_level}${res.risk_index !== null ? ` (index ${res.risk_index})` : ''} · latency ${res.analysis_latency_ms}ms`
        );

        if (res.risk_level === 'HIGH') {
          appendEvent('critical', 'POLICY', 'High-risk threshold crossed — independent verification required before transaction approval.');
        }
      }
    },
    [appendEvent]
  );

  // never leave a simulated scenario selected while the real backend is connected
  useEffect(() => {
    const isLiveSource = LIVE_SOURCE_OPTIONS.some((option) => option.id === source);
    if (live && !isLiveSource) setSource('live_mic');
    if (!live && (source === 'tab_audio' || source === 'file_stream')) setSource('cfo_clone');
  }, [live, source]);

  const stopLive = async (save: boolean) => {
    isLiveRef.current = false;
    if (timerRef.current) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    setIsMonitoring(false);
    setConnectionState('IDLE');
    setProcessingState('Stopped');
    setChallengePhrase(null);
    try {
      const ended = await liveStream.stop(save);
      appendEvent('info', 'SYSTEM', 'Monitoring stopped. Transient audio buffer cleared.');
      if (ended?.session) {
        pushToast({
          title: ended.incident ? 'Incident & payment hold logged' : 'Session saved',
          description: ended.incident
            ? `${ended.incident.id} created from ${ended.session.id}. Audio discarded.`
            : `${ended.session.id}: ${ended.session.risk_level}. Metadata only, audio discarded.`,
          variant: ended.incident ? 'warning' : 'success',
        });
      }
    } catch (error) {
      pushToast({ title: 'Could not save session', description: (error as Error).message, variant: 'error' });
    }
    await refreshData();
  };

  const startLive = async () => {
    setCaptureError(null);
    setLatestResult(null);
    setResults([]);
    setEvents([]);
    setElapsedSec(0);
    elapsedRef.current = 0;
    lastRiskRef.current = null;
    setConnectionState('CONNECTING');
    try {
      const id = await liveStream.start({
        source: source as LiveSource,
        file: callFile,
        sourceLabel: LIVE_SOURCE_OPTIONS.find((option) => option.id === source)?.label || source,
        language,
        context,
        speakerCheck: speakerEnabled,
        onResult: applyInferenceResult,
        onNotice: (severity, message) => appendEvent(severity, 'SYSTEM', message),
      });
      isLiveRef.current = true;
      setSessionId(id);
      setIsMonitoring(true);
      setConnectionState('STREAMING');
      setProcessingState('Buffering speech');
      appendEvent('success', 'SYSTEM', `Live session ${id}: audio is streaming to the detection model.`);
      timerRef.current = window.setInterval(() => {
        elapsedRef.current += 1;
        setElapsedSec(elapsedRef.current);
      }, 1000);
    } catch (error) {
      setConnectionState('IDLE');
      const message =
        error instanceof DOMException && error.name === 'NotAllowedError'
          ? 'Permission to capture audio was not granted.'
          : (error as Error).message;
      setCaptureError(message);
    }
  };

  const handleChallenge = async () => {
    try {
      const issued = await liveStream.challenge();
      if (!issued) return;
      setChallengePhrase(issued.phrase);
      appendEvent('info', 'POLICY', `Ask the caller to say: "${issued.phrase}"`);
    } catch (error) {
      pushToast({ title: 'Challenge unavailable', description: (error as Error).message, variant: 'error' });
    }
  };

  const handleStop = useCallback(
    (saveRecord = true) => {
      if (timerRef.current) {
        window.clearInterval(timerRef.current);
        timerRef.current = null;
      }
      if (windowTimerRef.current) {
        window.clearInterval(windowTimerRef.current);
        windowTimerRef.current = null;
      }
      stopMic();
      setIsMonitoring(false);
      setConnectionState('IDLE');
      setProcessingState('Stopped');

      if (saveRecord && sessionId && startedAtRef.current) {
        const finalRes = latestResultRef.current;
        const finalRisk = finalRes?.risk_level ?? 'INSUFFICIENT_EVIDENCE';
        const now = new Date().toISOString();
        const sourceObj = SOURCE_OPTIONS.find((s) => s.id === source);
        const sessionObj: MonitoringSession = {
          id: sessionId,
          title:
            source === 'cfo_clone'
              ? `Live check — ${context.claimed_role} (${formatINR(context.transaction_amount)})`
              : `${sourceObj?.label || 'Live monitoring'} session`,
          mode: 'live_monitoring',
          status: 'COMPLETED',
          started_at: startedAtRef.current,
          ended_at: now,
          duration_sec: elapsedRef.current,
          source_label: sourceObj?.label || source,
          language,
          model_version: finalRes?.model_version || 'sim-baseline-v0 (not real AI)',
          audio_quality: finalRes?.audio_quality || 'insufficient_evidence',
          latest_synthetic_score: finalRes?.synthetic_score ?? null,
          latest_speaker_similarity: finalRes?.speaker_similarity ?? null,
          risk_index: finalRes?.risk_index ?? null,
          risk_level: finalRisk,
          recommended_action: finalRes?.recommended_action || 'RECHECK_AUDIO_OR_VERIFY',
          evidence: finalRes?.evidence || ['Session ended before usable speech window completed'],
          analysis_latency_ms: finalRes?.analysis_latency_ms ?? null,
          context: { ...context },
          timeline: resultsRef.current,
          events: eventsRef.current,
          audio_retained: false,
          is_simulated: !health.reachable,
        };
        addSession(sessionObj);

        if (finalRisk === 'HIGH' || finalRisk === 'VERIFY') {
          const incId = `INC-${new Date().getFullYear()}-${String(Math.floor(100 + Math.random() * 899))}`;
          const txId = context.transaction_amount > 0 ? `TXN-${Date.now().toString().slice(-5)}` : null;

          if (txId) {
            addTransaction({
              id: txId,
              session_id: sessionId,
              reference: `LIVE-${sessionId}`,
              claimed_caller: context.claimed_caller,
              claimed_role: context.claimed_role,
              beneficiary: 'Pending beneficiary verification',
              purpose: context.transaction_purpose,
              amount: context.transaction_amount,
              currency: 'INR',
              risk_level: finalRisk,
              risk_index: finalRes?.risk_index ?? null,
              synthetic_score: finalRes?.synthetic_score ?? null,
              speaker_similarity: finalRes?.speaker_similarity ?? null,
              context_sensitivity: getContextSensitivity(context),
              status: 'PAUSED',
              policy_reason: `Paused automatically from live monitoring session ${sessionId} (${finalRisk}).`,
              verification_method: null,
              verification_notes: '',
              verified_at: null,
              approved_at: null,
              created_at: now,
              updated_at: now,
              is_simulated: !health.reachable,
            });
          }

          addIncident({
            id: incId,
            session_id: sessionId,
            transaction_id: txId,
            title: `${finalRisk === 'HIGH' ? 'High-risk' : 'Verification-required'} live call — ${context.claimed_role}`,
            claimed_caller: `${context.claimed_caller} (${context.claimed_role})`,
            mode: 'live_monitoring',
            created_at: startedAtRef.current,
            updated_at: now,
            status: finalRisk === 'HIGH' ? 'PENDING_VERIFICATION' : 'OPEN',
            risk_level: finalRisk,
            risk_index: finalRes?.risk_index ?? null,
            synthetic_score: finalRes?.synthetic_score ?? null,
            speaker_similarity: finalRes?.speaker_similarity ?? null,
            audio_quality: finalRes?.audio_quality || 'usable',
            model_version: finalRes?.model_version || 'sim-baseline-v0 (not real AI)',
            recommended_action: finalRes?.recommended_action || 'INDEPENDENT_VERIFICATION',
            evidence: finalRes?.evidence || [],
            transaction_amount: context.transaction_amount > 0 ? context.transaction_amount : null,
            transaction_decision: txId ? 'PAUSED' : null,
            resolution_notes: '',
            assigned_to: 'Unassigned',
            risk_history: resultsRef.current
              .filter((_, i, arr) => i === 0 || i === arr.length - 1 || i % 3 === 0)
              .map((r) => ({
                timestamp: r.timestamp,
                risk_index: r.risk_index,
                risk_level: r.risk_level,
                reason: r.evidence[0] || 'Window evaluation',
              })),
            audio_retained: false,
            is_simulated: !health.reachable,
          });

          pushToast({
            title: 'Incident & transaction hold logged',
            description: `${incId} created from ${sessionId}. Audio buffer discarded.`,
            variant: finalRisk === 'HIGH' ? 'warning' : 'info',
          });
        } else {
          pushToast({
            title: 'Session saved',
            description: `${sessionId} recorded to history (metadata only, audio discarded).`,
            variant: 'success',
          });
        }
      }

      appendEvent('info', 'SYSTEM', 'Monitoring stopped. Transient audio buffer cleared.');
    },
    [
      addIncident,
      addSession,
      addTransaction,
      appendEvent,
      context,
      health.reachable,
      language,
      pushToast,
      sessionId,
      source,
      stopMic,
    ]
  );

  useEffect(() => {
    return () => {
      if (timerRef.current) window.clearInterval(timerRef.current);
      if (windowTimerRef.current) window.clearInterval(windowTimerRef.current);
      stopMic();
    };
  }, [stopMic]);

  const handleStart = async () => {
    if (source === 'live_mic' && privacy.require_mic_consent_banner && !micConsentGiven) {
      pushToast({
        title: 'Consent required',
        description: 'Confirm microphone permission notice before starting live capture.',
        variant: 'warning',
      });
      return;
    }

    if (live) {
      await startLive();
      return;
    }

    if (source === 'live_mic') {
      const ok = await startMic();
      if (!ok) return;
    }

    const id = `VG-${String(Math.floor(1000 + Math.random() * 8999))}`;
    setSessionId(id);
    setElapsedSec(0);
    elapsedRef.current = 0;
    seqRef.current = 0;
    lastRiskRef.current = null;
    startedAtRef.current = new Date().toISOString();
    setLatestResult(null);
    setResults([]);
    setEvents([]);
    setIsMonitoring(true);
    setProcessingState('Buffering speech');

    appendEvent('info', 'SYSTEM', `Monitoring session ${id} initialized (transient audio mode).`);

    setConnectionState('SIMULATED');
    appendEvent('warning', 'AI', 'Backend offline — streaming simulated inference windows for UI walkthrough.');

    timerRef.current = window.setInterval(() => {
      elapsedRef.current += 1;
      setElapsedSec(elapsedRef.current);
    }, 1000);

    // Emit initial buffering state & subsequent sliding window updates
    const runTick = () => {
      seqRef.current += 1;
      const win = simulateStreamWindow({
        sessionId: id,
        sequence: seqRef.current,
        elapsedSec: elapsedRef.current,
        scenario: source as SimulatedScenario,
        micEnergy: source === 'live_mic' ? getCurrentEnergy() : undefined,
        context,
        thresholds,
        speakerEnabled,
      });
      applyInferenceResult(win);
    };

    window.setTimeout(runTick, 800);
    windowTimerRef.current = window.setInterval(runTick, Math.round(thresholds.hop_seconds * 1000));
  };

  const handleProtectTransaction = async () => {
    if (live) {
      // the server creates the held payment from what it measured
      if (isMonitoring) await stopLive(true);
      navigate('/transactions');
      return;
    }
    const txId = `TXN-LIVE-${Date.now().toString().slice(-5)}`;
    const now = new Date().toISOString();
    const currentRisk = latestResult?.risk_level ?? 'VERIFY';
    addTransaction({
      id: txId,
      session_id: sessionId,
      reference: `NEFT-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-LIVE`,
      claimed_caller: context.claimed_caller,
      claimed_role: context.claimed_role,
      beneficiary: 'Vendor awaiting verification',
      purpose: context.transaction_purpose,
      amount: context.transaction_amount,
      currency: 'INR',
      risk_level: currentRisk,
      risk_index: latestResult?.risk_index ?? null,
      synthetic_score: latestResult?.synthetic_score ?? null,
      speaker_similarity: latestResult?.speaker_similarity ?? null,
      context_sensitivity: getContextSensitivity(context),
      status: currentRisk === 'LOW' ? 'ALLOWED' : 'PAUSED',
      policy_reason: `Created directly from Live Monitoring (${sessionId || 'preview'}).`,
      verification_method: null,
      verification_notes: '',
      verified_at: null,
      approved_at: null,
      created_at: now,
      updated_at: now,
      is_simulated: !health.reachable,
    });
    if (isMonitoring) handleStop(false);
    navigate('/transactions');
  };

  const chartData = results.map((r) => ({
    label: `${r.window_end_sec ?? r.sequence}s`,
    risk: r.risk_index,
    synthetic: r.synthetic_score !== null ? Math.round(r.synthetic_score * 100) : null,
  }));

  const currentRisk: RiskLevel = latestResult?.risk_level ?? 'INSUFFICIENT_EVIDENCE';
  const ctxSensitivity = getContextSensitivity(context);

  return (
    <div>
      <PageHeader
        title="Live Monitoring"
        description="Real-time audio stream capture, sliding-window synthetic speech assessment, dynamic risk scoring, and prevention triggers."
        badge={
          isMonitoring ? (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-rose-500/40 bg-rose-500/15 px-3 py-0.5 text-xs font-mono font-semibold text-rose-300">
              <span className="relative flex h-2 w-2">
                <span className="animate-pulse-ring absolute inline-flex h-full w-full rounded-full bg-rose-400" />
                <span className="relative inline-flex rounded-full h-2 w-2 bg-rose-500" />
              </span>
              MONITORING · {formatDuration(elapsedSec)}
            </span>
          ) : (
            <span className="rounded-full border border-neutral-700 bg-neutral-900 px-2.5 py-0.5 text-xs text-neutral-400">
              Standby
            </span>
          )
        }
        actions={
          !isMonitoring ? (
            <Button size="lg" onClick={handleStart}>
              <Radio className="h-4 w-4" />
              Start Monitoring
            </Button>
          ) : (
            <Button variant="danger" size="lg" onClick={() => (isLiveRef.current ? void stopLive(true) : handleStop(true))}>
              <Square className="h-4 w-4" />
              Stop &amp; Save Session
            </Button>
          )
        }
      />

      {/* Alert Banner when High Risk or Verify */}
      {latestResult && (latestResult.risk_level === 'HIGH' || latestResult.risk_level === 'VERIFY') ? (
        <div
          className={cn(
            'mb-5 rounded-xl border p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4',
            latestResult.risk_level === 'HIGH'
              ? 'border-rose-500/40 bg-rose-500/12'
              : 'border-amber-500/35 bg-amber-500/10'
          )}
        >
          <div className="flex items-start gap-3">
            {latestResult.risk_level === 'HIGH' ? (
              <ShieldAlert className="h-5 w-5 text-rose-300 shrink-0 mt-0.5" />
            ) : (
              <AlertTriangle className="h-5 w-5 text-amber-300 shrink-0 mt-0.5" />
            )}
            <div>
              <p className="text-sm font-semibold text-white">
                {latestResult.risk_level === 'HIGH'
                  ? 'Security Warning — Potential Voice Impersonation'
                  : 'Verification Recommended Before Sensitive Action'}
              </p>
              <p className="text-xs text-neutral-200/90 mt-0.5">
                {getActionLabel(latestResult.recommended_action)}
              </p>
            </div>
          </div>
          <Button
            variant={latestResult.risk_level === 'HIGH' ? 'danger' : 'secondary'}
            size="sm"
            onClick={handleProtectTransaction}
            className="shrink-0"
          >
            <Lock className="h-3.5 w-3.5" />
            Pause {formatINR(context.transaction_amount)} Transfer
            <ArrowRight className="h-3.5 w-3.5" />
          </Button>
        </div>
      ) : null}

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        {/* LEFT MAIN COLUMN */}
        <div className="xl:col-span-8 space-y-5">
          {/* Source Selector & Live Waveform Card */}
          <div className="vg-card p-5">
            <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
              <div className="flex items-center gap-2 text-xs text-neutral-300 flex-wrap">
                <span className="inline-flex items-center gap-1.5 rounded-md border border-neutral-700/80 bg-neutral-900 px-2 py-1 font-mono text-[11px]">
                  <span
                    className={cn(
                      'h-1.5 w-1.5 rounded-full',
                      connectionState === 'STREAMING'
                        ? 'bg-emerald-400'
                        : connectionState === 'SIMULATED'
                          ? 'bg-amber-400'
                          : 'bg-neutral-500'
                    )}
                  />
                  {connectionState === 'STREAMING'
                    ? 'WS LIVE'
                    : connectionState === 'SIMULATED'
                      ? 'SIM STREAM'
                      : connectionState}
                </span>
                <span className="rounded-md border border-neutral-700/80 bg-neutral-900 px-2 py-1 font-mono text-[11px] text-neutral-300">
                  {processingState}
                </span>
                {latestResult ? <AudioQualityBadge quality={latestResult.audio_quality} /> : null}
                {latestResult ? (
                  <span className="rounded-md border border-neutral-800 bg-neutral-900/70 px-2 py-1 font-mono text-[11px] text-neutral-200 tabular-nums">
                    {latestResult.analysis_latency_ms} ms
                  </span>
                ) : null}
              </div>

              <div className="flex items-center gap-2">
                <select
                  value={language}
                  onChange={(e) => setLanguage(e.target.value as LanguageCode)}
                  disabled={isMonitoring}
                  className="rounded-lg border border-neutral-700/80 bg-neutral-900 px-2.5 py-1 text-xs text-neutral-200 focus:outline-none focus:border-neutral-300/60"
                >
                  <option value="en">English (en)</option>
                  <option value="hi">Hindi pilot (hi)</option>
                  <option value="mr">Marathi pilot (mr)</option>
                </select>
                <span className="font-mono text-sm font-semibold text-white tabular-nums px-2 py-0.5 rounded bg-neutral-900 border border-neutral-800">
                  {formatDuration(elapsedSec)}
                </span>
              </div>
            </div>

            {/* Source cards */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 mb-4">
              {(live ? LIVE_SOURCE_OPTIONS : SOURCE_OPTIONS).map((opt) => {
                const selected = source === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    disabled={isMonitoring}
                    onClick={() => setSource(opt.id)}
                    className={cn(
                      'text-left rounded-xl border p-3 transition-all cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed',
                      selected
                        ? 'border-[#9F1239]/60 bg-[#9F1239]/15'
                        : 'border-[#232327] bg-[#111114] hover:border-[#3A3A42]'
                    )}
                  >
                    <div className="flex items-center gap-2">
                      {opt.id === 'live_mic' ? (
                        <Mic className={cn('h-3.5 w-3.5', selected ? 'text-[#F4F4F5]' : 'text-neutral-500')} />
                      ) : (
                        <Volume2 className={cn('h-3.5 w-3.5', selected ? 'text-[#F4F4F5]' : 'text-neutral-500')} />
                      )}
                      <p className="text-xs font-semibold text-white">{opt.label}</p>
                    </div>
                    <p className="mt-1.5 text-[11px] text-neutral-400 leading-snug">{opt.sub}</p>
                  </button>
                );
              })}
            </div>

            {source === 'live_mic' && privacy.require_mic_consent_banner ? (
              <label className="mb-4 flex items-start gap-2.5 rounded-lg border border-[#9F1239]/30 bg-[#9F1239]/12 px-3.5 py-2.5 text-xs text-neutral-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={micConsentGiven}
                  onChange={(e) => setMicConsentGiven(e.target.checked)}
                  className="mt-0.5 rounded border-neutral-600 accent-[#9F1239]"
                />
                <span>
                  I confirm all participants consent to live microphone analysis. Audio is processed transiently in
                  memory and <strong>not stored</strong> by default.
                </span>
              </label>
            ) : null}

            {live && source === 'file_stream' ? (
              <input
                type="file"
                accept="audio/*,.wav,.mp3,.m4a,.ogg,.webm"
                disabled={isMonitoring}
                onChange={(e) => setCallFile(e.target.files?.[0] ?? null)}
                className="mb-4 block w-full text-xs text-neutral-300 file:mr-3 file:rounded-lg file:border-0 file:bg-neutral-800 file:px-3 file:py-1.5 file:text-xs file:text-white"
              />
            ) : null}

            {micError || captureError ? (
              <div className="mb-4 rounded-lg border border-rose-500/35 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-200">
                {captureError || micError}
              </div>
            ) : null}

            {/* Live Waveform */}
            <WaveformCanvas
              isActive={isMonitoring}
              analyser={live ? liveStream.analyser : source === 'live_mic' ? analyser : null}
              mode={live || source === 'live_mic' ? 'live' : 'simulated'}
              riskLevel={currentRisk}
              height={156}
            />

            {live && isMonitoring ? (
              <div className="mt-3 rounded-lg border border-neutral-800 bg-neutral-900/70 p-3 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-xs font-semibold text-white">Challenge the caller</p>
                  <p className="text-[11px] text-neutral-400">
                    {challengePhrase ? (
                      <>
                        Ask them to say: <strong className="text-base text-white">{challengePhrase}</strong>
                      </>
                    ) : (
                      'A recording cannot repeat a phrase chosen just now. Live voice changers still can.'
                    )}
                  </p>
                </div>
                <div className="flex gap-2">
                  <Button variant="secondary" size="sm" onClick={handleChallenge}>
                    New phrase
                  </Button>
                  <Button
                    size="sm"
                    disabled={!challengePhrase}
                    onClick={() => {
                      liveStream.checkChallenge();
                      setChallengePhrase(null);
                    }}
                  >
                    Check answer
                  </Button>
                </div>
              </div>
            ) : null}

            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-[11px] text-neutral-400">
              <span>
                Window: {thresholds.window_seconds}s · Hop: {thresholds.hop_seconds}s · Min speech:{' '}
                {thresholds.min_speech_seconds}s
              </span>
              <span className="font-mono">
                Model: {latestResult?.model_version || health.model_version}
              </span>
            </div>
          </div>

          {/* Live Risk Timeline Chart */}
          <div className="vg-card p-5">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h2 className="text-sm font-semibold text-white">Risk &amp; Synthetic Score Timeline</h2>
                <p className="text-xs text-neutral-400">Updated dynamically as each sliding audio window completes</p>
              </div>
              <div className="flex items-center gap-4 text-[11px] text-neutral-400">
                <span className="flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-full bg-rose-400" />
                  Risk Index
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-full bg-neutral-300" />
                  Synthetic %
                </span>
              </div>
            </div>

            <div className="h-56 w-full">
              {chartData.length > 0 ? (
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={chartData}>
                    <defs>
                      <linearGradient id="vgRiskGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor={riskColorHex(currentRisk)} stopOpacity={0.35} />
                        <stop offset="95%" stopColor={riskColorHex(currentRisk)} stopOpacity={0} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid stroke="rgba(255, 255, 255,0.08)" vertical={false} />
                    <XAxis dataKey="label" tick={{ fill: '#8A8A8A', fontSize: 11 }} axisLine={false} tickLine={false} />
                    <YAxis domain={[0, 100]} tick={{ fill: '#8A8A8A', fontSize: 11 }} axisLine={false} tickLine={false} width={30} />
                    <ReferenceLine y={thresholds.high_min} stroke="#F43F5E" strokeDasharray="4 4" strokeOpacity={0.5} />
                    <ReferenceLine y={thresholds.low_max} stroke="#F59E0B" strokeDasharray="4 4" strokeOpacity={0.4} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#141414',
                        borderColor: 'rgba(255, 255, 255,0.2)',
                        borderRadius: 10,
                        fontSize: 12,
                        color: '#EDEDED',
                      }}
                    />
                    <Area
                      type="monotone"
                      dataKey="risk"
                      name="Risk Index"
                      stroke={riskColorHex(currentRisk)}
                      strokeWidth={2.5}
                      fill="url(#vgRiskGrad)"
                      connectNulls={false}
                      isAnimationActive={false}
                    />
                    <Area
                      type="monotone"
                      dataKey="synthetic"
                      name="Synthetic (%)"
                      stroke="#D4D4D4"
                      strokeWidth={1.75}
                      fill="transparent"
                      connectNulls={false}
                      isAnimationActive={false}
                    />
                  </AreaChart>
                </ResponsiveContainer>
              ) : (
                <div className="h-full flex items-center justify-center rounded-xl border border-dashed border-neutral-800 text-xs text-neutral-500">
                  Start monitoring to see live sliding-window risk updates here
                </div>
              )}
            </div>
          </div>

          {/* Real-time Event Log (collapsed by default to keep UI calm) */}
          <div className="vg-card p-4">
            <button
              type="button"
              onClick={() => setShowEventLog((v) => !v)}
              className="w-full flex items-center justify-between text-left cursor-pointer"
            >
              <span className="text-sm font-semibold text-white">Event Log</span>
              <span className="text-xs font-mono text-neutral-400">
                {events.length} events · {showEventLog ? 'Hide' : 'Show'}
              </span>
            </button>
            {showEventLog ? (
              <div className="mt-3 max-h-52 overflow-y-auto space-y-1.5 pr-1">
                {events.length === 0 ? (
                  <p className="text-xs text-neutral-500 py-4 text-center">No events recorded in this session yet.</p>
                ) : (
                  events.map((ev) => (
                    <div
                      key={ev.id}
                      className="flex items-start gap-3 rounded-lg bg-neutral-900/60 border border-neutral-800/70 px-3 py-2 text-xs"
                    >
                      <span className="font-mono text-[11px] text-neutral-500 shrink-0 tabular-nums">
                        {formatTime(ev.timestamp)}
                      </span>
                      <span
                        className={cn(
                          'font-mono text-[10px] px-1.5 py-0.5 rounded shrink-0',
                          ev.severity === 'critical'
                            ? 'bg-rose-500/20 text-rose-300'
                            : ev.severity === 'warning'
                              ? 'bg-amber-500/20 text-amber-300'
                              : ev.severity === 'success'
                                ? 'bg-emerald-500/20 text-emerald-300'
                                : 'bg-neutral-200/15 text-neutral-200'
                        )}
                      >
                        {ev.category}
                      </span>
                      <span className="text-neutral-300 leading-snug">{ev.message}</span>
                    </div>
                  ))
                )}
              </div>
            ) : null}
          </div>
        </div>

        {/* RIGHT INSPECTOR COLUMN */}
        <div className="xl:col-span-4 space-y-5">
          {/* Risk Gauge & Separate Evidence Signals */}
          <SpotlightCard
            className="p-5"
            accentColor={
              currentRisk === 'HIGH'
                ? 'rgba(244, 63, 94, 0.16)'
                : currentRisk === 'VERIFY'
                  ? 'rgba(245, 158, 11, 0.15)'
                  : currentRisk === 'LOW'
                    ? 'rgba(16, 185, 129, 0.14)'
                    : 'rgba(159, 18, 57, 0.14)'
            }
          >
            <div className="flex items-center justify-between mb-2">
              <h2 className="text-sm font-semibold text-white">Risk Assessment</h2>
              <RiskBadge level={currentRisk} size="xs" />
            </div>

            <div className="py-3">
              <RiskGauge value={latestResult?.risk_index ?? null} level={currentRisk} />
            </div>

            <div className="mt-3 space-y-2.5 border-t border-neutral-800/70 pt-4">
              {/* Authenticity */}
              <div className="rounded-lg border border-neutral-800 bg-neutral-900/70 p-3 flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <Activity className="h-4 w-4 text-neutral-300" />
                  <div>
                    <p className="text-xs font-medium text-white">Voice Check</p>
                    <p className="text-[10px] text-neutral-400">Signs of AI cloning (0–1)</p>
                  </div>
                </div>
                <span className="font-mono text-sm font-semibold text-white tabular-nums">
                  {latestResult?.synthetic_score != null ? latestResult.synthetic_score.toFixed(2) : 'N/A'}
                </span>
              </div>

              {/* Speaker Identity */}
              <div className="rounded-lg border border-neutral-800 bg-neutral-900/70 p-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2.5">
                    <Fingerprint className="h-4 w-4 text-neutral-300" />
                    <div>
                      <p className="text-xs font-medium text-white">Speaker Match</p>
                      <p className="text-[10px] text-neutral-400">Optional voice comparison</p>
                    </div>
                  </div>
                  <span className="font-mono text-sm font-semibold text-neutral-200 tabular-nums">
                    {latestResult?.speaker_similarity != null
                      ? latestResult.speaker_similarity.toFixed(2)
                      : 'N/A'}
                  </span>
                </div>
                <label className="mt-2.5 pt-2 border-t border-neutral-800 flex items-center justify-between text-[11px] text-neutral-400 cursor-pointer">
                  <span>{live ? 'Compare with the enrolled voice of the claimed caller' : 'Simulate enrolled CFO reference match'}</span>
                  <input
                    type="checkbox"
                    checked={speakerEnabled}
                    onChange={(e) => setSpeakerEnabled(e.target.checked)}
                    className="accent-neutral-200"
                  />
                </label>
              </div>

              {/* Transaction Context */}
              <div className="rounded-lg border border-neutral-800 bg-neutral-900/70 p-3 flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <Lock className="h-4 w-4 text-amber-400" />
                  <div>
                    <p className="text-xs font-medium text-white">Payment Risk</p>
                    <p className="text-[10px] text-neutral-400">{formatINR(context.transaction_amount)} request</p>
                  </div>
                </div>
                <span
                  className={cn(
                    'text-[11px] font-mono font-semibold px-2 py-0.5 rounded',
                    ctxSensitivity === 'CRITICAL'
                      ? 'bg-rose-500/20 text-rose-300'
                      : ctxSensitivity === 'ELEVATED'
                        ? 'bg-amber-500/20 text-amber-300'
                        : 'bg-emerald-500/20 text-emerald-300'
                  )}
                >
                  {ctxSensitivity}
                </span>
              </div>
            </div>

            {/* Evidence list */}
            {latestResult && latestResult.evidence.length > 0 ? (
              <div className="mt-4 pt-3 border-t border-neutral-800/70">
                <p className="text-[11px] font-medium uppercase tracking-wider text-neutral-400 mb-2">
                  Explainable Evidence Signals
                </p>
                <ul className="space-y-1.5">
                  {latestResult.evidence.map((item, idx) => (
                    <li key={idx} className="text-xs text-neutral-300 flex items-start gap-2">
                      <span className="mt-1.5 h-1.5 w-1.5 rounded-full bg-neutral-300 shrink-0" />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </SpotlightCard>

          {/* Transaction Context Panel (collapsible so defaults stay uncluttered) */}
          <div className="vg-card p-4 space-y-3.5">
            <button
              type="button"
              onClick={() => setShowContextForm((v) => !v)}
              className="w-full flex items-center justify-between text-left cursor-pointer"
            >
              <div>
                <h2 className="text-sm font-semibold text-white">Call &amp; Payment Details</h2>
                <p className="text-[11px] text-neutral-500">
                  {context.claimed_role} · {formatINR(context.transaction_amount)}
                </p>
              </div>
              <span className="text-xs font-mono text-neutral-400 flex items-center gap-1.5">
                <ShieldCheck className="h-3.5 w-3.5" />
                {showContextForm ? 'Hide' : 'Edit'}
              </span>
            </button>

            {showContextForm ? (
              <div className="space-y-3.5 pt-2 border-t border-[#232327]">

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] text-neutral-400 mb-1">Claimed Caller</label>
                <input
                  value={context.claimed_caller}
                  onChange={(e) => setContext({ ...context, claimed_caller: e.target.value })}
                  className="w-full rounded-lg border border-neutral-700/80 bg-neutral-900 px-2.5 py-1.5 text-xs text-white focus:border-neutral-300/60 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-[11px] text-neutral-400 mb-1">Role</label>
                <input
                  value={context.claimed_role}
                  onChange={(e) => setContext({ ...context, claimed_role: e.target.value })}
                  className="w-full rounded-lg border border-neutral-700/80 bg-neutral-900 px-2.5 py-1.5 text-xs text-white focus:border-neutral-300/60 focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label className="block text-[11px] text-neutral-400 mb-1">Requested Amount (INR)</label>
              <input
                type="number"
                min={0}
                step={50000}
                value={context.transaction_amount}
                onChange={(e) => setContext({ ...context, transaction_amount: Math.max(0, Number(e.target.value) || 0) })}
                className="w-full rounded-lg border border-neutral-700/80 bg-neutral-900 px-2.5 py-1.5 text-xs font-mono text-white focus:border-neutral-300/60 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-[11px] text-neutral-400 mb-1">Purpose</label>
              <input
                value={context.transaction_purpose}
                onChange={(e) => setContext({ ...context, transaction_purpose: e.target.value })}
                className="w-full rounded-lg border border-neutral-700/80 bg-neutral-900 px-2.5 py-1.5 text-xs text-white focus:border-neutral-300/60 focus:outline-none"
              />
            </div>

            <div className="space-y-2 pt-1">
              <label className="flex items-center justify-between text-xs text-neutral-300 cursor-pointer">
                <span>Urgency pressure reported</span>
                <input
                  type="checkbox"
                  checked={context.urgency_claimed}
                  onChange={(e) => setContext({ ...context, urgency_claimed: e.target.checked })}
                  className="accent-neutral-200"
                />
              </label>
              <label className="flex items-center justify-between text-xs text-neutral-300 cursor-pointer">
                <span>Confidentiality / bypass requested</span>
                <input
                  type="checkbox"
                  checked={context.confidentiality_requested}
                  onChange={(e) => setContext({ ...context, confidentiality_requested: e.target.checked })}
                  className="accent-neutral-200"
                />
              </label>
              <label className="flex items-center justify-between text-xs text-neutral-300 cursor-pointer">
                <span>Known contact in directory</span>
                <input
                  type="checkbox"
                  checked={context.caller_known}
                  onChange={(e) => setContext({ ...context, caller_known: e.target.checked })}
                  className="accent-neutral-200"
                />
              </label>
            </div>

            <p className="text-[10px] text-neutral-500 leading-relaxed border-t border-neutral-800/70 pt-2.5">
              Payment details only adjust safety warnings — they are never treated as proof of cloning.
            </p>
              </div>
            ) : null}
          </div>
        </div>
      </div>
    </div>
  );
}
