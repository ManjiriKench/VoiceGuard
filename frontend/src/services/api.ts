import type {
  AudioSegmentFinding,
  BackendHealth,
  InferenceResult,
  LanguageCode,
  MonitoringSession,
  RiskThresholds,
  SimulatedTransaction,
  TransactionContext,
} from '@/types/voiceguard';
import { evaluateRisk } from './riskEngine';

const DEFAULT_API_BASE = import.meta.env.VITE_API_BASE_URL || 'http://localhost:8000';
const DEFAULT_WS_BASE = import.meta.env.VITE_WS_BASE_URL || 'ws://localhost:8000';
const STORAGE_KEY_API = 'vg_api_base_url';
const STORAGE_KEY_WS = 'vg_ws_base_url';

export function getApiBaseUrl(): string {
  return localStorage.getItem(STORAGE_KEY_API) || DEFAULT_API_BASE;
}

export function getWsBaseUrl(): string {
  return localStorage.getItem(STORAGE_KEY_WS) || DEFAULT_WS_BASE;
}

export function setEndpointConfig(apiBaseUrl: string, wsBaseUrl: string) {
  localStorage.setItem(STORAGE_KEY_API, apiBaseUrl.replace(/\/$/, ''));
  localStorage.setItem(STORAGE_KEY_WS, wsBaseUrl.replace(/\/$/, ''));
}

export async function checkBackendHealth(): Promise<BackendHealth> {
  const apiBase = getApiBaseUrl();
  const wsBase = getWsBaseUrl();
  const checked_at = new Date().toISOString();

  try {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 2200);
    const res = await fetch(`${apiBase}/health`, { signal: controller.signal });
    window.clearTimeout(timer);

    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();

    return {
      reachable: true,
      mode: 'live',
      api_base_url: apiBase,
      ws_base_url: wsBase,
      model_loaded: Boolean(data.model_loaded ?? true),
      model_version: String(data.model_version ?? 'backend-v1'),
      checked_at,
      message: 'Connected to VoiceGuard FastAPI backend',
    };
  } catch {
    return {
      reachable: false,
      mode: 'simulation',
      api_base_url: apiBase,
      ws_base_url: wsBase,
      model_loaded: false,
      model_version: 'sim-baseline-v0 (UI preview)',
      checked_at,
      message: 'Backend offline — running in transparent Simulation Mode',
    };
  }
}

export interface AnalyzeAudioOutput {
  result: InferenceResult;
  segments: AudioSegmentFinding[];
  is_simulated: boolean;
}

/**
 * Matches POST /api/audio/analyze contract.
 * Falls back to a transparent simulated inference response when the backend is offline.
 */
export async function analyzeAudioFile(
  file: File,
  durationSec: number,
  language: LanguageCode,
  context: TransactionContext | null,
  thresholds: RiskThresholds,
  backendReachable: boolean
): Promise<AnalyzeAudioOutput> {
  if (backendReachable) {
    const formData = new FormData();
    formData.append('file', file);
    formData.append('language', language);
    if (context) {
      formData.append('context', JSON.stringify(context));
    }

    const res = await fetch(`${getApiBaseUrl()}/api/audio/analyze`, {
      method: 'POST',
      body: formData,
    });
    if (!res.ok) {
      throw new Error(`Analysis API failed (${res.status})`);
    }
    const data = await res.json();
    return {
      result: { ...data, timestamp: data.timestamp || new Date().toISOString(), is_simulated: false },
      segments: data.segments || [],
      is_simulated: false,
    };
  }

  // Simulated fallback for frontend prototyping & dry runs
  await new Promise((resolve) => setTimeout(resolve, 900 + Math.random() * 450));

  const lower = file.name.toLowerCase();
  const isSilentCase = lower.includes('silent') || durationSec < 1.5;
  const isNoisyCase = lower.includes('noisy') || lower.includes('pstn') || lower.includes('phone');
  const isSyntheticHint =
    lower.includes('fake') ||
    lower.includes('clone') ||
    lower.includes('synth') ||
    lower.includes('spoof') ||
    lower.includes('cfo') ||
    lower.includes('ai');

  // Deterministic pseudo-random based on filename + size so repeatable testing feels consistent
  let hash = 0;
  const seedStr = `${file.name}:${file.size}`;
  for (let i = 0; i < seedStr.length; i++) {
    hash = (hash * 31 + seedStr.charCodeAt(i)) % 1000;
  }
  const normalized = hash / 1000;

  const syntheticScore = isSilentCase
    ? null
    : isSyntheticHint
      ? Number((0.76 + normalized * 0.18).toFixed(2))
      : lower.includes('real') || lower.includes('genuine') || lower.includes('clean')
        ? Number((0.11 + normalized * 0.14).toFixed(2))
        : isNoisyCase
          ? Number((0.46 + normalized * 0.22).toFixed(2))
          : Number((0.32 + normalized * 0.42).toFixed(2));

  const audioQuality = isSilentCase ? 'insufficient_evidence' : isNoisyCase ? 'noisy' : 'usable';

  const evaluated = evaluateRisk({
    syntheticScore,
    speakerSimilarity: null,
    audioQuality,
    context,
    thresholds,
  });

  const sessionId = `VG-${String(Math.floor(1000 + normalized * 8999))}`;
  const segmentCount = Math.max(3, Math.min(8, Math.ceil(Math.max(durationSec, 8) / 6)));
  const segLen = Math.max(2, durationSec / segmentCount);

  const segments: AudioSegmentFinding[] = isSilentCase
    ? []
    : Array.from({ length: segmentCount }).map((_, idx) => {
        const wave = Math.sin(idx * 1.4 + normalized * 6) * 0.12;
        const base = syntheticScore ?? 0.2;
        const segScore = Math.max(0.05, Math.min(0.98, Number((base + wave).toFixed(2))));
        const segLevel =
          segScore >= 0.7 ? 'HIGH' : segScore >= 0.42 ? 'VERIFY' : 'LOW';
        return {
          start_sec: Number((idx * segLen).toFixed(1)),
          end_sec: Number(Math.min(durationSec || segLen * segmentCount, (idx + 1) * segLen).toFixed(1)),
          synthetic_score: segScore,
          risk_level: segLevel,
          note:
            segLevel === 'HIGH'
              ? 'Simulated spectral artifact window (demo placeholder)'
              : segLevel === 'VERIFY'
                ? 'Elevated variation — review recommended'
                : 'Within baseline simulated range',
        };
      });

  return {
    result: {
      session_id: sessionId,
      sequence: 1,
      model_version: 'sim-baseline-v0 (not real AI)',
      audio_quality: audioQuality,
      synthetic_score: syntheticScore,
      speaker_similarity: null,
      risk_index: evaluated.riskIndex,
      risk_level: evaluated.riskLevel,
      evidence: [
        'Simulated frontend result — connect FastAPI backend and detection model for real inference',
        ...evaluated.evidence,
      ],
      recommended_action: evaluated.recommendedAction,
      analysis_latency_ms: Math.round(380 + normalized * 240),
      timestamp: new Date().toISOString(),
      is_simulated: true,
    },
    segments,
    is_simulated: true,
  };
}

/**
 * Generates a single simulated streaming window for Live Monitoring when backend WebSocket is offline.
 */
export function simulateStreamWindow(params: {
  sessionId: string;
  sequence: number;
  elapsedSec: number;
  scenario: 'cfo_clone' | 'genuine_call' | 'noisy_uncertain' | 'live_mic';
  micEnergy?: number;
  context: TransactionContext | null;
  thresholds: RiskThresholds;
  speakerEnabled: boolean;
}): InferenceResult {
  const {
    sessionId,
    sequence,
    elapsedSec,
    scenario,
    micEnergy = 0.45,
    context,
    thresholds,
    speakerEnabled,
  } = params;

  const isWarmup = elapsedSec < thresholds.min_speech_seconds;
  if (isWarmup) {
    return {
      session_id: sessionId,
      sequence,
      model_version: 'sim-baseline-v0 (not real AI)',
      audio_quality: 'low_speech',
      synthetic_score: null,
      speaker_similarity: null,
      risk_index: null,
      risk_level: 'INSUFFICIENT_EVIDENCE',
      evidence: [
        `Collecting speech buffer (${elapsedSec.toFixed(1)}s / ${thresholds.min_speech_seconds.toFixed(1)}s minimum)`,
      ],
      recommended_action: 'RECHECK_AUDIO_OR_VERIFY',
      analysis_latency_ms: 145,
      timestamp: new Date().toISOString(),
      window_start_sec: 0,
      window_end_sec: Number(elapsedSec.toFixed(1)),
      is_simulated: true,
    };
  }

  let syntheticScore: number | null = 0.2;
  let speakerSimilarity: number | null = null;
  let audioQuality: InferenceResult['audio_quality'] = 'usable';

  if (scenario === 'cfo_clone') {
    const ramp = Math.min(1, (elapsedSec - thresholds.min_speech_seconds) / 9);
    const jitter = (Math.sin(sequence * 1.7) * 0.04) + (Math.random() - 0.5) * 0.04;
    syntheticScore = Math.max(0.32, Math.min(0.95, Number((0.46 + ramp * 0.42 + jitter).toFixed(2))));
    speakerSimilarity = speakerEnabled ? Number((0.71 + Math.sin(sequence) * 0.05).toFixed(2)) : null;
  } else if (scenario === 'genuine_call') {
    const jitter = (Math.sin(sequence * 1.2) * 0.03) + (Math.random() - 0.5) * 0.03;
    syntheticScore = Math.max(0.06, Math.min(0.28, Number((0.14 + jitter).toFixed(2))));
    speakerSimilarity = speakerEnabled ? Number((0.83 + Math.cos(sequence) * 0.03).toFixed(2)) : null;
  } else if (scenario === 'noisy_uncertain') {
    if (sequence % 3 === 0) {
      audioQuality = 'insufficient_evidence';
      syntheticScore = null;
    } else {
      audioQuality = 'noisy';
      syntheticScore = Number((0.44 + Math.random() * 0.22).toFixed(2));
    }
    speakerSimilarity = null;
  } else {
    // Live microphone mode in UI simulation: respects real mic RMS energy to detect silence!
    if (micEnergy < 0.04) {
      audioQuality = 'silent';
      syntheticScore = null;
    } else {
      audioQuality = micEnergy < 0.1 ? 'low_speech' : 'usable';
      syntheticScore = Number((0.18 + Math.min(0.18, micEnergy * 0.25) + Math.random() * 0.06).toFixed(2));
      speakerSimilarity = speakerEnabled ? Number((0.76 + Math.random() * 0.06).toFixed(2)) : null;
    }
  }

  const evaluated = evaluateRisk({
    syntheticScore,
    speakerSimilarity,
    audioQuality,
    context,
    thresholds,
  });

  return {
    session_id: sessionId,
    sequence,
    model_version: 'sim-baseline-v0 (not real AI)',
    audio_quality: audioQuality,
    synthetic_score: syntheticScore,
    speaker_similarity: speakerSimilarity,
    risk_index: evaluated.riskIndex,
    risk_level: evaluated.riskLevel,
    evidence: evaluated.evidence,
    recommended_action: evaluated.recommendedAction,
    analysis_latency_ms: Math.round(310 + Math.random() * 190),
    timestamp: new Date().toISOString(),
    window_start_sec: Number(Math.max(0, elapsedSec - thresholds.window_seconds).toFixed(1)),
    window_end_sec: Number(elapsedSec.toFixed(1)),
    is_simulated: true,
  };
}

export async function createBackendSession(payload: {
  source_label: string;
  language: LanguageCode;
  context: TransactionContext | null;
}): Promise<Partial<MonitoringSession> | null> {
  try {
    const res = await fetch(`${getApiBaseUrl()}/api/sessions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

export async function verifyTransactionApi(
  txId: string,
  payload: { method: string; notes: string },
  backendReachable: boolean
): Promise<Partial<SimulatedTransaction> | null> {
  if (!backendReachable) return null;
  const res = await fetch(`${getApiBaseUrl()}/api/transactions/${txId}/verify`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw new Error('Backend rejected verification update');
  return await res.json();
}

export async function approveTransactionApi(
  txId: string,
  backendReachable: boolean
): Promise<{ approved: boolean; reason?: string } | null> {
  if (!backendReachable) return null;
  const res = await fetch(`${getApiBaseUrl()}/api/transactions/${txId}/approve`, {
    method: 'POST',
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    return { approved: false, reason: data.detail || 'Approval blocked by backend policy.' };
  }
  return { approved: true };
}
