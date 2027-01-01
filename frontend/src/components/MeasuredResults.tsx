import { useEffect, useState, type ReactNode } from 'react';
import { request } from '@/services/api';
import { useVoiceGuard } from '@/services/store';

interface Group {
  n_real?: number;
  n_fake?: number;
  accuracy?: number | null;
  recall?: number | null;
  fpr?: number | null;
  fnr?: number | null;
  precision?: number | null;
  eer?: number | null;
}

interface Report {
  available: boolean;
  generated_at: string;
  model_version: string;
  overall: Group;
  by_language: Record<string, Group>;
  by_condition: Record<string, Group>;
  latency: { p50_ms: number; p95_ms: number; initial_detection_s: number; hardware: string };
  not_measured: string[];
}

const pct = (value?: number | null) => (value == null ? 'n/a' : `${(value * 100).toFixed(1)}%`);

/** Numbers from `python -m eval.run_eval`. Shows the fallback until a run exists. */
export function MeasuredResults({ fallback }: { fallback: ReactNode }) {
  const { live, user } = useVoiceGuard();
  const [report, setReport] = useState<Report | null>(null);

  useEffect(() => {
    if (!live || !user) return;
    request<Report>('/api/metrics')
      .then((data) => setReport(data.available ? data : null))
      .catch(() => setReport(null));
  }, [live, user]);

  if (!report) return <>{fallback}</>;

  const headline: Array<[string, string]> = [
    ['Accuracy', pct(report.overall.accuracy)],
    ['Precision', pct(report.overall.precision)],
    ['Recall', pct(report.overall.recall)],
    ['False positive rate', pct(report.overall.fpr)],
    ['False negative rate', pct(report.overall.fnr)],
    ['Equal error rate', pct(report.overall.eer)],
    ['Inference p50 / p95', `${report.latency.p50_ms} / ${report.latency.p95_ms} ms`],
    ['First verdict', `${report.latency.initial_detection_s} s`],
  ];

  const table = (title: string, groups: Record<string, Group>) => (
    <div className="overflow-x-auto px-5 pb-5">
      <h3 className="text-xs font-semibold text-white mb-2">{title}</h3>
      <table className="w-full text-left text-xs">
        <thead className="text-[11px] uppercase tracking-wider text-neutral-500 border-b border-neutral-800">
          <tr>
            {['Group', 'Real / fake', 'Accuracy', 'Recall', 'FPR', 'EER'].map((head) => (
              <th key={head} className="py-2 pr-4 font-medium">{head}</th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-neutral-800/60 text-neutral-200 tabular-nums">
          {Object.entries(groups).map(([name, group]) => (
            <tr key={name}>
              <td className="py-2 pr-4 font-mono">{name}</td>
              <td className="py-2 pr-4">{group.n_real} / {group.n_fake}</td>
              <td className="py-2 pr-4">{pct(group.accuracy)}</td>
              <td className="py-2 pr-4">{pct(group.recall)}</td>
              <td className="py-2 pr-4">{pct(group.fpr)}</td>
              <td className="py-2 pr-4">{pct(group.eer)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );

  return (
    <div className="vg-card overflow-hidden">
      <div className="px-5 py-4 border-b border-neutral-800/70">
        <h2 className="text-sm font-semibold text-white">Measured AI Evaluation</h2>
        <p className="text-xs text-neutral-400">
          Test audio the detector never trained on · {report.model_version} · {report.latency.hardware} ·{' '}
          {report.generated_at}
        </p>
      </div>
      <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3 p-5">
        {headline.map(([metric, value]) => (
          <div key={metric} className="rounded-lg border border-neutral-800 bg-neutral-900/60 p-3.5">
            <p className="text-xs font-medium text-neutral-200">{metric}</p>
            <p className="mt-1.5 text-lg font-mono font-bold text-white">{value}</p>
          </div>
        ))}
      </div>
      {table('By language', report.by_language)}
      {table('By audio condition', report.by_condition)}
      <div className="px-5 pb-5 text-[11px] text-neutral-500">
        Not measured: {report.not_measured.join(' ')}
      </div>
    </div>
  );
}
