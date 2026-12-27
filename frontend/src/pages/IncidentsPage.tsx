import { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Download,
  Filter,
  Search,
  ShieldAlert,
  X,
} from 'lucide-react';
import {
  AudioQualityBadge,
  Button,
  IncidentStatusBadge,
  PageHeader,
  RiskBadge,
} from '@/components/ui';
import { useVoiceGuard } from '@/services/store';
import type { IncidentRecord, IncidentStatus, RiskLevel } from '@/types/voiceguard';
import { downloadFile, formatDateTime, formatINR, getActionLabel } from '@/utils/format';

export function IncidentsPage() {
  const { incidents, updateIncident, pushToast } = useVoiceGuard();
  const [query, setQuery] = useState('');
  const [riskFilter, setRiskFilter] = useState<'ALL' | RiskLevel>('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | IncidentStatus>('ALL');
  const [selectedId, setSelectedId] = useState<string | null>(incidents[0]?.id || null);

  const filtered = useMemo(() => {
    return incidents.filter((inc) => {
      if (riskFilter !== 'ALL' && inc.risk_level !== riskFilter) return false;
      if (statusFilter !== 'ALL' && inc.status !== statusFilter) return false;
      if (query.trim()) {
        const q = query.toLowerCase();
        return (
          inc.id.toLowerCase().includes(q) ||
          inc.session_id.toLowerCase().includes(q) ||
          inc.title.toLowerCase().includes(q) ||
          inc.claimed_caller.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [incidents, query, riskFilter, statusFilter]);

  const selected: IncidentRecord | null = incidents.find((i) => i.id === selectedId) || null;

  const handleStatusChange = (status: IncidentStatus) => {
    if (!selected) return;
    updateIncident(selected.id, { status });
    pushToast({
      title: `Incident ${selected.id} updated`,
      description: `Status set to ${status.replace('_', ' ')}.`,
      variant: status === 'RESOLVED' ? 'success' : 'info',
    });
  };

  const handleDownload = (inc: IncidentRecord) => {
    downloadFile(
      `voiceguard-incident-${inc.id}.json`,
      JSON.stringify(
        {
          report_type: 'VoiceGuard Security Incident Report',
          exported_at: new Date().toISOString(),
          privacy_notice: 'Metadata-only accountability record. No source audio retained.',
          incident: inc,
        },
        null,
        2
      )
    );
    pushToast({ title: 'Incident report exported', description: `${inc.id}.json`, variant: 'info' });
  };

  return (
    <div>
      <PageHeader
        title="Incidents & Audit History"
        description="Accountability log of flagged interactions, risk-state transitions, transaction decisions, and resolution notes (metadata only)."
      />

      {/* Filter toolbar */}
      <div className="vg-card p-4 mb-5 flex flex-col md:flex-row items-stretch md:items-center gap-3">
        <div className="relative flex-1">
          <Search className="h-4 w-4 text-neutral-500 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search by incident ID, session, caller, or title…"
            className="w-full rounded-lg border border-neutral-700/80 bg-neutral-900 pl-9 pr-3 py-2 text-xs text-white placeholder:text-neutral-500 focus:border-neutral-300/60 focus:outline-none"
          />
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <Filter className="h-3.5 w-3.5 text-neutral-500 hidden sm:block" />
          <select
            value={riskFilter}
            onChange={(e) => setRiskFilter(e.target.value as 'ALL' | RiskLevel)}
            className="rounded-lg border border-neutral-700/80 bg-neutral-900 px-3 py-2 text-xs text-neutral-200 focus:outline-none focus:border-neutral-300/60"
          >
            <option value="ALL">All Risk Levels</option>
            <option value="HIGH">High Risk</option>
            <option value="VERIFY">Verify</option>
            <option value="LOW">Low Risk</option>
            <option value="INSUFFICIENT_EVIDENCE">Insufficient Evidence</option>
          </select>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'ALL' | IncidentStatus)}
            className="rounded-lg border border-neutral-700/80 bg-neutral-900 px-3 py-2 text-xs text-neutral-200 focus:outline-none focus:border-neutral-300/60"
          >
            <option value="ALL">All Statuses</option>
            <option value="OPEN">Open</option>
            <option value="PENDING_VERIFICATION">Pending Verification</option>
            <option value="ESCALATED">Escalated</option>
            <option value="RESOLVED">Resolved</option>
          </select>
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        {/* Table */}
        <div className={selected ? 'xl:col-span-7 vg-card overflow-hidden' : 'xl:col-span-12 vg-card overflow-hidden'}>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-neutral-900/60 text-[11px] uppercase tracking-wider text-neutral-400 border-b border-neutral-800/70">
                <tr>
                  <th className="px-4 py-3 font-medium">Incident</th>
                  <th className="px-3 py-3 font-medium">Risk</th>
                  <th className="px-3 py-3 font-medium">Status</th>
                  <th className="px-3 py-3 font-medium">Amount</th>
                  <th className="px-4 py-3 font-medium text-right">Updated</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-800/60">
                {filtered.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-10 text-center text-xs text-neutral-400">
                      No incidents match the active filters.
                    </td>
                  </tr>
                ) : (
                  filtered.map((inc) => (
                    <tr
                      key={inc.id}
                      onClick={() => setSelectedId(inc.id)}
                      className={`cursor-pointer transition-colors ${
                        selectedId === inc.id ? 'bg-neutral-200/10' : 'hover:bg-neutral-800/35'
                      }`}
                    >
                      <td className="px-4 py-3.5">
                        <p className="font-medium text-white text-xs sm:text-sm">{inc.title}</p>
                        <p className="text-[11px] font-mono text-neutral-400 mt-0.5">
                          {inc.id} · {inc.session_id} · {inc.claimed_caller}
                        </p>
                      </td>
                      <td className="px-3 py-3.5">
                        <RiskBadge level={inc.risk_level} size="xs" />
                      </td>
                      <td className="px-3 py-3.5">
                        <IncidentStatusBadge status={inc.status} />
                      </td>
                      <td className="px-3 py-3.5 font-mono text-xs text-neutral-200 whitespace-nowrap">
                        {inc.transaction_amount ? formatINR(inc.transaction_amount) : '—'}
                      </td>
                      <td className="px-4 py-3.5 text-right text-[11px] text-neutral-400 whitespace-nowrap">
                        {formatDateTime(inc.updated_at)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Detail Inspector */}
        {selected ? (
          <div className="xl:col-span-5 vg-card p-5 space-y-4">
            <div className="flex items-start justify-between gap-3 border-b border-neutral-800/70 pb-4">
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-xs font-mono text-neutral-300">{selected.id}</span>
                  <IncidentStatusBadge status={selected.status} />
                  <RiskBadge level={selected.risk_level} size="xs" />
                </div>
                <h2 className="mt-1.5 text-base font-semibold text-white">{selected.title}</h2>
                <p className="text-xs text-neutral-400 mt-0.5">
                  Session {selected.session_id} · {selected.claimed_caller}
                </p>
              </div>
              <button
                onClick={() => setSelectedId(null)}
                className="p-1 text-neutral-400 hover:text-white cursor-pointer"
                aria-label="Close detail"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid grid-cols-3 gap-2.5 text-center">
              <div className="rounded-lg border border-neutral-800 bg-neutral-900/70 p-2.5">
                <p className="text-[10px] uppercase text-neutral-400">Risk</p>
                <p className="font-mono text-sm font-bold text-white mt-0.5">
                  {selected.risk_index ?? '—'}
                </p>
              </div>
              <div className="rounded-lg border border-neutral-800 bg-neutral-900/70 p-2.5">
                <p className="text-[10px] uppercase text-neutral-400">Synthetic</p>
                <p className="font-mono text-sm font-bold text-white mt-0.5">
                  {selected.synthetic_score !== null ? selected.synthetic_score.toFixed(2) : 'N/A'}
                </p>
              </div>
              <div className="rounded-lg border border-neutral-800 bg-neutral-900/70 p-2.5 flex flex-col items-center justify-center">
                <p className="text-[10px] uppercase text-neutral-400 mb-1">Quality</p>
                <AudioQualityBadge quality={selected.audio_quality} />
              </div>
            </div>

            <div className="rounded-lg border border-neutral-200/20 bg-neutral-200/8 px-3 py-2.5 text-xs">
              <p className="font-medium text-neutral-200">Recommended Action</p>
              <p className="text-neutral-200 mt-0.5">{getActionLabel(selected.recommended_action)}</p>
            </div>

            <div>
              <p className="text-[11px] font-medium uppercase tracking-wider text-neutral-400 mb-1.5">
                Recorded Evidence
              </p>
              <ul className="space-y-1.5">
                {selected.evidence.map((ev, idx) => (
                  <li key={idx} className="text-xs text-neutral-300 flex items-start gap-2">
                    <span className="mt-1.5 h-1.5 w-1.5 rounded-full bg-rose-400 shrink-0" />
                    <span>{ev}</span>
                  </li>
                ))}
              </ul>
            </div>

            {selected.risk_history.length > 0 ? (
              <div>
                <p className="text-[11px] font-medium uppercase tracking-wider text-neutral-400 mb-1.5">
                  Risk State History
                </p>
                <div className="space-y-1.5 max-h-36 overflow-y-auto pr-1">
                  {selected.risk_history.map((h, i) => (
                    <div
                      key={i}
                      className="rounded-lg bg-neutral-900/70 border border-neutral-800/80 px-2.5 py-2 text-[11px] flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <span className="font-mono text-neutral-400 mr-2">{formatDateTime(h.timestamp)}</span>
                        <span className="text-neutral-200">{h.reason}</span>
                      </div>
                      <RiskBadge level={h.risk_level} size="xs" />
                    </div>
                  ))}
                </div>
              </div>
            ) : null}

            <div>
              <label className="block text-[11px] font-medium uppercase tracking-wider text-neutral-400 mb-1.5">
                Resolution Notes
              </label>
              <textarea
                rows={3}
                value={selected.resolution_notes}
                onChange={(e) => updateIncident(selected.id, { resolution_notes: e.target.value })}
                placeholder="Document out-of-band callback outcome, analyst observations, and closure justification…"
                className="w-full rounded-lg border border-neutral-700/80 bg-neutral-900 px-3 py-2 text-xs text-white placeholder:text-neutral-500 focus:border-neutral-300/60 focus:outline-none resize-none"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-neutral-800/70">
              <div className="flex items-center gap-2">
                <Button size="sm" variant="success" onClick={() => handleStatusChange('RESOLVED')}>
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  Resolve
                </Button>
                <Button size="sm" variant="danger" onClick={() => handleStatusChange('ESCALATED')}>
                  <ShieldAlert className="h-3.5 w-3.5" />
                  Escalate
                </Button>
              </div>
              <Button size="sm" variant="secondary" onClick={() => handleDownload(selected)}>
                <Download className="h-3.5 w-3.5" />
                Export JSON
              </Button>
            </div>

            <p className="text-[10px] font-mono text-neutral-500">
              Model: {selected.model_version} · Privacy: Audio NOT retained
            </p>
          </div>
        ) : null}
      </div>
    </div>
  );
}
