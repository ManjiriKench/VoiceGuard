import React, { useState } from 'react';
import { Fingerprint, Plus, ShieldCheck, Trash2, UserCheck, X } from 'lucide-react';
import { Button, PageHeader } from '@/components/ui';
import { useVoiceGuard } from '@/services/store';
import type { LanguageCode } from '@/types/voiceguard';
import { formatDateTime } from '@/utils/format';

const COMBINATION_MATRIX = [
  { synth: 'Low', match: 'Strong', meaning: 'No strong warning observed, but not proof of identity', tone: 'text-emerald-300' },
  { synth: 'High', match: 'Strong', meaning: 'Possible synthetic imitation (voice clone) of enrolled speaker', tone: 'text-rose-300' },
  { synth: 'Low', match: 'Weak', meaning: 'Potential wrong speaker or poor-quality comparison', tone: 'text-amber-300' },
  { synth: 'High', match: 'Weak', meaning: 'Strong concern requiring independent verification', tone: 'text-rose-300' },
  { synth: 'Unavailable', match: 'Unavailable', meaning: 'Insufficient evidence — recheck audio or verify manually', tone: 'text-neutral-300' },
];

export function SpeakerProfilesPage() {
  const { speakers, addSpeaker, deleteSpeaker, enrolSpeaker, live, pushToast } = useVoiceGuard();
  const [sample, setSample] = useState<File | null>(null);
  const [recording, setRecording] = useState(false);

  const recordSample = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      const chunks: Blob[] = [];
      recorder.ondataavailable = (event) => chunks.push(event.data);
      recorder.onstop = () => {
        stream.getTracks().forEach((track) => track.stop());
        setSample(new File(chunks, 'recording.webm', { type: recorder.mimeType }));
        setRecording(false);
      };
      recorder.start();
      setRecording(true);
      window.setTimeout(() => recorder.stop(), 10000);
    } catch {
      pushToast({ title: 'Microphone unavailable', description: 'Upload a recording instead.', variant: 'error' });
    }
  };
  const [showEnroll, setShowEnroll] = useState(false);
  const [name, setName] = useState('');
  const [role, setRole] = useState('');
  const [department, setDepartment] = useState('Executive Finance');
  const [language, setLanguage] = useState<LanguageCode>('en');
  const [consent, setConsent] = useState(false);

  const handleEnroll = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !consent) return;
    if (live) {
      if (!sample) {
        pushToast({ title: 'Recording needed', description: 'Record 10 s or choose a file.', variant: 'warning' });
        return;
      }
      const form = new FormData();
      form.append('name', name.trim());
      form.append('role', role.trim() || 'Authorized Executive');
      form.append('department', department);
      form.append('language', language);
      form.append('consent', 'true');
      form.append('file', sample);
      if (!(await enrolSpeaker(form))) return;
      setSample(null);
    } else addSpeaker({
      id: `SPK-${Date.now().toString().slice(-4)}`,
      name: name.trim(),
      role: role.trim() || 'Authorized Executive',
      department,
      enrolled_at: new Date().toISOString(),
      sample_duration_sec: 15,
      consent_confirmed: true,
      embedding_status: 'PENDING_MODEL',
      last_verified_at: null,
      language,
    });
    setName('');
    setRole('');
    setConsent(false);
    setShowEnroll(false);
  };

  return (
    <div>
      <PageHeader
        title="Speaker Profiles"
        description="Consent-based reference voice registry for optional cross-session speaker comparison. A weak signal: never proof of identity."
        actions={
          <Button onClick={() => setShowEnroll(true)}>
            <Plus className="h-4 w-4" />
            Enroll Reference Speaker
          </Button>
        }
      />

      {showEnroll ? (
        <form onSubmit={handleEnroll} className="vg-card p-5 mb-6 border-neutral-200/30 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-white">Enroll Consented Speaker Reference</h2>
            <button type="button" onClick={() => setShowEnroll(false)} className="text-neutral-400 hover:text-white cursor-pointer">
              <X className="h-4 w-4" />
            </button>
          </div>
          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <input
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Full name"
              className="rounded-lg border border-neutral-700/80 bg-neutral-900 px-3 py-2 text-xs text-white focus:border-neutral-300/60 focus:outline-none"
            />
            <input
              required
              value={role}
              onChange={(e) => setRole(e.target.value)}
              placeholder="Role (e.g., CFO)"
              className="rounded-lg border border-neutral-700/80 bg-neutral-900 px-3 py-2 text-xs text-white focus:border-neutral-300/60 focus:outline-none"
            />
            <input
              value={department}
              onChange={(e) => setDepartment(e.target.value)}
              placeholder="Department"
              className="rounded-lg border border-neutral-700/80 bg-neutral-900 px-3 py-2 text-xs text-white focus:border-neutral-300/60 focus:outline-none"
            />
            <select
              value={language}
              onChange={(e) => setLanguage(e.target.value as LanguageCode)}
              className="rounded-lg border border-neutral-700/80 bg-neutral-900 px-3 py-2 text-xs text-white focus:border-neutral-300/60 focus:outline-none"
            >
              <option value="en">English (en)</option>
              <option value="hi">Hindi (hi)</option>
              <option value="mr">Marathi (mr)</option>
            </select>
          </div>
          {live ? (
            <div className="flex flex-wrap items-center gap-3 text-xs text-neutral-300">
              <Button type="button" variant="secondary" size="sm" disabled={recording} onClick={recordSample}>
                {recording ? 'Recording 10 s…' : 'Record 10 s'}
              </Button>
              <span className="text-neutral-500">or</span>
              <input
                type="file"
                accept="audio/*"
                onChange={(e) => setSample(e.target.files?.[0] ?? null)}
                className="text-xs file:mr-3 file:rounded-lg file:border-0 file:bg-neutral-800 file:px-3 file:py-1.5 file:text-xs file:text-white"
              />
              {sample ? <span className="text-emerald-300">Ready: {sample.name}</span> : null}
            </div>
          ) : null}
          <label className="flex items-start gap-2.5 text-xs text-neutral-300 cursor-pointer">
            <input
              type="checkbox"
              required
              checked={consent}
              onChange={(e) => setConsent(e.target.checked)}
              className="mt-0.5 accent-neutral-200"
            />
            <span>
              I confirm documented consent was obtained from this speaker. Voice embeddings are treated as sensitive
              biometric metadata and can be deleted at any time.
            </span>
          </label>
          <div className="flex justify-end gap-2">
            <Button variant="ghost" type="button" size="sm" onClick={() => setShowEnroll(false)}>
              Cancel
            </Button>
            <Button type="submit" size="sm" disabled={!consent}>
              <UserCheck className="h-3.5 w-3.5" />
              Save Voice Reference
            </Button>
          </div>
        </form>
      ) : null}

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 mb-6">
        {speakers.map((spk) => (
          <div key={spk.id} className="vg-card p-5 flex flex-col justify-between gap-4">
            <div>
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="h-10 w-10 rounded-xl bg-neutral-200/15 border border-neutral-200/30 flex items-center justify-center">
                    <Fingerprint className="h-5 w-5 text-neutral-200" />
                  </div>
                  <div>
                    <h3 className="text-sm font-semibold text-white">{spk.name}</h3>
                    <p className="text-xs text-neutral-400">{spk.role}</p>
                  </div>
                </div>
                <button
                  onClick={() => deleteSpeaker(spk.id)}
                  className="p-1.5 rounded-lg text-neutral-500 hover:text-rose-300 hover:bg-rose-500/10 cursor-pointer transition-colors"
                  title="Delete retained voice reference"
                  aria-label="Delete speaker profile"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>

              <div className="mt-4 space-y-1.5 text-xs text-neutral-400">
                <p>ID: <span className="font-mono text-neutral-200">{spk.id}</span></p>
                <p>Department: <span className="text-neutral-200">{spk.department}</span></p>
                <p>Language: <span className="font-mono uppercase text-neutral-200">{spk.language}</span> · Ref {spk.sample_duration_sec}s</p>
                <p>Enrolled: <span className="text-neutral-200">{formatDateTime(spk.enrolled_at)}</span></p>
              </div>
            </div>

            <div className="pt-3 border-t border-neutral-800/70 flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 text-[11px] text-emerald-300">
                <ShieldCheck className="h-3.5 w-3.5" />
                Consent recorded
              </span>
              <span className="rounded border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 text-[10px] font-mono text-amber-300">
                {spk.embedding_status === 'PENDING_MODEL' ? 'Pending AI model' : spk.embedding_status}
              </span>
            </div>
          </div>
        ))}
      </div>

      {/* Interpretation Matrix */}
      <div className="vg-card overflow-hidden">
        <div className="px-5 py-4 border-b border-neutral-800/70">
          <h2 className="text-sm font-semibold text-white">Authenticity × Identity Interpretation Matrix</h2>
          <p className="text-xs text-neutral-400">
            Detecting AI speech and verifying speaker identity are distinct tasks and must never be conflated.
          </p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-neutral-900/60 text-[11px] uppercase tracking-wider text-neutral-400 border-b border-neutral-800/70">
              <tr>
                <th className="px-5 py-3 font-medium">Synthetic Speech Evidence</th>
                <th className="px-5 py-3 font-medium">Speaker Match</th>
                <th className="px-5 py-3 font-medium">Operational Interpretation</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-800/60">
              {COMBINATION_MATRIX.map((row, idx) => (
                <tr key={idx}>
                  <td className="px-5 py-3 font-mono text-neutral-200">{row.synth}</td>
                  <td className="px-5 py-3 font-mono text-neutral-200">{row.match}</td>
                  <td className={`px-5 py-3 font-medium ${row.tone}`}>{row.meaning}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
