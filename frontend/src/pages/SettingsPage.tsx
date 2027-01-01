import { useState } from 'react';
import { RefreshCw, RotateCcw, Server, Shield, Sliders } from 'lucide-react';
import { Button, PageHeader } from '@/components/ui';
import { getApiBaseUrl, getWsBaseUrl, setEndpointConfig } from '@/services/api';
import { useVoiceGuard } from '@/services/store';

export function SettingsPage() {
  const {
    health,
    refreshHealth,
    thresholds,
    setThresholds,
    privacy,
    setPrivacy,
    resetDemoData,
    live,
    pushToast,
  } = useVoiceGuard();

  const [apiUrl, setApiUrl] = useState(getApiBaseUrl());
  const [wsUrl, setWsUrl] = useState(getWsBaseUrl());
  const [checking, setChecking] = useState(false);

  const handleSaveEndpoints = async () => {
    setEndpointConfig(apiUrl, wsUrl);
    setChecking(true);
    await refreshHealth();
    setChecking(false);
    pushToast({
      title: 'Endpoints updated',
      description: `Checked ${apiUrl}/health`,
      variant: 'info',
    });
  };

  return (
    <div className="max-w-4xl">
      <PageHeader
        title="Settings & Privacy Controls"
        description="Configure backend API endpoints, operational risk thresholds, and privacy-first audio handling defaults."
        actions={
          <Button variant="secondary" onClick={resetDemoData}>
            <RotateCcw className="h-4 w-4" />
            Reset Demo Data
          </Button>
        }
      />

      <div className="space-y-5">
        {/* Backend Connectivity */}
        <div className="vg-card p-6 space-y-4">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <Server className="h-5 w-5 text-neutral-300" />
              <div>
                <h2 className="text-sm font-semibold text-white">Backend Integration API</h2>
                <p className="text-xs text-neutral-400">REST &amp; WebSocket endpoints for FastAPI + AI inference layer</p>
              </div>
            </div>
            <span
              className={`rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${
                health.reachable
                  ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-300'
                  : 'border-amber-500/35 bg-amber-500/10 text-amber-300'
              }`}
            >
              {health.reachable ? 'Connected' : 'Simulation Mode'}
            </span>
          </div>

          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs text-neutral-400 mb-1.5">REST API Base URL</label>
              <input
                value={apiUrl}
                onChange={(e) => setApiUrl(e.target.value)}
                className="w-full rounded-lg border border-neutral-700/80 bg-neutral-900 px-3 py-2 text-xs font-mono text-white focus:border-neutral-300/60 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs text-neutral-400 mb-1.5">WebSocket Base URL</label>
              <input
                value={wsUrl}
                onChange={(e) => setWsUrl(e.target.value)}
                className="w-full rounded-lg border border-neutral-700/80 bg-neutral-900 px-3 py-2 text-xs font-mono text-white focus:border-neutral-300/60 focus:outline-none"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <p className="text-xs text-neutral-400">{health.message}</p>
            <Button size="sm" onClick={handleSaveEndpoints} disabled={checking}>
              <RefreshCw className={`h-3.5 w-3.5 ${checking ? 'animate-spin' : ''}`} />
              Save &amp; Test /health
            </Button>
          </div>
        </div>

        {/* Privacy Defaults */}
        <div className="vg-card p-6 space-y-4">
          <div className="flex items-center gap-2.5">
            <Shield className="h-5 w-5 text-emerald-400" />
            <div>
              <h2 className="text-sm font-semibold text-white">Privacy &amp; Audio Retention</h2>
              <p className="text-xs text-neutral-400">Defaults aligned with VoiceGuard minimal-retention guidelines</p>
            </div>
          </div>

          <div className="divide-y divide-neutral-800/70">
            {[
              {
                key: 'transient_audio_only' as const,
                title: 'Transient audio processing only',
                desc: 'Do not persist raw microphone streams or uploaded recordings after inference.',
              },
              {
                key: 'metadata_only_logs' as const,
                title: 'Metadata-only incident logging',
                desc: 'Exclude confidential audio buffers or transcripts from application logs.',
              },
              {
                key: 'require_mic_consent_banner' as const,
                title: 'Require microphone consent acknowledgement',
                desc: 'Display explicit consent checkbox before capturing live microphone audio.',
              },
              {
                key: 'auto_discard_buffer_on_stop' as const,
                title: 'Release & discard buffers immediately on stop',
                desc: 'Stop all MediaStream tracks and clear audio analysers as soon as monitoring ends.',
              },
              {
                key: 'show_simulation_notice' as const,
                title: 'Show Simulation Mode indicator pill',
                desc: 'Keep backend connectivity mode transparently visible in the top header.',
              },
            ].map((item) => {
              // the server always does these, so they cannot be switched off while connected
              const enforced =
                live && ['transient_audio_only', 'metadata_only_logs', 'auto_discard_buffer_on_stop'].includes(item.key);
              return (
                <label key={item.key} className="flex items-center justify-between gap-4 py-3 cursor-pointer">
                  <div>
                    <p className="text-sm font-medium text-neutral-100">
                      {item.title}
                      {enforced ? <span className="ml-2 text-[11px] text-emerald-300">Always on</span> : null}
                    </p>
                    <p className="text-xs text-neutral-400">{item.desc}</p>
                  </div>
                  <input
                    type="checkbox"
                    disabled={enforced}
                    checked={enforced || privacy[item.key]}
                    onChange={(e) => setPrivacy({ ...privacy, [item.key]: e.target.checked })}
                    className="h-4 w-4 accent-neutral-200 shrink-0"
                  />
                </label>
              );
            })}
          </div>
        </div>

        {/* Risk Policy Thresholds */}
        <div className="vg-card p-6 space-y-4">
          <div className="flex items-center gap-2.5">
            <Sliders className="h-5 w-5 text-amber-400" />
            <div>
              <h2 className="text-sm font-semibold text-white">Risk Scoring &amp; Streaming Thresholds</h2>
              <p className="text-xs text-neutral-400">
                {live
                  ? 'Index limits are saved on the server and applied to new analyses. The hop is fixed at 1.5 s.'
                  : 'Offline preview only.'}
              </p>
            </div>
          </div>

          <div className="grid sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs text-neutral-400 mb-1">
                LOW max index (<span className="font-mono text-emerald-300">{thresholds.low_max}</span>)
              </label>
              <input
                type="range"
                min={10}
                max={45}
                value={thresholds.low_max}
                onChange={(e) => setThresholds({ ...thresholds, low_max: Number(e.target.value) })}
                className="w-full accent-emerald-500"
              />
            </div>
            <div>
              <label className="block text-xs text-neutral-400 mb-1">
                HIGH min index (<span className="font-mono text-rose-300">{thresholds.high_min}</span>)
              </label>
              <input
                type="range"
                min={55}
                max={90}
                value={thresholds.high_min}
                onChange={(e) => setThresholds({ ...thresholds, high_min: Number(e.target.value) })}
                className="w-full accent-rose-500"
              />
            </div>
            <div>
              <label className="block text-xs text-neutral-400 mb-1">
                Hop update interval (<span className="font-mono text-neutral-200">{thresholds.hop_seconds}s</span>)
              </label>
              <input
                type="range"
                disabled={live}
                min={1}
                max={3}
                step={0.5}
                value={thresholds.hop_seconds}
                onChange={(e) => setThresholds({ ...thresholds, hop_seconds: Number(e.target.value) })}
                className="w-full accent-neutral-200"
              />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
