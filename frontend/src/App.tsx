import { Navigate, Route, Routes } from 'react-router-dom';
import { AppLayout } from '@/components/AppLayout';
import { LandingPage } from '@/pages/LandingPage';
import { LoginPage } from '@/pages/LoginPage';
import { DashboardPage } from '@/pages/DashboardPage';
import { LiveMonitoringPage } from '@/pages/LiveMonitoringPage';
import { AudioAnalysisPage } from '@/pages/AudioAnalysisPage';
import { TransactionsPage } from '@/pages/TransactionsPage';
import { IncidentsPage } from '@/pages/IncidentsPage';
import { SpeakerProfilesPage } from '@/pages/SpeakerProfilesPage';
import { AnalyticsPage } from '@/pages/AnalyticsPage';
import { SettingsPage } from '@/pages/SettingsPage';
import { useVoiceGuard } from '@/services/store';
import type { UserAccount } from '@/types/voiceguard';

/**
 * Ensures each signed-in role only accesses its own side of VoiceGuard.
 * Unauthenticated users redirect to /login; disallowed routes redirect to /dashboard.
 */
function RoleRoute({
  allow,
  children,
}: {
  allow: UserAccount['role'][];
  children: React.ReactNode;
}) {
  const { user } = useVoiceGuard();
  if (!user) return <Navigate to="/login" replace />;
  if (!allow.includes(user.role)) return <Navigate to="/dashboard" replace />;
  return <>{children}</>;
}

export default function App() {
  const { ready } = useVoiceGuard();
  if (!ready) {
    return <div className="min-h-screen grid place-items-center text-sm text-neutral-500">Connecting to VoiceGuard…</div>;
  }
  return (
    <Routes>
      <Route path="/" element={<LandingPage />} />
      <Route path="/login" element={<LoginPage />} />

      <Route element={<AppLayout />}>
        <Route
          path="/dashboard"
          element={
            <RoleRoute allow={['User', 'Security Analyst', 'Administrator']}>
              <DashboardPage />
            </RoleRoute>
          }
        />
        <Route
          path="/monitoring"
          element={
            <RoleRoute allow={['User', 'Security Analyst', 'Administrator']}>
              <LiveMonitoringPage />
            </RoleRoute>
          }
        />
        <Route
          path="/analyze"
          element={
            <RoleRoute allow={['User', 'Security Analyst', 'Administrator']}>
              <AudioAnalysisPage />
            </RoleRoute>
          }
        />
        <Route
          path="/transactions"
          element={
            <RoleRoute allow={['User', 'Security Analyst', 'Administrator']}>
              <TransactionsPage />
            </RoleRoute>
          }
        />
        <Route
          path="/incidents"
          element={
            <RoleRoute allow={['User', 'Security Analyst', 'Administrator']}>
              <IncidentsPage />
            </RoleRoute>
          }
        />
        <Route
          path="/speakers"
          element={
            <RoleRoute allow={['Administrator']}>
              <SpeakerProfilesPage />
            </RoleRoute>
          }
        />
        <Route
          path="/analytics"
          element={
            <RoleRoute allow={['Security Analyst', 'Administrator']}>
              <AnalyticsPage />
            </RoleRoute>
          }
        />
        <Route
          path="/settings"
          element={
            <RoleRoute allow={['Administrator']}>
              <SettingsPage />
            </RoleRoute>
          }
        />
      </Route>

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
