import { BarChart3, Clock, FlaskConical, Globe } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { PageHeader } from '@/components/ui';
import { useVoiceGuard } from '@/services/store';
import { MeasuredResults } from '@/components/MeasuredResults';
import { AuditTrail } from '@/components/AuditTrail';

const PENDING_BENCHMARKS = [
  { metric: 'Accuracy', desc: 'Overall correct classification on documented test set' },
  { metric: 'Precision', desc: 'Reliability of flagged synthetic detections' },
  { metric: 'Recall', desc: 'Proportion of synthetic samples caught' },
  { metric: 'False Positive Rate (FPR)', desc: 'Genuine samples incorrectly flagged' },
  { metric: 'False Negative Rate (FNR)', desc: 'Synthetic samples missed by detector' },
  { metric: 'Equal Error Rate (EER)', desc: 'Standard anti-spoofing benchmark metric' },
  { metric: 'Latency (Initial / p50 / p95)', desc: 'Measured end-to-end inference timing on deployment hardware' },
  { metric: 'Language Subset Results', desc: 'English, Hindi, and Marathi pilot sets' },
];

export function AnalyticsPage() {
  const { sessions, analytics } = useVoiceGuard();

  const langCounts = sessions.reduce<Record<string, { lang: string; count: number; flagged: number }>>(
    (acc, s) => {
      const key = s.language.toUpperCase();
      if (!acc[key]) acc[key] = { lang: key, count: 0, flagged: 0 };
      acc[key].count += 1;
      if (s.risk_level === 'HIGH' || s.risk_level === 'VERIFY') acc[key].flagged += 1;
      return acc;
    },
    {}
  );

  const latencyData = sessions
    .filter((s) => s.analysis_latency_ms !== null)
    .slice(0, 8)
    .map((s) => ({
      session: s.id,
      latency: s.analysis_latency_ms,
    }));

  const avgLatency =
    latencyData.length > 0
      ? Math.round(latencyData.reduce((sum, d) => sum + (d.latency || 0), 0) / latencyData.length)
      : 0;

  return (
    <div>
      <PageHeader
        title="Analytics & Evaluation"
        description="Session history figures, followed by the measured evaluation of the detection model."
      />

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-6">
        <div className="vg-card p-5">
          <div className="flex items-center gap-2 text-xs text-neutral-400">
            <BarChart3 className="h-4 w-4 text-neutral-300" />
            Total Recorded Sessions
          </div>
          <p className="mt-2 text-3xl font-bold text-white tabular-nums">{analytics.analyzed_calls}</p>
        </div>
        <div className="vg-card p-5">
          <div className="flex items-center gap-2 text-xs text-neutral-400">
            <Clock className="h-4 w-4 text-emerald-400" />
            Avg. Recorded Latency
          </div>
          <p className="mt-2 text-3xl font-bold font-mono text-white tabular-nums">
            {avgLatency} <span className="text-sm font-normal text-neutral-400">ms</span>
          </p>
        </div>
        <div className="vg-card p-5">
          <div className="flex items-center gap-2 text-xs text-neutral-400">
            <Globe className="h-4 w-4 text-neutral-300" />
            Languages in History
          </div>
          <p className="mt-2 text-3xl font-bold text-white tabular-nums">{Object.keys(langCounts).length}</p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 mb-6">
        <div className="vg-card p-5">
          <h2 className="text-sm font-semibold text-white mb-1">Sessions by Language Tag</h2>
          <p className="text-xs text-neutral-400 mb-4">Pilot English (EN), Hindi (HI), and Marathi (MR) coverage</p>
          <div className="h-60">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={Object.values(langCounts)}>
                <CartesianGrid stroke="rgba(255, 255, 255,0.08)" vertical={false} />
                <XAxis dataKey="lang" tick={{ fill: '#8A8A8A', fontSize: 12 }} axisLine={false} tickLine={false} />
                <YAxis allowDecimals={false} tick={{ fill: '#8A8A8A', fontSize: 12 }} axisLine={false} tickLine={false} width={28} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#151518',
                    borderColor: '#2E2E35',
                    borderRadius: 8,
                    fontSize: 12,
                    color: '#F4F4F5',
                  }}
                />
                <Bar dataKey="count" name="Total" fill="#E4E4E7" radius={[4, 4, 0, 0]} maxBarSize={40} />
                <Bar dataKey="flagged" name="Flagged" fill="#BE123C" radius={[4, 4, 0, 0]} maxBarSize={40} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="vg-card p-5">
          <h2 className="text-sm font-semibold text-white mb-1">Per-Session Latency (ms)</h2>
          <p className="text-xs text-neutral-400 mb-4">Inference time recorded with each session</p>
          <div className="h-60">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={latencyData}>
                <CartesianGrid stroke="rgba(255, 255, 255,0.08)" vertical={false} />
                <XAxis dataKey="session" tick={{ fill: '#8A8A8A', fontSize: 11 }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fill: '#8A8A8A', fontSize: 11 }} axisLine={false} tickLine={false} width={36} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#141414',
                    borderColor: 'rgba(255, 255, 255,0.2)',
                    borderRadius: 10,
                    fontSize: 12,
                    color: '#EDEDED',
                  }}
                />
                <Bar dataKey="latency" name="Latency (ms)" fill="#10B981" radius={[6, 6, 0, 0]} maxBarSize={36} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      <MeasuredResults
        fallback={
          <div className="vg-card overflow-hidden">
            <div className="px-5 py-4 border-b border-neutral-800/70 flex items-center justify-between flex-wrap gap-2">
              <div className="flex items-center gap-2.5">
                <FlaskConical className="h-4 w-4 text-amber-400" />
                <div>
                  <h2 className="text-sm font-semibold text-white">Validated AI Evaluation Metrics</h2>
                  <p className="text-xs text-neutral-400">
                    Reserved for reproducible evaluation test outputs — no placeholder accuracy numbers shown.
                  </p>
                </div>
              </div>
              <span className="rounded-full border border-amber-500/35 bg-amber-500/10 px-2.5 py-0.5 text-[11px] font-medium text-amber-300">
                Awaiting Evaluation Run
              </span>
            </div>

            <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3 p-5">
              {PENDING_BENCHMARKS.map((item) => (
                <div key={item.metric} className="rounded-lg border border-neutral-800 bg-neutral-900/60 p-3.5">
                  <p className="text-xs font-medium text-neutral-200">{item.metric}</p>
                  <p className="mt-1.5 text-lg font-mono font-bold text-neutral-500">Pending</p>
                  <p className="mt-1 text-[11px] text-neutral-500 leading-snug">{item.desc}</p>
                </div>
              ))}
            </div>
          </div>
        }
      />
      <AuditTrail />
    </div>
  );
}
