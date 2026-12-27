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

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<LandingPage />} />
      <Route path="/login" element={<LoginPage />} />

      <Route element={<AppLayout />}>
        <Route path="/dashboard" element={<DashboardPage />} />
        <Route path="/monitoring" element={<LiveMonitoringPage />} />
        <Route path="/analyze" element={<AudioAnalysisPage />} />
        <Route path="/transactions" element={<TransactionsPage />} />
        <Route path="/incidents" element={<IncidentsPage />} />
        <Route path="/speakers" element={<SpeakerProfilesPage />} />
        <Route path="/analytics" element={<AnalyticsPage />} />
        <Route path="/settings" element={<SettingsPage />} />
      </Route>

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
