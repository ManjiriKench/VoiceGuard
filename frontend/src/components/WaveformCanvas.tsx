import { useEffect, useRef } from 'react';
import type { RiskLevel } from '@/types/voiceguard';
import { riskColorHex } from '@/utils/format';

export function WaveformCanvas({
  isActive,
  analyser,
  riskLevel = 'LOW',
  mode = 'simulated',
  height = 148,
}: {
  isActive: boolean;
  analyser?: AnalyserNode | null;
  riskLevel?: RiskLevel;
  mode?: 'live' | 'simulated';
  height?: number;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    let phase = 0;
    const dataArray = analyser ? new Uint8Array(analyser.frequencyBinCount) : null;

    const render = () => {
      const dpr = window.devicePixelRatio || 1;
      const rect = canvas.getBoundingClientRect();
      if (canvas.width !== Math.floor(rect.width * dpr) || canvas.height !== Math.floor(rect.height * dpr)) {
        canvas.width = Math.floor(rect.width * dpr);
        canvas.height = Math.floor(rect.height * dpr);
      }

      const w = rect.width;
      const h = rect.height;
      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.clearRect(0, 0, w, h);

      // Subtle grid centerlines
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, h / 2);
      ctx.lineTo(w, h / 2);
      ctx.stroke();

      const accent = isActive
        ? riskLevel === 'HIGH'
          ? riskColorHex('HIGH')
          : riskLevel === 'VERIFY'
            ? riskColorHex('VERIFY')
            : '#E4E4E7'
        : '#3F3F46';

      const barCount = Math.max(36, Math.floor(w / 9));
      const barWidth = Math.max(2, (w / barCount) * 0.56);
      const gap = w / barCount;

      if (isActive && analyser && dataArray && mode === 'live') {
        analyser.getByteTimeDomainData(dataArray);
        for (let i = 0; i < barCount; i++) {
          const sampleIdx = Math.floor((i / barCount) * dataArray.length);
          const v = Math.abs((dataArray[sampleIdx] - 128) / 128);
          const amp = Math.min(1, v * 3.1);
          const barH = Math.max(4, amp * (h * 0.84));
          const x = i * gap + (gap - barWidth) / 2;
          const y = (h - barH) / 2;

          ctx.fillStyle = accent;
          ctx.globalAlpha = 0.35 + amp * 0.65;
          ctx.beginPath();
          ctx.roundRect(x, y, barWidth, barH, 999);
          ctx.fill();
        }
      } else {
        phase += isActive ? 0.09 : 0.018;
        for (let i = 0; i < barCount; i++) {
          const norm = i / barCount;
          const envelope = Math.sin(norm * Math.PI);
          let amp = 0.05;
          if (isActive) {
            const waveA = Math.sin(i * 0.34 + phase * 1.4);
            const waveB = Math.cos(i * 0.17 - phase * 0.9);
            const spike = Math.sin(i * 0.61 + phase * 2.2) * (riskLevel === 'HIGH' ? 0.34 : 0.18);
            amp = Math.max(0.08, Math.min(0.95, Math.abs(waveA * 0.42 + waveB * 0.32 + spike) * (0.45 + envelope * 0.68)));
          } else {
            amp = 0.04 + Math.abs(Math.sin(i * 0.25 + phase)) * 0.045 * envelope;
          }
          const barH = Math.max(3, amp * (h * 0.8));
          const x = i * gap + (gap - barWidth) / 2;
          const y = (h - barH) / 2;

          ctx.fillStyle = accent;
          ctx.globalAlpha = isActive ? 0.3 + amp * 0.68 : 0.26;
          ctx.beginPath();
          ctx.roundRect(x, y, barWidth, barH, 999);
          ctx.fill();
        }
      }

      ctx.restore();
      rafId = window.requestAnimationFrame(render);
    };

    rafId = window.requestAnimationFrame(render);
    return () => window.cancelAnimationFrame(rafId);
  }, [isActive, analyser, riskLevel, mode]);

  return (
    <div
      className="relative w-full overflow-hidden rounded-xl border border-[#232327] bg-[#09090B]"
      style={{ height }}
    >
      <canvas ref={canvasRef} className="block w-full h-full" />
      {!isActive ? (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
          <span className="rounded-full border border-neutral-700/80 bg-neutral-900/90 px-3 py-1 text-xs text-neutral-400">
            Audio stream idle — start monitoring to capture waveform
          </span>
        </div>
      ) : null}
    </div>
  );
}
