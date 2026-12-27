import { useEffect, useRef } from 'react';

/**
 * Dual Woven Silk Acoustic Ribbon Visualizer.
 * Inspired by high-contrast monochrome voice intelligence comparisons:
 * - mode="genuine": smooth, coherent white/silver multi-harmonic ribbons.
 * - mode="synthetic": subtle phase jitter with restrained deep maroon (#BE123C) anomaly trace.
 */
export function VoiceCompareMesh({
  mode,
  height = 148,
}: {
  mode: 'genuine' | 'synthetic';
  height?: number;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const hoverRef = useRef(0);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    let t = mode === 'genuine' ? 0 : 1.7;
    let smoothHover = 0;

    const render = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const rect = canvas.getBoundingClientRect();
      const w = Math.max(200, rect.width);
      const h = rect.height || height;
      if (canvas.width !== Math.floor(w * dpr) || canvas.height !== Math.floor(h * dpr)) {
        canvas.width = Math.floor(w * dpr);
        canvas.height = Math.floor(h * dpr);
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);

      t += mode === 'synthetic' ? 0.032 : 0.02;
      smoothHover += (hoverRef.current - smoothHover) * 0.1;

      const midY = h / 2;
      const lines = 11;
      const ampBoost = 1 + smoothHover * 0.28;

      // Center faint baseline
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, midY);
      ctx.lineTo(w, midY);
      ctx.stroke();

      for (let l = 0; l < lines; l++) {
        const lNorm = (l / (lines - 1)) * 2 - 1; // -1..1
        const isAnomalyLine = mode === 'synthetic' && (l === 3 || l === 7 || l === 5);

        ctx.beginPath();
        const steps = 120;
        for (let i = 0; i <= steps; i++) {
          const xNorm = i / steps;
          const x = xNorm * w;

          // Tapered acoustic envelope with two natural vocal formants
          const env =
            Math.pow(Math.sin(xNorm * Math.PI), 1.65) *
            (0.55 + 0.45 * Math.sin(xNorm * Math.PI * 2.1 - t * 0.6));

          const baseWave =
            Math.sin(xNorm * 14 + t * 1.4 + l * 0.26) * (h * 0.34) +
            Math.cos(xNorm * 7 - t * 0.9 + l * 0.18) * (h * 0.14);

          // Synthetic mode introduces subtle high-frequency harmonic artifact ripples
          const artifact =
            mode === 'synthetic'
              ? Math.sin(xNorm * 44 - t * 4.5 + l * 0.9) * (3.2 + smoothHover * 3.5)
              : 0;

          const y = midY + (baseWave * lNorm * 0.68 + artifact) * env * ampBoost;
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }

        if (isAnomalyLine) {
          const a = 0.38 + smoothHover * 0.42;
          ctx.strokeStyle = `rgba(190, 18, 60, ${a.toFixed(3)})`;
          ctx.lineWidth = l === 5 ? 1.6 : 1.0;
        } else {
          const distCenter = 1 - Math.abs(lNorm);
          const a = 0.12 + distCenter * 0.44 + smoothHover * 0.16;
          ctx.strokeStyle = `rgba(244, 244, 245, ${Math.min(0.88, a).toFixed(3)})`;
          ctx.lineWidth = l === 5 ? 1.35 : 0.8;
        }
        ctx.stroke();
      }

      rafId = window.requestAnimationFrame(render);
    };

    rafId = window.requestAnimationFrame(render);
    return () => window.cancelAnimationFrame(rafId);
  }, [mode, height]);

  return (
    <div
      onMouseEnter={() => {
        hoverRef.current = 1;
      }}
      onMouseLeave={() => {
        hoverRef.current = 0;
      }}
      className="relative w-full overflow-hidden rounded-lg border border-[#222226] bg-[#0B0B0D]"
      style={{ height }}
    >
      <canvas ref={canvasRef} className="block w-full h-full" />
    </div>
  );
}
