import type { RiskLevel, RecommendedAction, AudioQuality } from '@/types/voiceguard';

export function formatINR(amount: number): string {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(amount);
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function formatDuration(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(s / 60);
  const secs = s % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function formatTime(iso: string): string {
  try {
    return new Date(iso).toLocaleTimeString('en-IN', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    });
  } catch {
    return iso;
  }
}

export function formatDateTime(iso: string): string {
  try {
    return new Date(iso).toLocaleString('en-IN', {
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    });
  } catch {
    return iso;
  }
}

export function formatScore(score: number | null, mode: 'percent' | 'decimal' = 'decimal'): string {
  if (score === null || Number.isNaN(score)) return 'N/A';
  if (mode === 'percent') return `${Math.round(score * 100)}%`;
  return score.toFixed(2);
}

export function getRiskLabel(level: RiskLevel): string {
  switch (level) {
    case 'HIGH':
      return 'High Risk';
    case 'VERIFY':
      return 'Verify';
    case 'LOW':
      return 'Low Risk';
    case 'INSUFFICIENT_EVIDENCE':
      return 'Insufficient Evidence';
  }
}

export function getActionLabel(action: RecommendedAction): string {
  switch (action) {
    case 'PAUSE_AND_ESCALATE':
      return 'Pause action and escalate for out-of-band verification';
    case 'INDEPENDENT_VERIFICATION':
      return 'Request independent secondary identity verification';
    case 'NORMAL_APPROVAL_POLICY':
      return 'Follow normal approval policy (not proof of identity)';
    case 'RECHECK_AUDIO_OR_VERIFY':
      return 'Recheck audio quality or verify caller independently';
  }
}

export function getAudioQualityLabel(quality: AudioQuality): string {
  switch (quality) {
    case 'usable':
      return 'Usable';
    case 'low_speech':
      return 'Low speech';
    case 'noisy':
      return 'Noisy';
    case 'silent':
      return 'Silent';
    case 'insufficient_evidence':
      return 'Insufficient';
  }
}

export function riskColorHex(level: RiskLevel): string {
  switch (level) {
    case 'HIGH':
      return '#BE123C';
    case 'VERIFY':
      return '#D4D4D8';
    case 'LOW':
      return '#52525B';
    case 'INSUFFICIENT_EVIDENCE':
      return '#71717A';
  }
}

export function downloadFile(filename: string, content: string, mimeType = 'application/json') {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
