import { Link } from 'react-router-dom';
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Lock,
  Radio,
  ShieldAlert,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Button, MetricTile, PageHeader, RiskBadge } from '@/components/ui';
import { useVoiceGuard } from '@/services/store';
import { formatDateTime, formatINR } from '@/utils/format';

export function DashboardPage() {
  const { analytics, sessions, transactions } = useVoiceGuard();
  const pausedTx = transactions.find((t) => t.status === 'PAUSED' && t.risk_level === 'HIGH');
  const recentSessions = sessions.slice(0, 6);

  return (
    <div>
      <PageHeader
        title="Security Center"
        description="Real-time overview of analyzed voice sessions, flagged impersonation risks, and pending verifications."
        actions={
          <Link to="/monitoring">
            <Button>
              <Radio className="h-4 w-4" />
              Start Monitoring
            </Button>
          </Link>
        }
      />

      {/* Active high-risk transaction pause banner */}
      {pausedTx ? (
        <div className="mb-6 rounded-xl border border-rose-500/35 bg-rose-500/10 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <div className="h-10 w-10 rounded-xl bg-rose-500/20 border border-rose-500/35 flex items-center justify-center shrink-0">
              <Lock className="h-5 w-5 text-rose-300" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <p className="text-sm font-semibold text-white">
                  Transaction paused — {formatINR(pausedTx.amount)} ({pausedTx.claimed_role})
                </p>
                <RiskBadge level={pausedTx.risk_level} size="xs" />
              </div>
              <p className="mt-1 text-xs text-rose-100/80 max-w-2xl">{pausedTx.policy_reason}</p>
            </div>
          </div>
          <Link to="/transactions" className="shrink-0">
            <Button variant="danger" size="sm">
              Review Hold
              <ArrowRight className="h-3.5 w-3.5" />
            </Button>
          </Link>
        </div>
      ) : null}

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4 mb-6">
        <MetricTile
          label="Analyzed Sessions"
          value={analytics.analyzed_calls}
          sublabel="Live monitoring & uploaded files"
          icon={<Activity className="h-5 w-5" />}
          accent="sky"
        />
        <MetricTile
          label="Flagged Interactions"
          value={analytics.flagged_interactions}
          sublabel="High Risk or Verify classification"
          icon={<ShieldAlert className="h-5 w-5" />}
          accent="rose"
        />
        <MetricTile
          label="Pending Verification"
          value={analytics.pending_verification}
          sublabel="Open, awaiting review or escalated"
          icon={<AlertTriangle className="h-5 w-5" />}
          accent="amber"
        />
        <MetricTile
          label="Resolved Incidents"
          value={analytics.resolved_incidents}
          sublabel="Documented accountability records"
          icon={<CheckCircle2 className="h-5 w-5" />}
          accent="emerald"
        />
      </div>

      {/* Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 mb-6">
        <div className="lg:col-span-8 vg-card p-5">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-sm font-semibold text-white">Daily Analysis Activity</h2>
              <p className="text-xs text-neutral-400">Sessions analyzed vs flagged from current session history</p>
            </div>
            <div className="flex items-center gap-4 text-[11px] text-neutral-400">
              <span className="flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-sm bg-zinc-200" />
                Analyzed
              </span>
              <span className="flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-sm bg-[#BE123C]" />
                Flagged
              </span>
            </div>
          </div>

          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={analytics.daily_activity} barGap={4}>
                <CartesianGrid stroke="rgba(255, 255, 255,0.08)" vertical={false} />
                <XAxis
                  dataKey="day"
                  axisLine={false}
                  tickLine={false}
                  tick={{ fill: '#8A8A8A', fontSize: 12 }}
                />
                <YAxis
                  allowDecimals={false}
                  axisLine={false}
                  tickLine={false}
                  tick={{ fill: '#8A8A8A', fontSize: 12 }}
                  width={28}
                />
                <Tooltip
                  cursor={{ fill: 'rgba(255, 255, 255,0.06)' }}
                  contentStyle={{
                    backgroundColor: '#151518',
                    borderColor: '#2E2E35',
                    borderRadius: 8,
                    fontSize: 12,
                    color: '#F4F4F5',
                  }}
                />
                <Bar dataKey="analyzed" name="Analyzed" fill="#E4E4E7" radius={[4, 4, 0, 0]} maxBarSize={28} />
                <Bar dataKey="flagged" name="Flagged" fill="#BE123C" radius={[4, 4, 0, 0]} maxBarSize={28} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="lg:col-span-4 vg-card p-5 flex flex-col">
          <div className="mb-3">
            <h2 className="text-sm font-semibold text-white">Risk Distribution</h2>
            <p className="text-xs text-neutral-400">Across {analytics.analyzed_calls} recorded sessions</p>
          </div>

          <div className="h-52 w-full flex-1">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={analytics.risk_distribution}
                  dataKey="value"
                  nameKey="name"
                  innerRadius={56}
                  outerRadius={82}
                  paddingAngle={4}
                  stroke="none"
                >
                  {analytics.risk_distribution.map((entry) => (
                    <Cell key={entry.key} fill={entry.color} />
                  ))}
                </Pie>
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#141414',
                    borderColor: 'rgba(255, 255, 255,0.2)',
                    borderRadius: 10,
                    fontSize: 12,
                    color: '#EDEDED',
                  }}
                />
              </PieChart>
            </ResponsiveContainer>
          </div>

          <div className="grid grid-cols-2 gap-2 pt-3 border-t border-neutral-800/70">
            {analytics.risk_distribution.map((entry) => (
              <div key={entry.key} className="flex items-center justify-between text-xs px-2 py-1 rounded bg-neutral-900/60">
                <span className="flex items-center gap-1.5 text-neutral-300 truncate">
                  <span className="h-2 w-2 rounded-full shrink-0" style={{ backgroundColor: entry.color }} />
                  {entry.name}
                </span>
                <span className="font-mono font-semibold text-white ml-2">{entry.value}</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Recent Interactions */}
      <div className="vg-card overflow-hidden">
        <div className="px-5 py-4 border-b border-neutral-800/70 flex items-center justify-between">
          <div>
            <h2 className="text-sm font-semibold text-white">Recent Interactions</h2>
            <p className="text-xs text-neutral-400">Latest monitoring sessions and uploaded audio analyses</p>
          </div>
          <Link to="/incidents" className="text-xs font-medium text-neutral-300 hover:text-neutral-200 flex items-center gap-1">
            View Incidents
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-neutral-900/60 text-[11px] uppercase tracking-wider text-neutral-400 border-b border-neutral-800/70">
              <tr>
                <th className="px-5 py-3 font-medium">Session</th>
                <th className="px-4 py-3 font-medium">Mode</th>
                <th className="px-4 py-3 font-medium">Synthetic Score</th>
                <th className="px-4 py-3 font-medium">Risk Index</th>
                <th className="px-4 py-3 font-medium">Assessment</th>
                <th className="px-4 py-3 font-medium">Timestamp</th>
                <th className="px-5 py-3 font-medium text-right">Privacy</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-800/60">
              {recentSessions.map((session) => (
                <tr key={session.id} className="hover:bg-neutral-800/30 transition-colors">
                  <td className="px-5 py-3.5">
                    <p className="font-medium text-neutral-100 text-sm">{session.title}</p>
                    <p className="text-xs font-mono text-neutral-400 mt-0.5">
                      {session.id} · {session.source_label}
                    </p>
                  </td>
                  <td className="px-4 py-3.5 text-xs text-neutral-300 whitespace-nowrap">
                    {session.mode === 'live_monitoring' ? 'Live monitoring' : 'Audio analysis'}
                  </td>
                  <td className="px-4 py-3.5 font-mono text-xs text-neutral-200 tabular-nums">
                    {session.latest_synthetic_score === null ? 'N/A' : session.latest_synthetic_score.toFixed(2)}
                  </td>
                  <td className="px-4 py-3.5 font-mono text-xs font-semibold text-white tabular-nums">
                    {session.risk_index === null ? '—' : `${session.risk_index} / 100`}
                  </td>
                  <td className="px-4 py-3.5">
                    <RiskBadge level={session.risk_level} size="xs" />
                  </td>
                  <td className="px-4 py-3.5 text-xs text-neutral-400 whitespace-nowrap">
                    {formatDateTime(session.started_at)}
                  </td>
                  <td className="px-5 py-3.5 text-right text-xs text-neutral-500">
                    Discarded
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
