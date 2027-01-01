import { useEffect, useState } from 'react';
import { request } from '@/services/api';
import { useVoiceGuard } from '@/services/store';
import { formatDateTime } from '@/utils/format';

interface Entry {
  seq: number;
  at: string;
  actor: string;
  action: string;
  target: string;
  detail: string;
  hash: string;
}

/** The server's hash-chained log: any edited row breaks the chain. */
export function AuditTrail() {
  const { live, user, incidents, transactions } = useVoiceGuard();
  const [log, setLog] = useState<{ chain_intact: boolean; entries: Entry[] } | null>(null);

  useEffect(() => {
    if (!live || !user || user.role === 'User') return;
    request<{ chain_intact: boolean; entries: Entry[] }>('/api/audit')
      .then(setLog)
      .catch(() => setLog(null));
  }, [live, user, incidents, transactions]);

  if (!log) return null;

  return (
    <div className="vg-card mt-6 overflow-hidden">
      <div className="px-5 py-4 border-b border-neutral-800/70 flex items-center justify-between gap-3">
        <h2 className="text-sm font-semibold text-white">Audit Trail</h2>
        <span
          className={`rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${
            log.chain_intact
              ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-300'
              : 'border-rose-500/35 bg-rose-500/10 text-rose-300'
          }`}
        >
          {log.chain_intact ? 'Hash chain intact' : 'TAMPERING DETECTED'}
        </span>
      </div>
      <div className="max-h-80 overflow-auto">
        <table className="w-full text-left text-xs">
          <tbody className="divide-y divide-neutral-800/60">
            {log.entries.map((entry) => (
              <tr key={entry.seq} className="text-neutral-300">
                <td className="px-5 py-2 whitespace-nowrap text-neutral-500">{formatDateTime(entry.at)}</td>
                <td className="px-3 py-2">{entry.actor}</td>
                <td className="px-3 py-2 font-mono text-white">{entry.action}</td>
                <td className="px-3 py-2 font-mono">{entry.target}</td>
                <td className="px-3 py-2">{entry.detail}</td>
                <td className="px-5 py-2 font-mono text-neutral-500">{entry.hash}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
