import { useEffect, useRef, useState } from 'react';

/**
 * Cursor-reactive Voiceprint Direction-of-Arrival Reticle.
 * Sits in the hero focal area: radial micro-bars flare dynamically toward the mouse angle,
 * inner compass arcs track azimuth in real time, and clicking triggers a simulated verification pulse.
 */
export function AcousticReticle({ mono = false }: { mono?: boolean } = {}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const [telemetry, setTelemetry] = useState({ azimuth: 42, lock: 'SCANNING' });
  const angleRef = useRef(0.73);
  const energyRef = useRef(0.35);
  const pulseRef = useRef(0);

  useEffect(() => {
    const handlePointerMove = (e: PointerEvent) => {
      const el = wrapRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      const dx = e.clientX - cx;
      const dy = e.clientY - cy;
      const dist = Math.hypot(dx, dy);
      const angle = Math.atan2(dy, dx);
      angleRef.current = angle;

      const proximity = Math.max(0, 1 - dist / 460);
      energyRef.current = 0.25 + proximity * 0.75;

      const deg = ((Math.round((angle * 180) / Math.PI) + 360) % 360);
      setTelemetry({
        azimuth: deg,
        lock: dist < 190 ? 'SIGNAL LOCKED' : 'TRACKING',
      });
    };

    window.addEventListener('pointermove', handlePointerMove, { passive: true });
    return () => window.removeEventListener('pointermove', handlePointerMove);
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    let tick = 0;
    let smoothAngle = angleRef.current;

    const render = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const size = 232;
      if (canvas.width !== size * dpr || canvas.height !== size * dpr) {
        canvas.width = size * dpr;
        canvas.height = size * dpr;
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, size, size);

      const cx = size / 2;
      const cy = size / 2;
      tick += 0.016;

      // Shortest-path angle interpolation
      let diff = angleRef.current - smoothAngle;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      smoothAngle += diff * 0.1;

      if (pulseRef.current > 0.01) {
        pulseRef.current *= 0.94;
      } else {
        pulseRef.current = 0;
      }

      // Outer hairline ring
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.09)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(cx, cy, 102, 0, Math.PI * 2);
      ctx.stroke();

      // Slowly rotating segmented dashed arc
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(tick * 0.25);
      ctx.strokeStyle = mono ? 'rgba(255, 255, 255, 0.24)' : 'rgba(159, 18, 57, 0.25)';
      ctx.lineWidth = 1.5;
      ctx.setLineDash([12, 16]);
      ctx.beginPath();
      ctx.arc(0, 0, 92, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();

      // Cursor-tracked lock arc
      ctx.strokeStyle = mono ? 'rgba(255, 255, 255, 0.9)' : 'rgba(159, 18, 57, 0.85)';
      ctx.lineWidth = 2.5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(cx, cy, 92, smoothAngle - 0.42, smoothAngle + 0.42);
      ctx.stroke();

      // 60 radial acoustic micro-bars that flare near the cursor angle
      const barCount = 60;
      for (let i = 0; i < barCount; i++) {
        const a = (i / barCount) * Math.PI * 2;
        let dAng = Math.abs(a - smoothAngle);
        if (dAng > Math.PI) dAng = Math.PI * 2 - dAng;

        const focus = Math.exp(-(dAng * dAng) / 0.28);
        const ripple = Math.sin(i * 0.55 + tick * 2.4) * 0.5 + 0.5;
        const len = 5 + focus * (16 + energyRef.current * 14) + ripple * 4 + pulseRef.current * 10;

        const inner = 54;
        const x1 = cx + Math.cos(a) * inner;
        const y1 = cy + Math.sin(a) * inner;
        const x2 = cx + Math.cos(a) * (inner + len);
        const y2 = cy + Math.sin(a) * (inner + len);

        const isHot = focus > 0.52;
        ctx.strokeStyle = mono
          ? `rgba(255, 255, 255, ${(isHot ? 0.55 + focus * 0.42 : 0.16 + focus * 0.48 + ripple * 0.08).toFixed(2)})`
          : isHot
            ? `rgba(244, 63, 94, ${(0.45 + focus * 0.5).toFixed(2)})`
            : `rgba(159, 18, 57, ${(0.18 + focus * 0.55 + ripple * 0.1).toFixed(2)})`;
        ctx.lineWidth = isHot ? 2.2 : 1.4;
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.stroke();
      }

      // Click pulse expanding ring
      if (pulseRef.current > 0.02) {
        ctx.strokeStyle = mono
          ? `rgba(255, 255, 255, ${pulseRef.current.toFixed(2)})`
          : `rgba(159, 18, 57, ${pulseRef.current.toFixed(2)})`;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(cx, cy, 52 + (1 - pulseRef.current) * 58, 0, Math.PI * 2);
        ctx.stroke();
      }

      // Inner dark ring
      ctx.fillStyle = mono ? '#09090B' : '#09090B';
      ctx.strokeStyle = mono ? 'rgba(255, 255, 255, 0.25)' : 'rgba(159, 18, 57, 0.28)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(cx, cy, 46, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Pointer indicator dot on outer ring
      const dx = cx + Math.cos(smoothAngle) * 102;
      const dy = cy + Math.sin(smoothAngle) * 102;
      ctx.fillStyle = mono ? '#FAFAFA' : '#BE123C';
      ctx.beginPath();
      ctx.arc(dx, dy, 3.2, 0, Math.PI * 2);
      ctx.fill();

      rafId = window.requestAnimationFrame(render);
    };

    rafId = window.requestAnimationFrame(render);
    return () => window.cancelAnimationFrame(rafId);
  }, [mono]);

  return (
    <div
      ref={wrapRef}
      onClick={() => {
        pulseRef.current = 1;
      }}
      title="Move cursor to steer acoustic reticle · click to ping"
      className="relative flex flex-col items-center justify-center cursor-crosshair select-none"
    >
      <div className="relative h-[232px] w-[232px]">
        <canvas ref={canvasRef} className="block h-[232px] w-[232px]" />
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
          <span className="text-[10px] font-mono uppercase tracking-[0.2em] text-neutral-500">
            Risk
          </span>
          <span className={mono ? 'text-3xl font-bold font-mono text-white leading-none mt-0.5 tabular-nums' : 'text-3xl font-bold font-mono text-rose-400 leading-none mt-0.5 tabular-nums'}>
            82
          </span>
          <span className={mono ? 'text-[9px] font-mono uppercase tracking-wider text-neutral-300 mt-1' : 'text-[9px] font-mono uppercase tracking-wider text-[#F4F4F5] mt-1'}>
            {String(telemetry.azimuth).padStart(3, '0')}°
          </span>
        </div>
      </div>

      <p className="mt-1 text-[10px] font-mono uppercase tracking-[0.18em] text-neutral-500">
        {telemetry.lock} · interactive sensor
      </p>
    </div>
  );
}
