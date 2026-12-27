import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type {
  AnalyticsSummary,
  BackendHealth,
  IncidentRecord,
  IncidentStatus,
  MonitoringSession,
  PrivacyPreferences,
  RiskLevel,
  RiskThresholds,
  SimulatedTransaction,
  SpeakerProfile,
  UserAccount,
} from '@/types/voiceguard';
import {
  DEFAULT_PRIVACY,
  DEFAULT_THRESHOLDS,
  DEFAULT_USER,
  SEED_INCIDENTS,
  SEED_SESSIONS,
  SEED_SPEAKERS,
  SEED_TRANSACTIONS,
} from './seedData';
import { checkBackendHealth } from './api';
import { riskColorHex } from '@/utils/format';

export interface ToastMessage {
  id: string;
  title: string;
  description?: string;
  variant: 'info' | 'success' | 'warning' | 'error';
}

interface VoiceGuardContextValue {
  user: UserAccount | null;
  login: (email: string, name?: string, role?: UserAccount['role']) => void;
  logout: () => void;

  health: BackendHealth;
  refreshHealth: () => Promise<void>;

  sessions: MonitoringSession[];
  addSession: (session: MonitoringSession) => void;
  updateSession: (id: string, patch: Partial<MonitoringSession>) => void;

  incidents: IncidentRecord[];
  addIncident: (incident: IncidentRecord) => void;
  updateIncident: (id: string, patch: Partial<Pick<IncidentRecord, 'status' | 'resolution_notes' | 'assigned_to' | 'transaction_decision'>>) => void;

  transactions: SimulatedTransaction[];
  addTransaction: (tx: SimulatedTransaction) => void;
  verifyTransaction: (id: string, method: string, notes: string) => void;
  approveTransaction: (id: string) => { ok: boolean; reason: string };
  escalateTransaction: (id: string, reason?: string) => void;
  rejectTransaction: (id: string, reason?: string) => void;

  speakers: SpeakerProfile[];
  addSpeaker: (profile: SpeakerProfile) => void;
  deleteSpeaker: (id: string) => void;

  thresholds: RiskThresholds;
  setThresholds: (next: RiskThresholds) => void;

  privacy: PrivacyPreferences;
  setPrivacy: (next: PrivacyPreferences) => void;

  analytics: AnalyticsSummary;
  resetDemoData: () => void;

  toasts: ToastMessage[];
  pushToast: (toast: Omit<ToastMessage, 'id'>) => void;
  dismissToast: (id: string) => void;
}

const VoiceGuardContext = createContext<VoiceGuardContextValue | null>(null);

const STORAGE_PREFIX = 'vg_state_v1_';

function loadState<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(STORAGE_PREFIX + key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function VoiceGuardProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<UserAccount | null>(() => {
    const saved = loadState<UserAccount | null>('user', DEFAULT_USER);
    if (!saved) return null;
    if ((saved.role as string) === 'Finance Approver') {
      return { ...saved, role: 'User', name: 'Standard User', email: 'user@voiceguard.demo', department: 'Employee / Recipient' };
    }
    return saved;
  });
  const [sessions, setSessions] = useState<MonitoringSession[]>(() => loadState('sessions', SEED_SESSIONS));
  const [incidents, setIncidents] = useState<IncidentRecord[]>(() => loadState('incidents', SEED_INCIDENTS));
  const [transactions, setTransactions] = useState<SimulatedTransaction[]>(() => loadState('transactions', SEED_TRANSACTIONS));
  const [speakers, setSpeakers] = useState<SpeakerProfile[]>(() => loadState('speakers', SEED_SPEAKERS));
  const [thresholds, setThresholds] = useState<RiskThresholds>(() => loadState('thresholds', DEFAULT_THRESHOLDS));
  const [privacy, setPrivacy] = useState<PrivacyPreferences>(() => loadState('privacy', DEFAULT_PRIVACY));
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const [health, setHealth] = useState<BackendHealth>({
    reachable: false,
    mode: 'simulation',
    api_base_url: import.meta.env.VITE_API_BASE_URL || 'http://localhost:8000',
    ws_base_url: import.meta.env.VITE_WS_BASE_URL || 'ws://localhost:8000',
    model_loaded: false,
    model_version: 'sim-baseline-v0 (UI preview)',
    checked_at: new Date().toISOString(),
    message: 'Checking backend availability…',
  });

  useEffect(() => {
    localStorage.setItem(STORAGE_PREFIX + 'user', JSON.stringify(user));
  }, [user]);
  useEffect(() => {
    localStorage.setItem(STORAGE_PREFIX + 'sessions', JSON.stringify(sessions));
  }, [sessions]);
  useEffect(() => {
    localStorage.setItem(STORAGE_PREFIX + 'incidents', JSON.stringify(incidents));
  }, [incidents]);
  useEffect(() => {
    localStorage.setItem(STORAGE_PREFIX + 'transactions', JSON.stringify(transactions));
  }, [transactions]);
  useEffect(() => {
    localStorage.setItem(STORAGE_PREFIX + 'speakers', JSON.stringify(speakers));
  }, [speakers]);
  useEffect(() => {
    localStorage.setItem(STORAGE_PREFIX + 'thresholds', JSON.stringify(thresholds));
  }, [thresholds]);
  useEffect(() => {
    localStorage.setItem(STORAGE_PREFIX + 'privacy', JSON.stringify(privacy));
  }, [privacy]);

  const refreshHealth = useCallback(async () => {
    const result = await checkBackendHealth();
    setHealth(result);
  }, []);

  useEffect(() => {
    void refreshHealth();
  }, [refreshHealth]);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const pushToast = useCallback((toast: Omit<ToastMessage, 'id'>) => {
    const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev.slice(-3), { ...toast, id }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4200);
  }, []);

  const login = useCallback(
    (email: string, name?: string, role: UserAccount['role'] = 'User') => {
      const derivedName = name?.trim() || email.split('@')[0]?.replace(/[._-]/g, ' ') || 'VoiceGuard User';
      const capitalized = derivedName
        .split(' ')
        .map((p) => (p ? p[0].toUpperCase() + p.slice(1) : ''))
        .join(' ');
      setUser({
        id: `USR-${Date.now().toString().slice(-4)}`,
        name: capitalized,
        email,
        role,
        department: role === 'Security Analyst' ? 'Security Team' : role === 'Administrator' ? 'Platform Admin' : 'Employee / Recipient',
      });
      pushToast({
        title: 'Signed in',
        description: `Signed in as ${capitalized} (${role})`,
        variant: 'success',
      });
    },
    [pushToast]
  );

  const logout = useCallback(() => {
    setUser(null);
    pushToast({ title: 'Signed out', description: 'Session cleared locally.', variant: 'info' });
  }, [pushToast]);

  const addSession = useCallback((session: MonitoringSession) => {
    setSessions((prev) => [session, ...prev]);
  }, []);

  const updateSession = useCallback((id: string, patch: Partial<MonitoringSession>) => {
    setSessions((prev) => prev.map((s) => (s.id === id ? { ...s, ...patch } : s)));
  }, []);

  const addIncident = useCallback((incident: IncidentRecord) => {
    setIncidents((prev) => [incident, ...prev]);
  }, []);

  const updateIncident = useCallback(
    (
      id: string,
      patch: Partial<Pick<IncidentRecord, 'status' | 'resolution_notes' | 'assigned_to' | 'transaction_decision'>>
    ) => {
      setIncidents((prev) =>
        prev.map((inc) =>
          inc.id === id
            ? {
                ...inc,
                ...patch,
                updated_at: new Date().toISOString(),
              }
            : inc
        )
      );
    },
    []
  );

  const addTransaction = useCallback((tx: SimulatedTransaction) => {
    setTransactions((prev) => [tx, ...prev]);
  }, []);

  const verifyTransaction = useCallback(
    (id: string, method: string, notes: string) => {
      const now = new Date().toISOString();
      setTransactions((prev) =>
        prev.map((tx) =>
          tx.id === id
            ? {
                ...tx,
                status: 'VERIFIED',
                verification_method: method,
                verification_notes: notes,
                verified_at: now,
                updated_at: now,
                policy_reason: `Independent verification recorded via ${method} (simulation). Ready for approver review.`,
              }
            : tx
        )
      );
      setIncidents((prev) =>
        prev.map((inc) =>
          inc.transaction_id === id
            ? {
                ...inc,
                status: 'OPEN',
                updated_at: now,
                resolution_notes: inc.resolution_notes
                  ? `${inc.resolution_notes}\n[Verification] ${method}: ${notes}`
                  : `[Verification] ${method}: ${notes}`,
              }
            : inc
        )
      );
      pushToast({
        title: 'Independent verification recorded',
        description: `Simulated verification completed via ${method}.`,
        variant: 'success',
      });
    },
    [pushToast]
  );

  const approveTransaction = useCallback(
    (id: string): { ok: boolean; reason: string } => {
      const tx = transactions.find((t) => t.id === id);
      if (!tx) return { ok: false, reason: 'Transaction not found.' };

      const requiresVerification = tx.risk_level === 'HIGH' || tx.risk_level === 'VERIFY' || tx.risk_level === 'INSUFFICIENT_EVIDENCE';
      if (requiresVerification && tx.status !== 'VERIFIED' && tx.status !== 'APPROVED_SIMULATED') {
        const reason = 'Approval blocked by policy: independent identity verification is required before proceeding.';
        pushToast({
          title: 'Approval blocked',
          description: reason,
          variant: 'error',
        });
        return { ok: false, reason };
      }

      const now = new Date().toISOString();
      setTransactions((prev) =>
        prev.map((t) =>
          t.id === id
            ? {
                ...t,
                status: 'APPROVED_SIMULATED',
                approved_at: now,
                updated_at: now,
              }
            : t
        )
      );
      setIncidents((prev) =>
        prev.map((inc) =>
          inc.transaction_id === id
            ? {
                ...inc,
                transaction_decision: 'APPROVED_SIMULATED',
                status: 'RESOLVED' as IncidentStatus,
                updated_at: now,
              }
            : inc
        )
      );
      pushToast({
        title: 'Simulated transaction approved',
        description: `${tx.reference} approved in simulation. No real funds were moved.`,
        variant: 'success',
      });
      return { ok: true, reason: 'Approved in simulation.' };
    },
    [transactions, pushToast]
  );

  const escalateTransaction = useCallback(
    (id: string, reason = 'Escalated to Security Operations & CFO Office.') => {
      const now = new Date().toISOString();
      setTransactions((prev) =>
        prev.map((t) =>
          t.id === id ? { ...t, status: 'ESCALATED', policy_reason: reason, updated_at: now } : t
        )
      );
      setIncidents((prev) =>
        prev.map((inc) =>
          inc.transaction_id === id
            ? { ...inc, status: 'ESCALATED', transaction_decision: 'ESCALATED', updated_at: now }
            : inc
        )
      );
      pushToast({ title: 'Transaction escalated', description: reason, variant: 'warning' });
    },
    [pushToast]
  );

  const rejectTransaction = useCallback(
    (id: string, reason = 'Rejected as potentially fraudulent impersonation attempt.') => {
      const now = new Date().toISOString();
      setTransactions((prev) =>
        prev.map((t) =>
          t.id === id ? { ...t, status: 'REJECTED', policy_reason: reason, updated_at: now } : t
        )
      );
      setIncidents((prev) =>
        prev.map((inc) =>
          inc.transaction_id === id
            ? { ...inc, status: 'RESOLVED', transaction_decision: 'REJECTED', updated_at: now }
            : inc
        )
      );
      pushToast({ title: 'Transaction rejected', description: reason, variant: 'info' });
    },
    [pushToast]
  );

  const addSpeaker = useCallback(
    (profile: SpeakerProfile) => {
      setSpeakers((prev) => [profile, ...prev]);
      pushToast({
        title: 'Reference speaker added',
        description: `${profile.name} enrolled (consent recorded; embedding pending AI model).`,
        variant: 'success',
      });
    },
    [pushToast]
  );

  const deleteSpeaker = useCallback(
    (id: string) => {
      setSpeakers((prev) => prev.filter((s) => s.id !== id));
      pushToast({
        title: 'Voice reference deleted',
        description: 'Retained profile removed from local registry.',
        variant: 'info',
      });
    },
    [pushToast]
  );

  const resetDemoData = useCallback(() => {
    setSessions(SEED_SESSIONS);
    setIncidents(SEED_INCIDENTS);
    setTransactions(SEED_TRANSACTIONS);
    setSpeakers(SEED_SPEAKERS);
    setThresholds(DEFAULT_THRESHOLDS);
    setPrivacy(DEFAULT_PRIVACY);
    pushToast({
      title: 'Demo dataset restored',
      description: 'Sample sessions, incidents, and ₹15L transaction reset.',
      variant: 'info',
    });
  }, [pushToast]);

  const analytics: AnalyticsSummary = useMemo(() => {
    const flagged_interactions = sessions.filter(
      (s) => s.risk_level === 'HIGH' || s.risk_level === 'VERIFY'
    ).length;
    const pending_verification = incidents.filter(
      (i) => i.status === 'PENDING_VERIFICATION' || i.status === 'OPEN' || i.status === 'ESCALATED'
    ).length;
    const resolved_incidents = incidents.filter((i) => i.status === 'RESOLVED').length;

    const counts: Record<RiskLevel, number> = {
      HIGH: 0,
      VERIFY: 0,
      LOW: 0,
      INSUFFICIENT_EVIDENCE: 0,
    };
    sessions.forEach((s) => {
      counts[s.risk_level] += 1;
    });

    const dayLabels = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
    const buckets = new Map<string, { analyzed: number; flagged: number }>();
    dayLabels.forEach((d) => buckets.set(d, { analyzed: 0, flagged: 0 }));

    sessions.forEach((s) => {
      const idx = (new Date(s.started_at).getDay() + 6) % 7;
      const label = dayLabels[idx];
      const bucket = buckets.get(label)!;
      bucket.analyzed += 1;
      if (s.risk_level === 'HIGH' || s.risk_level === 'VERIFY') {
        bucket.flagged += 1;
      }
    });

    return {
      analyzed_calls: sessions.length,
      flagged_interactions,
      pending_verification,
      resolved_incidents,
      daily_activity: dayLabels.map((day) => ({
        day,
        analyzed: buckets.get(day)?.analyzed ?? 0,
        flagged: buckets.get(day)?.flagged ?? 0,
      })),
      risk_distribution: (
        [
          { name: 'High Risk', key: 'HIGH', value: counts.HIGH, color: riskColorHex('HIGH') },
          { name: 'Verify', key: 'VERIFY', value: counts.VERIFY, color: riskColorHex('VERIFY') },
          { name: 'Low Risk', key: 'LOW', value: counts.LOW, color: riskColorHex('LOW') },
          { name: 'Insufficient', key: 'INSUFFICIENT_EVIDENCE', value: counts.INSUFFICIENT_EVIDENCE, color: riskColorHex('INSUFFICIENT_EVIDENCE') },
        ] satisfies AnalyticsSummary['risk_distribution']
      ).filter((item) => item.value > 0),
    };
  }, [sessions, incidents]);

  const value = useMemo<VoiceGuardContextValue>(
    () => ({
      user,
      login,
      logout,
      health,
      refreshHealth,
      sessions,
      addSession,
      updateSession,
      incidents,
      addIncident,
      updateIncident,
      transactions,
      addTransaction,
      verifyTransaction,
      approveTransaction,
      escalateTransaction,
      rejectTransaction,
      speakers,
      addSpeaker,
      deleteSpeaker,
      thresholds,
      setThresholds,
      privacy,
      setPrivacy,
      analytics,
      resetDemoData,
      toasts,
      pushToast,
      dismissToast,
    }),
    [
      user,
      login,
      logout,
      health,
      refreshHealth,
      sessions,
      addSession,
      updateSession,
      incidents,
      addIncident,
      updateIncident,
      transactions,
      addTransaction,
      verifyTransaction,
      approveTransaction,
      escalateTransaction,
      rejectTransaction,
      speakers,
      addSpeaker,
      deleteSpeaker,
      thresholds,
      privacy,
      analytics,
      resetDemoData,
      toasts,
      pushToast,
      dismissToast,
    ]
  );

  return <VoiceGuardContext.Provider value={value}>{children}</VoiceGuardContext.Provider>;
}

export function useVoiceGuard() {
  const ctx = useContext(VoiceGuardContext);
  if (!ctx) throw new Error('useVoiceGuard must be used inside VoiceGuardProvider');
  return ctx;
}
