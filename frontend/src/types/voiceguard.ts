export type AudioQuality =
  | 'usable'
  | 'low_speech'
  | 'noisy'
  | 'silent'
  | 'insufficient_evidence';

export type RiskLevel = 'LOW' | 'VERIFY' | 'HIGH' | 'INSUFFICIENT_EVIDENCE';

export type RecommendedAction =
  | 'NORMAL_APPROVAL_POLICY'
  | 'INDEPENDENT_VERIFICATION'
  | 'PAUSE_AND_ESCALATE'
  | 'RECHECK_AUDIO_OR_VERIFY';

export type SessionMode = 'live_monitoring' | 'audio_analysis';

export type SessionStatus = 'ACTIVE' | 'COMPLETED' | 'ERROR';

export type IncidentStatus =
  | 'OPEN'
  | 'PENDING_VERIFICATION'
  | 'ESCALATED'
  | 'RESOLVED';

export type TransactionStatus =
  | 'ALLOWED'
  | 'PAUSED'
  | 'VERIFIED'
  | 'APPROVED_SIMULATED'
  | 'ESCALATED'
  | 'REJECTED';

export type ContextSensitivity = 'LOW' | 'ELEVATED' | 'CRITICAL';

export type LanguageCode = 'en' | 'hi' | 'mr' | 'unknown';

export interface InferenceResult {
  session_id: string;
  sequence: number;
  model_version: string;
  audio_quality: AudioQuality;
  synthetic_score: number | null;
  speaker_similarity: number | null;
  risk_index: number | null;
  risk_level: RiskLevel;
  evidence: string[];
  recommended_action: RecommendedAction;
  analysis_latency_ms: number;
  timestamp: string;
  window_start_sec?: number;
  window_end_sec?: number;
  is_simulated?: boolean;
}

export interface AudioSegmentFinding {
  start_sec: number;
  end_sec: number;
  synthetic_score: number;
  risk_level: RiskLevel;
  note: string;
}

export interface TransactionContext {
  claimed_caller: string;
  claimed_role: string;
  transaction_amount: number;
  transaction_purpose: string;
  caller_known: boolean;
  urgency_claimed: boolean;
  confidentiality_requested: boolean;
  independent_verification_completed: boolean;
}

export interface TimelineEvent {
  id: string;
  timestamp: string;
  severity: 'info' | 'warning' | 'critical' | 'success';
  category: 'SYSTEM' | 'AUDIO' | 'AI' | 'RISK' | 'POLICY' | 'TRANSACTION';
  message: string;
}

export interface MonitoringSession {
  id: string;
  title: string;
  mode: SessionMode;
  status: SessionStatus;
  started_at: string;
  ended_at: string | null;
  duration_sec: number;
  source_label: string;
  language: LanguageCode;
  model_version: string;
  audio_quality: AudioQuality;
  latest_synthetic_score: number | null;
  latest_speaker_similarity: number | null;
  risk_index: number | null;
  risk_level: RiskLevel;
  recommended_action: RecommendedAction;
  evidence: string[];
  analysis_latency_ms: number | null;
  context: TransactionContext | null;
  timeline: InferenceResult[];
  segments?: AudioSegmentFinding[];
  events: TimelineEvent[];
  audio_retained: false;
  is_simulated: boolean;
}

export interface IncidentRecord {
  id: string;
  session_id: string;
  transaction_id: string | null;
  title: string;
  claimed_caller: string;
  mode: SessionMode;
  created_at: string;
  updated_at: string;
  status: IncidentStatus;
  risk_level: RiskLevel;
  risk_index: number | null;
  synthetic_score: number | null;
  speaker_similarity: number | null;
  audio_quality: AudioQuality;
  model_version: string;
  recommended_action: RecommendedAction;
  evidence: string[];
  transaction_amount: number | null;
  transaction_decision: TransactionStatus | null;
  resolution_notes: string;
  assigned_to: string;
  risk_history: Array<{ timestamp: string; risk_index: number | null; risk_level: RiskLevel; reason: string }>;
  audio_retained: false;
  is_simulated: boolean;
}

export interface SimulatedTransaction {
  id: string;
  session_id: string | null;
  reference: string;
  claimed_caller: string;
  claimed_role: string;
  beneficiary: string;
  purpose: string;
  amount: number;
  currency: 'INR';
  risk_level: RiskLevel;
  risk_index: number | null;
  synthetic_score: number | null;
  speaker_similarity: number | null;
  context_sensitivity: ContextSensitivity;
  status: TransactionStatus;
  policy_reason: string;
  verification_method: string | null;
  verification_notes: string;
  verified_at: string | null;
  approved_at: string | null;
  created_at: string;
  updated_at: string;
  is_simulated: boolean;
}

export interface SpeakerProfile {
  id: string;
  name: string;
  role: string;
  department: string;
  enrolled_at: string;
  sample_duration_sec: number;
  consent_confirmed: boolean;
  embedding_status: 'PENDING_MODEL' | 'READY_SIMULATED' | 'READY';
  last_verified_at: string | null;
  language: LanguageCode;
}

export interface UserAccount {
  id: string;
  name: string;
  email: string;
  role: 'Security Analyst' | 'Finance Approver' | 'Administrator';
  department: string;
}

export interface RiskThresholds {
  low_max: number;
  verify_max: number;
  high_min: number;
  min_speech_seconds: number;
  window_seconds: number;
  hop_seconds: number;
}

export interface PrivacyPreferences {
  transient_audio_only: boolean;
  metadata_only_logs: boolean;
  require_mic_consent_banner: boolean;
  auto_discard_buffer_on_stop: boolean;
  show_simulation_notice: boolean;
}

export interface BackendHealth {
  reachable: boolean;
  mode: 'live' | 'simulation';
  api_base_url: string;
  ws_base_url: string;
  model_loaded: boolean;
  model_version: string;
  checked_at: string;
  message: string;
}

export interface AnalyticsSummary {
  analyzed_calls: number;
  flagged_interactions: number;
  pending_verification: number;
  resolved_incidents: number;
  daily_activity: Array<{
    day: string;
    analyzed: number;
    flagged: number;
  }>;
  risk_distribution: Array<{
    name: string;
    key: RiskLevel;
    value: number;
    color: string;
  }>;
}
