import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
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
import {
  ApiError,
  DEFAULT_API_BASE,
  DEFAULT_WS_BASE,
  checkBackendHealth,
  getToken,
  request,
  setToken,
} from './api';
import { riskColorHex } from '@/utils/format';

export interface ToastMessage {
  id: string;
  title: string;
  description?: string;
  variant: 'info' | 'success' | 'warning' | 'error';
}

interface ServerData {
  sessions: MonitoringSession[];
  incidents: IncidentRecord[];
  transactions: SimulatedTransaction[];
  speakers: SpeakerProfile[];
}

const NO_DATA: ServerData = { sessions: [], incidents: [], transactions: [], speakers: [] };

interface VoiceGuardContextValue {
  user: UserAccount | null;
  login: (email: string, password: string, name?: string, role?: UserAccount['role']) => Promise<boolean>;
  /** True when the FastAPI backend is connected and is the source of truth. */
  live: boolean;
  /** False until the first backend check finishes, so sample data never flashes in live mode. */
  ready: boolean;
  refreshData: () => Promise<void>;
  createTransaction: (input: Record<string, unknown>) => Promise<SimulatedTransaction | null>;
  enrolSpeaker: (form: FormData) => Promise<boolean>;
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
  approveTransaction: (id: string) => Promise<{ ok: boolean; reason: string }>;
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
  const [server, setServer] = useState<ServerData>(NO_DATA);
  const [serverUser, setServerUser] = useState<UserAccount | null>(() => loadState('server_user', null));
  const [sessions, setSessions] = useState<MonitoringSession[]>(() => loadState('sessions', SEED_SESSIONS));
  const [incidents, setIncidents] = useState<IncidentRecord[]>(() => loadState('incidents', SEED_INCIDENTS));
  const [transactions, setTransactions] = useState<SimulatedTransaction[]>(() => loadState('transactions', SEED_TRANSACTIONS));
  const [speakers, setSpeakers] = useState<SpeakerProfile[]>(() => loadState('speakers', SEED_SPEAKERS));
  const [thresholds, setThresholdsState] = useState<RiskThresholds>(() => loadState('thresholds', DEFAULT_THRESHOLDS));
  const [privacy, setPrivacy] = useState<PrivacyPreferences>(() => loadState('privacy', DEFAULT_PRIVACY));
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const [health, setHealth] = useState<BackendHealth>({
    reachable: false,
    mode: 'simulation',
    api_base_url: DEFAULT_API_BASE,
    ws_base_url: DEFAULT_WS_BASE,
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

  const [ready, setReady] = useState(false);
  const refreshHealth = useCallback(async () => {
    const result = await checkBackendHealth();
    setHealth(result);
    setReady(true);
  }, []);

  useEffect(() => {
    void refreshHealth();
  }, [refreshHealth]);

  useEffect(() => {
    localStorage.setItem(STORAGE_PREFIX + 'server_user', JSON.stringify(serverUser));
  }, [serverUser]);

  const live = health.reachable;
  // In live mode a user only counts if we also still hold their token.
  const activeUser = live ? (getToken() ? serverUser : null) : user;
  const timers = useRef<Record<string, number>>({});
  const pendingPatches = useRef<Record<string, object>>({});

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

  const refreshData = useCallback(async () => {
    if (!live || !getToken()) return;
    try {
      const [nextSessions, incidentList, transactionList, speakerList, config] = await Promise.all([
        request<MonitoringSession[]>('/api/sessions'),
        request<IncidentRecord[]>('/api/incidents'),
        request<SimulatedTransaction[]>('/api/transactions'),
        request<SpeakerProfile[]>('/api/speakers'),
        request<{ thresholds: Partial<RiskThresholds> }>('/api/settings'),
      ]);
      setServer({
        sessions: nextSessions,
        incidents: incidentList,
        transactions: transactionList,
        speakers: speakerList,
      });
      setThresholdsState((prev) => ({ ...prev, ...config.thresholds }));
    } catch (error) {
      if (!(error instanceof ApiError && error.status === 401)) {
        pushToast({ title: 'Could not load data', description: (error as Error).message, variant: 'error' });
      }
    }
  }, [live, pushToast]);

  useEffect(() => {
    void refreshData();
  }, [refreshData, serverUser]);

  useEffect(() => {
    const expire = () => {
      setToken(null);
      setServerUser(null);
      setServer(NO_DATA);
    };
    window.addEventListener('vg:unauthorized', expire);
    return () => window.removeEventListener('vg:unauthorized', expire);
  }, []);

  /** Run a server change, show why if it is refused, then reload. */
  const onServer = useCallback(
    async (action: () => Promise<unknown>, success?: string): Promise<{ ok: boolean; reason: string }> => {
      try {
        await action();
        if (success) pushToast({ title: success, variant: 'success' });
        return { ok: true, reason: success || 'Done' };
      } catch (error) {
        const reason = (error as Error).message;
        pushToast({ title: 'Refused by server', description: reason, variant: 'error' });
        return { ok: false, reason };
      } finally {
        await refreshData();
      }
    },
    [pushToast, refreshData]
  );

  const login = useCallback(
    async (email: string, password: string, name?: string, role: UserAccount['role'] = 'User') => {
      if (live) {
        try {
          const res = await request<{ token: string; user: UserAccount }>('/api/auth/login', {
            method: 'POST',
            json: { email, password },
          });
          setToken(res.token);
          setServerUser(res.user);
          pushToast({ title: 'Signed in', description: `${res.user.name} (${res.user.role})`, variant: 'success' });
          return true;
        } catch (error) {
          pushToast({ title: 'Sign-in failed', description: (error as Error).message, variant: 'error' });
          return false;
        }
      }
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
      pushToast({ title: 'Signed in', description: `Signed in as ${capitalized} (${role})`, variant: 'success' });
      return true;
    },
    [live, pushToast]
  );

  const logout = useCallback(() => {
    setUser(null);
    setToken(null);
    setServerUser(null);
    setServer(NO_DATA);
    pushToast({ title: 'Signed out', description: 'Session cleared.', variant: 'info' });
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
      if (live) {
        setServer((prev) => ({
          ...prev,
          incidents: prev.incidents.map((inc) => (inc.id === id ? { ...inc, ...patch } : inc)),
        }));
        // wait for typing to pause before saving notes
        window.clearTimeout(timers.current[id]);
        const merged = { ...pendingPatches.current[id], ...patch };
        pendingPatches.current[id] = merged;
        timers.current[id] = window.setTimeout(
          () => {
            delete pendingPatches.current[id];
            void onServer(() => request(`/api/incidents/${id}`, { method: 'PATCH', json: merged }));
          },
          'status' in patch ? 0 : 700
        );
        return;
      }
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
    [live, onServer]
  );

  const addTransaction = useCallback((tx: SimulatedTransaction) => {
    setTransactions((prev) => [tx, ...prev]);
  }, []);

  const verifyTransaction = useCallback(
    (id: string, method: string, notes: string) => {
      if (live) {
        void onServer(
          () => request(`/api/transactions/${id}/verify`, { method: 'POST', json: { method, notes } }),
          'Independent verification recorded'
        );
        return;
      }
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
    [live, onServer, pushToast]
  );

  const approveTransaction = useCallback(
    async (id: string): Promise<{ ok: boolean; reason: string }> => {
      if (live) {
        return onServer(
          () => request(`/api/transactions/${id}/approve`, { method: 'POST' }),
          'Simulated transaction approved'
        );
      }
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
    [live, onServer, transactions, pushToast]
  );

  const escalateTransaction = useCallback(
    (id: string, reason = 'Escalated to Security Operations & CFO Office.') => {
      if (live) {
        void onServer(() => request(`/api/transactions/${id}/escalate`, { method: 'POST' }), 'Transaction escalated');
        return;
      }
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
    [live, onServer, pushToast]
  );

  const rejectTransaction = useCallback(
    (id: string, reason = 'Rejected as potentially fraudulent impersonation attempt.') => {
      if (live) {
        void onServer(() => request(`/api/transactions/${id}/reject`, { method: 'POST' }), 'Transaction rejected');
        return;
      }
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
    [live, onServer, pushToast]
  );

  const createTransaction = useCallback(
    async (input: Record<string, unknown>) => {
      let created: SimulatedTransaction | null = null;
      await onServer(async () => {
        created = await request<SimulatedTransaction>('/api/transactions', { method: 'POST', json: input });
      });
      return created;
    },
    [onServer]
  );

  const enrolSpeaker = useCallback(
    async (form: FormData) => {
      const result = await onServer(
        () => request('/api/speakers', { method: 'POST', body: form }),
        'Voice reference enrolled'
      );
      return result.ok;
    },
    [onServer]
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
      if (live) {
        void onServer(() => request(`/api/speakers/${id}`, { method: 'DELETE' }), 'Voice reference deleted');
        return;
      }
      setSpeakers((prev) => prev.filter((s) => s.id !== id));
      pushToast({
        title: 'Voice reference deleted',
        description: 'Retained profile removed from local registry.',
        variant: 'info',
      });
    },
    [live, onServer, pushToast]
  );

  const setThresholds = useCallback(
    (next: RiskThresholds) => {
      setThresholdsState(next);
      if (!live) return;
      window.clearTimeout(timers.current.thresholds);
      timers.current.thresholds = window.setTimeout(() => {
        const { low_max, verify_max, high_min } = next;
        void request('/api/settings', { method: 'PUT', json: { thresholds: { low_max, verify_max, high_min } } }).catch(
          (error: Error) => pushToast({ title: 'Thresholds not saved', description: error.message, variant: 'error' })
        );
      }, 500);
    },
    [live, pushToast]
  );

  const resetDemoData = useCallback(() => {
    if (live) {
      pushToast({
        title: 'Live mode',
        description: 'Records are held by the server and are not replaced with sample data.',
        variant: 'info',
      });
      return;
    }
    setSessions(SEED_SESSIONS);
    setIncidents(SEED_INCIDENTS);
    setTransactions(SEED_TRANSACTIONS);
    setSpeakers(SEED_SPEAKERS);
    setThresholdsState(DEFAULT_THRESHOLDS);
    setPrivacy(DEFAULT_PRIVACY);
    pushToast({
      title: 'Demo dataset restored',
      description: 'Sample sessions, incidents, and ₹15L transaction reset.',
      variant: 'info',
    });
  }, [live, pushToast]);

  const shown: ServerData = live ? server : { sessions, incidents, transactions, speakers };

  const analytics: AnalyticsSummary = useMemo(() => {
    const flagged_interactions = shown.sessions.filter(
      (s) => s.risk_level === 'HIGH' || s.risk_level === 'VERIFY'
    ).length;
    const pending_verification = shown.incidents.filter(
      (i) => i.status === 'PENDING_VERIFICATION' || i.status === 'OPEN' || i.status === 'ESCALATED'
    ).length;
    const resolved_incidents = shown.incidents.filter((i) => i.status === 'RESOLVED').length;

    const counts: Record<RiskLevel, number> = {
      HIGH: 0,
      VERIFY: 0,
      LOW: 0,
      INSUFFICIENT_EVIDENCE: 0,
    };
    shown.sessions.forEach((s) => {
      counts[s.risk_level] += 1;
    });

    const dayLabels = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
    const buckets = new Map<string, { analyzed: number; flagged: number }>();
    dayLabels.forEach((d) => buckets.set(d, { analyzed: 0, flagged: 0 }));

    shown.sessions.forEach((s) => {
      const idx = (new Date(s.started_at).getDay() + 6) % 7;
      const label = dayLabels[idx];
      const bucket = buckets.get(label)!;
      bucket.analyzed += 1;
      if (s.risk_level === 'HIGH' || s.risk_level === 'VERIFY') {
        bucket.flagged += 1;
      }
    });

    return {
      analyzed_calls: shown.sessions.length,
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
  }, [shown.sessions, shown.incidents]);

  const value = useMemo<VoiceGuardContextValue>(
    () => ({
      user: activeUser,
      login,
      live,
      ready,
      refreshData,
      createTransaction,
      enrolSpeaker,
      logout,
      health,
      refreshHealth,
      sessions: shown.sessions,
      addSession,
      updateSession,
      incidents: shown.incidents,
      addIncident,
      updateIncident,
      transactions: shown.transactions,
      addTransaction,
      verifyTransaction,
      approveTransaction,
      escalateTransaction,
      rejectTransaction,
      speakers: shown.speakers,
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
      activeUser,
      login,
      live,
      ready,
      server,
      refreshData,
      createTransaction,
      enrolSpeaker,
      setThresholds,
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
