import React, { useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  Download,
  FileAudio,
  Loader2,
  Save,
  ShieldAlert,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  AudioQualityBadge,
  Button,
  PageHeader,
  RiskBadge,
} from '@/components/ui';
import { RiskGauge } from '@/components/RiskGauge';
import { analyzeAudioFile, request } from '@/services/api';
import { useVoiceGuard } from '@/services/store';
import type {
  AudioSegmentFinding,
  InferenceResult,
  LanguageCode,
  TransactionContext,
} from '@/types/voiceguard';
import {
  downloadFile,
  formatBytes,
  formatDuration,
  getActionLabel,
  riskColorHex,
} from '@/utils/format';
import { cn } from '@/utils/cn';

const ALLOWED_TYPES = ['audio/wav', 'audio/x-wav', 'audio/mpeg', 'audio/mp3', 'audio/mp4', 'audio/ogg', 'audio/webm', 'audio/x-m4a'];
const MAX_SIZE_BYTES = 25 * 1024 * 1024; // 25 MB

export function AudioAnalysisPage() {
  const { health, thresholds, addSession, addIncident, pushToast, live, refreshData } = useVoiceGuard();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [file, setFile] = useState<File | null>(null);
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [durationSec, setDurationSec] = useState<number>(0);
  const [dragActive, setDragActive] = useState(false);
  const [validationError, setValidationError] = useState<string | null>(null);

  const [language, setLanguage] = useState<LanguageCode>('en');
  const [includeContext, setIncludeContext] = useState(false);
  const [context, setContext] = useState<TransactionContext>({
    claimed_caller: 'Rajesh Kulkarni',
    claimed_role: 'Company CFO',
    transaction_amount: 1500000,
    transaction_purpose: 'Urgent vendor payment',
    caller_known: true,
    urgency_claimed: true,
    confidentiality_requested: false,
    independent_verification_completed: false,
  });

  const [analyzing, setAnalyzing] = useState(false);
  const [result, setResult] = useState<InferenceResult | null>(null);
  const [segments, setSegments] = useState<AudioSegmentFinding[]>([]);
  const [savedToHistory, setSavedToHistory] = useState(false);

  useEffect(() => {
    return () => {
      if (audioUrl) URL.revokeObjectURL(audioUrl);
    };
  }, [audioUrl]);

  const validateAndLoadFile = (candidate: File) => {
    setValidationError(null);
    setResult(null);
    setSegments([]);
    setSavedToHistory(false);

    const extOk = /\.(wav|mp3|m4a|ogg|webm)$/i.test(candidate.name);
    if (!ALLOWED_TYPES.includes(candidate.type) && !extOk) {
      setValidationError('Unsupported file format. Upload WAV, MP3, M4A, OGG, or WebM audio.');
      return;
    }
    if (candidate.size === 0) {
      setValidationError('Audio file is empty.');
      return;
    }
    if (candidate.size > MAX_SIZE_BYTES) {
      setValidationError(`File exceeds 25 MB upload limit (${formatBytes(candidate.size)}).`);
      return;
    }

    if (audioUrl) URL.revokeObjectURL(audioUrl);
    const url = URL.createObjectURL(candidate);
    setFile(candidate);
    setAudioUrl(url);
    setDurationSec(0);

    const probe = new Audio(url);
    probe.addEventListener('loadedmetadata', () => {
      if (Number.isFinite(probe.duration)) {
        setDurationSec(probe.duration);
      }
    });
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragActive(false);
    const dropped = e.dataTransfer.files?.[0];
    if (dropped) validateAndLoadFile(dropped);
  };

  const handleClear = () => {
    if (audioUrl) URL.revokeObjectURL(audioUrl);
    setFile(null);
    setAudioUrl(null);
    setDurationSec(0);
    setResult(null);
    setSegments([]);
    setValidationError(null);
    setSavedToHistory(false);
  };

  const handleAnalyze = async () => {
    if (!file) return;
    setAnalyzing(true);
    setValidationError(null);
    setSavedToHistory(false);
    try {
      const output = await analyzeAudioFile(
        file,
        durationSec || 12,
        language,
        includeContext ? context : null,
        thresholds,
        health.reachable
      );
      setResult(output.result);
      setSegments(output.segments);
      pushToast({
        title: output.is_simulated ? 'Analysis complete (Simulation)' : 'AI Analysis complete',
        description: `Session ${output.result.session_id} · ${output.result.risk_level} (${output.result.analysis_latency_ms} ms)`,
        variant: output.result.risk_level === 'HIGH' ? 'warning' : 'success',
      });
    } catch (err) {
      setValidationError(err instanceof Error ? err.message : 'Analysis failed. Verify backend status.');
    } finally {
      setAnalyzing(false);
    }
  };

  const handleSave = async () => {
    if (!result || !file || savedToHistory) return;
    if (live) {
      try {
        const saved = await request<{ incident: { id: string } | null; transaction: { id: string } | null }>(
          `/api/sessions/${result.session_id}/save`,
          { method: 'POST', json: { source_label: file.name } }
        );
        setSavedToHistory(true);
        pushToast({
          title: 'Saved to history',
          description: saved.incident
            ? `${saved.incident.id} opened${saved.transaction ? ' and the payment is on hold' : ''}.`
            : `${result.session_id} added to the Dashboard.`,
          variant: saved.incident ? 'warning' : 'success',
        });
        await refreshData();
      } catch (error) {
        pushToast({ title: 'Could not save', description: (error as Error).message, variant: 'error' });
      }
      return;
    }
    const now = new Date().toISOString();
    addSession({
      id: result.session_id,
      title: `Audio upload — ${file.name}`,
      mode: 'audio_analysis',
      status: 'COMPLETED',
      started_at: now,
      ended_at: now,
      duration_sec: Math.round(durationSec),
      source_label: file.name,
      language,
      model_version: result.model_version,
      audio_quality: result.audio_quality,
      latest_synthetic_score: result.synthetic_score,
      latest_speaker_similarity: result.speaker_similarity,
      risk_index: result.risk_index,
      risk_level: result.risk_level,
      recommended_action: result.recommended_action,
      evidence: result.evidence,
      analysis_latency_ms: result.analysis_latency_ms,
      context: includeContext ? { ...context } : null,
      timeline: [result],
      segments,
      events: [
        {
          id: `EV-${Date.now()}`,
          timestamp: now,
          severity: result.risk_level === 'HIGH' ? 'critical' : 'info',
          category: 'AUDIO',
          message: `Uploaded file ${file.name} analyzed and discarded from transient buffer.`,
        },
      ],
      audio_retained: false,
      is_simulated: Boolean(result.is_simulated),
    });

    if (result.risk_level === 'HIGH' || result.risk_level === 'VERIFY') {
      addIncident({
        id: `INC-${new Date().getFullYear()}-${String(Math.floor(100 + Math.random() * 899))}`,
        session_id: result.session_id,
        transaction_id: null,
        title: `Flagged audio upload: ${file.name}`,
        claimed_caller: includeContext ? `${context.claimed_caller} (${context.claimed_role})` : 'Not specified',
        mode: 'audio_analysis',
        created_at: now,
        updated_at: now,
        status: result.risk_level === 'HIGH' ? 'PENDING_VERIFICATION' : 'OPEN',
        risk_level: result.risk_level,
        risk_index: result.risk_index,
        synthetic_score: result.synthetic_score,
        speaker_similarity: result.speaker_similarity,
        audio_quality: result.audio_quality,
        model_version: result.model_version,
        recommended_action: result.recommended_action,
        evidence: result.evidence,
        transaction_amount: includeContext ? context.transaction_amount : null,
        transaction_decision: null,
        resolution_notes: '',
        assigned_to: 'Unassigned',
        risk_history: [
          {
            timestamp: now,
            risk_index: result.risk_index,
            risk_level: result.risk_level,
            reason: result.evidence[0] || 'Uploaded audio evaluation',
          },
        ],
        audio_retained: false,
        is_simulated: Boolean(result.is_simulated),
      });
    }

    setSavedToHistory(true);
    pushToast({
      title: 'Saved to history',
      description: `${result.session_id} added to Dashboard${result.risk_level === 'HIGH' || result.risk_level === 'VERIFY' ? ' and Incidents' : ''}.`,
      variant: 'success',
    });
  };

  const handleDownloadReport = () => {
    if (!result || !file) return;
    const report = {
      report_type: 'VoiceGuard Audio Analysis Report',
      generated_at: new Date().toISOString(),
      privacy_notice: 'Source audio file was processed transiently and is not retained in VoiceGuard storage.',
      file_metadata: {
        name: file.name,
        size_bytes: file.size,
        mime_type: file.type || 'unknown',
        duration_sec: Number(durationSec.toFixed(2)),
        language,
      },
      context: includeContext ? context : null,
      analysis: result,
      segments,
    };
    downloadFile(`voiceguard-${result.session_id}.json`, JSON.stringify(report, null, 2));
    pushToast({ title: 'Report downloaded', description: `voiceguard-${result.session_id}.json`, variant: 'info' });
  };

  return (
    <div>
      <PageHeader
        title="Audio Analysis"
        description="Upload recordings for repeatable, time-localized synthetic speech assessment — also serves as the primary live-demo fallback."
        actions={
          result ? (
            <>
              <Button variant="secondary" onClick={handleDownloadReport}>
                <Download className="h-4 w-4" />
                Download Report
              </Button>
              <Button onClick={handleSave} disabled={savedToHistory}>
                {savedToHistory ? <CheckCircle2 className="h-4 w-4" /> : <Save className="h-4 w-4" />}
                {savedToHistory ? 'Saved to History' : 'Save Result'}
              </Button>
            </>
          ) : null
        }
      />

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        {/* Upload & Input column */}
        <div className="xl:col-span-5 space-y-5">
          <div className="vg-card p-5">
            <h2 className="text-sm font-semibold text-white mb-3">1. Upload Audio Recording</h2>

            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragActive(true);
              }}
              onDragLeave={() => setDragActive(false)}
              onDrop={handleDrop}
              onClick={() => fileInputRef.current?.click()}
              className={cn(
                'rounded-xl border-2 border-dashed p-7 text-center transition-all cursor-pointer',
                dragActive
                  ? 'border-neutral-300 bg-neutral-200/10'
                  : 'border-neutral-700/80 bg-neutral-900/40 hover:border-neutral-200/50 hover:bg-neutral-900/70'
              )}
            >
              <input
                ref={fileInputRef}
                type="file"
                accept="audio/*,.wav,.mp3,.m4a,.ogg,.webm"
                className="hidden"
                onChange={(e) => {
                  const selected = e.target.files?.[0];
                  if (selected) validateAndLoadFile(selected);
                }}
              />
              <div className="mx-auto h-11 w-11 rounded-xl bg-neutral-200/10 border border-neutral-200/25 flex items-center justify-center mb-3">
                <Upload className="h-5 w-5 text-neutral-300" />
              </div>
              <p className="text-sm font-medium text-white">Drop audio file here or browse</p>
              <p className="mt-1 text-xs text-neutral-400">WAV, MP3, M4A, OGG, or WebM · Max 25 MB</p>
            </div>

            {validationError ? (
              <div className="mt-3 rounded-lg border border-rose-500/35 bg-rose-500/10 px-3 py-2 text-xs text-rose-200 flex items-center gap-2">
                <ShieldAlert className="h-4 w-4 shrink-0" />
                <span>{validationError}</span>
              </div>
            ) : null}

            {file && audioUrl ? (
              <div className="mt-4 rounded-xl border border-neutral-800 bg-neutral-900/80 p-4 space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="h-9 w-9 rounded-lg bg-neutral-200/15 flex items-center justify-center shrink-0">
                      <FileAudio className="h-4 w-4 text-neutral-200" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-white truncate">{file.name}</p>
                      <p className="text-xs font-mono text-neutral-400">
                        {formatBytes(file.size)} · {durationSec > 0 ? formatDuration(durationSec) : 'Reading duration…'}
                      </p>
                    </div>
                  </div>
                  <button
                    onClick={handleClear}
                    className="p-1.5 rounded-lg text-neutral-400 hover:text-rose-300 hover:bg-neutral-800 cursor-pointer"
                    aria-label="Remove file"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>

                <audio controls src={audioUrl} className="w-full h-9" />
              </div>
            ) : null}
          </div>

          {/* Options & Context */}
          <div className="vg-card p-5 space-y-4">
            <h2 className="text-sm font-semibold text-white">2. Check Audio</h2>

            <div>
              <label className="block text-xs text-neutral-400 mb-1.5">Language (Optional)</label>
              <select
                value={language}
                onChange={(e) => setLanguage(e.target.value as LanguageCode)}
                className="w-full rounded-lg border border-neutral-700/80 bg-neutral-900 px-3 py-2 text-xs text-white focus:border-neutral-300/60 focus:outline-none"
              >
                <option value="en">English (en)</option>
                <option value="hi">Hindi (hi) — pilot</option>
                <option value="mr">Marathi (mr) — pilot</option>
                <option value="unknown">Unknown / Mixed</option>
              </select>
            </div>

            <label className="flex items-center justify-between text-xs text-neutral-300 cursor-pointer pt-1">
              <span>Add payment details (optional)</span>
              <input
                type="checkbox"
                checked={includeContext}
                onChange={(e) => setIncludeContext(e.target.checked)}
                className="accent-neutral-200"
              />
            </label>

            {includeContext ? (
              <div className="grid grid-cols-2 gap-3 pt-1">
                <div>
                  <label className="block text-[11px] text-neutral-400 mb-1">Claimed Role</label>
                  <input
                    value={context.claimed_role}
                    onChange={(e) => setContext({ ...context, claimed_role: e.target.value })}
                    className="w-full rounded-lg border border-neutral-700/80 bg-neutral-900 px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-neutral-300/60"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-neutral-400 mb-1">Amount (INR)</label>
                  <input
                    type="number"
                    min={0}
                    step={50000}
                    value={context.transaction_amount}
                    onChange={(e) =>
                      setContext({ ...context, transaction_amount: Math.max(0, Number(e.target.value) || 0) })
                    }
                    className="w-full rounded-lg border border-neutral-700/80 bg-neutral-900 px-2.5 py-1.5 text-xs font-mono text-white focus:outline-none focus:border-neutral-300/60"
                  />
                </div>
              </div>
            ) : null}

            <Button size="lg" className="w-full" disabled={!file || analyzing} onClick={handleAnalyze}>
              {analyzing ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Analyzing audio windows…
                </>
              ) : (
                <>
                  <FileAudio className="h-4 w-4" />
                  Run VoiceGuard Analysis
                </>
              )}
            </Button>
          </div>
        </div>

        {/* Results column */}
        <div className="xl:col-span-7 space-y-5">
          {!result ? (
            <div className="vg-card p-12 text-center flex flex-col items-center justify-center min-h-[420px]">
              <div className="h-14 w-14 rounded-2xl bg-neutral-800/80 border border-neutral-700 flex items-center justify-center mb-4">
                <FileAudio className="h-7 w-7 text-neutral-500" />
              </div>
              <h3 className="text-base font-semibold text-neutral-200">No analysis run yet</h3>
              <p className="mt-1.5 text-sm text-neutral-400 max-w-md">
                Upload a WAV, MP3, M4A, or OGG sample and click <strong className="text-neutral-200">Run VoiceGuard Analysis</strong> to inspect synthetic-speech evidence, audio quality, processing latency, and segment findings.
              </p>
            </div>
          ) : (
            <>
              <div className="vg-card p-6">
                <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <h2 className="text-base font-semibold text-white">Analysis Result · {result.session_id}</h2>
                      <RiskBadge level={result.risk_level} size="xs" />
                      {result.is_simulated ? (
                        <span className="rounded-full border border-amber-500/35 bg-amber-500/10 px-2 py-0.5 text-[10px] font-medium text-amber-300">
                          Simulated Result
                        </span>
                      ) : null}
                    </div>
                    <p className="text-xs font-mono text-neutral-400 mt-1">
                      Model: {result.model_version} · Latency: {result.analysis_latency_ms} ms
                    </p>
                  </div>
                  <AudioQualityBadge quality={result.audio_quality} />
                </div>

                <div className="grid sm:grid-cols-12 gap-6 items-center">
                  <div className="sm:col-span-5 flex justify-center">
                    <RiskGauge value={result.risk_index} level={result.risk_level} />
                  </div>
                  <div className="sm:col-span-7 space-y-3">
                    <div className="grid grid-cols-2 gap-3">
                      <div className="rounded-lg border border-neutral-800 bg-neutral-900/70 p-3">
                        <p className="text-[10px] uppercase tracking-wider text-neutral-400">Synthetic Score</p>
                        <p className="mt-1 text-xl font-mono font-bold text-white tabular-nums">
                          {result.synthetic_score !== null ? result.synthetic_score.toFixed(2) : 'N/A'}
                        </p>
                      </div>
                      <div className="rounded-lg border border-neutral-800 bg-neutral-900/70 p-3">
                        <p className="text-[10px] uppercase tracking-wider text-neutral-400">Speaker Match</p>
                        <p className="mt-1 text-xl font-mono font-bold text-neutral-300 tabular-nums">
                          {result.speaker_similarity !== null ? result.speaker_similarity.toFixed(2) : 'N/A'}
                        </p>
                      </div>
                    </div>

                    <div className="rounded-lg border border-neutral-200/25 bg-neutral-200/8 p-3">
                      <p className="text-[10px] font-mono uppercase tracking-wider text-neutral-200">
                        Recommended Security Action
                      </p>
                      <p className="mt-1 text-sm font-medium text-white">
                        {getActionLabel(result.recommended_action)}
                      </p>
                    </div>
                  </div>
                </div>

                <div className="mt-5 pt-4 border-t border-neutral-800/70">
                  <p className="text-[11px] font-medium uppercase tracking-wider text-neutral-400 mb-2">
                    Evidence Summary
                  </p>
                  <ul className="space-y-1.5">
                    {result.evidence.map((ev, idx) => (
                      <li key={idx} className="text-xs text-neutral-300 flex items-start gap-2">
                        <span className="mt-1.5 h-1.5 w-1.5 rounded-full bg-neutral-300 shrink-0" />
                        <span>{ev}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>

              {/* Time-localized segment findings */}
              <div className="vg-card p-5">
                <h3 className="text-sm font-semibold text-white mb-1">Time-Localized Segment Findings</h3>
                <p className="text-xs text-neutral-400 mb-4">
                  Windowed synthetic score breakdown across the uploaded recording
                </p>

                {segments.length === 0 ? (
                  <div className="rounded-lg border border-dashed border-neutral-800 p-5 text-center text-xs text-neutral-400">
                    Insufficient usable speech to generate time-localized segment scores.
                  </div>
                ) : (
                  <div className="space-y-3">
                    <div className="flex gap-1.5 h-9 rounded-lg overflow-hidden bg-neutral-950 p-1 border border-neutral-800">
                      {segments.map((seg, i) => (
                        <div
                          key={i}
                          className="flex-1 rounded transition-opacity hover:opacity-85 relative group"
                          style={{
                            backgroundColor: riskColorHex(seg.risk_level),
                            opacity: 0.45 + seg.synthetic_score * 0.55,
                          }}
                          title={`${seg.start_sec}s–${seg.end_sec}s · Score ${seg.synthetic_score.toFixed(2)}`}
                        />
                      ))}
                    </div>

                    <div className="grid sm:grid-cols-2 gap-2.5">
                      {segments.map((seg, i) => (
                        <div
                          key={i}
                          className="rounded-lg border border-neutral-800/90 bg-neutral-900/60 px-3 py-2.5 flex items-center justify-between gap-3"
                        >
                          <div className="min-w-0">
                            <p className="text-xs font-mono text-white">
                              {seg.start_sec}s – {seg.end_sec}s
                            </p>
                            <p className="text-[11px] text-neutral-400 truncate">{seg.note}</p>
                          </div>
                          <span
                            className="font-mono text-xs font-semibold px-2 py-0.5 rounded shrink-0"
                            style={{
                              color: riskColorHex(seg.risk_level),
                              backgroundColor: `${riskColorHex(seg.risk_level)}20`,
                            }}
                          >
                            {seg.synthetic_score.toFixed(2)}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
