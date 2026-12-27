import { useEffect, useRef } from 'react';

interface Particle {
  theta: number;
  phi: number;
  seed: number;
  layer: number;
}

/**
 * Interactive 3D Dot-Matrix Acoustic Shell (Fibonacci spherical lattice + live wave harmonic deformation).
 * Inspired by high-contrast monochrome halftone voice intelligence visualizers.
 * - Continuously breathes and rotates in 3D space with zero interaction needed.
 * - Moving the cursor steers rotation smoothly and creates a local acoustic ripple with a
 *   subtle deep maroon (#BE123C) anomaly flare (visualizing synthetic speech detection).
 * - Clicking sends a sweeping maroon-to-white verification scan across the entire shell.
 */
export function ParticleFieldHero({ height = 380 }: { height?: number }) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const wrapRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const wrap = wrapRef.current;
    if (!canvas || !wrap) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const prefersReducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    // Generate ~1,450 evenly distributed Fibonacci sphere dots across two subtle concentric shells
    const particles: Particle[] = [];
    const total = 1450;
    const goldenAngle = Math.PI * (3 - Math.sqrt(5));
    for (let i = 0; i < total; i++) {
      const y = 1 - (i / (total - 1)) * 2;
      const phi = Math.acos(Math.max(-1, Math.min(1, y)));
      const theta = goldenAngle * i;
      const layer = i % 7 === 0 ? 1 : 0; // sparse inner echo shell
      particles.push({
        theta,
        phi,
        seed: (i * 1.6180339) % (Math.PI * 2),
        layer,
      });
    }

    let width = wrap.clientWidth || 720;
    let h = height;
    let dpr = Math.min(window.devicePixelRatio || 1, 2);
    let rafId = 0;
    let t = 0;
    let scanPhase = -2; // < -1 means idle

    const pointer = {
      nx: 0,
      ny: 0,
      tnx: 0,
      tny: 0,
      px: width / 2,
      py: h / 2,
      active: false,
    };

    const resize = () => {
      width = wrap.clientWidth || 720;
      h = height;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(h * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${h}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    const onMove = (e: PointerEvent) => {
      const rect = wrap.getBoundingClientRect();
      pointer.px = e.clientX - rect.left;
      pointer.py = e.clientY - rect.top;
      pointer.tnx = ((e.clientX - rect.left) / Math.max(1, rect.width) - 0.5) * 2;
      pointer.tny = ((e.clientY - rect.top) / Math.max(1, rect.height) - 0.5) * 2;
      pointer.active = true;
    };

    const onLeave = () => {
      pointer.active = false;
      pointer.tnx = 0;
      pointer.tny = 0;
    };

    const onClick = () => {
      scanPhase = -1.2;
    };

    resize();
    window.addEventListener('resize', resize);
    wrap.addEventListener('pointermove', onMove, { passive: true });
    wrap.addEventListener('pointerleave', onLeave);
    wrap.addEventListener('click', onClick);

    const render = () => {
      if (!prefersReducedMotion) t += 0.008;

      pointer.nx += (pointer.tnx - pointer.nx) * 0.06;
      pointer.ny += (pointer.tny - pointer.ny) * 0.06;

      if (scanPhase >= -1.2 && scanPhase < 1.6) {
        scanPhase += 0.028;
      }

      ctx.clearRect(0, 0, width, h);

      const cx = width / 2;
      const cy = h * 0.54;
      const baseRadius = Math.min(width * 0.42, h * 0.78, 300);

      const rotY = t * 0.32 + pointer.nx * 0.55;
      const rotX = 0.28 + pointer.ny * 0.28 + Math.sin(t * 0.25) * 0.06;

      const cosY = Math.cos(rotY);
      const sinY = Math.sin(rotY);
      const cosX = Math.cos(rotX);
      const sinX = Math.sin(rotX);

      // Subtle monochrome equatorial halo under orb base (not a rainbow glow)
      const baseShade = ctx.createRadialGradient(cx, cy, baseRadius * 0.15, cx, cy, baseRadius * 1.18);
      baseShade.addColorStop(0, 'rgba(255, 255, 255, 0.04)');
      baseShade.addColorStop(0.65, 'rgba(159, 18, 57, 0.025)');
      baseShade.addColorStop(1, 'rgba(9, 9, 11, 0)');
      ctx.fillStyle = baseShade;
      ctx.fillRect(0, 0, width, h);

      for (let i = 0; i < particles.length; i++) {
        const p = particles[i];

        // Organic acoustic ridge deformation across spherical surface
        const wave =
          Math.sin(p.theta * 3 + t * 1.45 + p.phi * 2) * 0.045 +
          Math.cos(p.phi * 6 - t * 1.1 + p.seed) * 0.032 +
          Math.sin(p.phi * 11 + t * 1.8) * 0.012;

        const shellScale = p.layer === 1 ? 0.76 : 1.0;
        const r = baseRadius * shellScale * (1 + wave);

        const sinPhi = Math.sin(p.phi);
        let x = r * sinPhi * Math.cos(p.theta);
        let y = r * Math.cos(p.phi);
        let z = r * sinPhi * Math.sin(p.theta);

        // Rotate Y then X
        const x1 = x * cosY - z * sinY;
        const z1 = x * sinY + z * cosY;
        const y2 = y * cosX - z1 * sinX;
        const z2 = y * sinX + z1 * cosX;

        const perspective = 620 / (620 - z2);
        let sx = cx + x1 * perspective;
        let sy = cy + y2 * perspective;

        // Cursor local acoustic repulsion + anomaly tint
        let anomaly = 0;
        if (pointer.active && !prefersReducedMotion) {
          const dx = sx - pointer.px;
          const dy = sy - pointer.py;
          const d = Math.hypot(dx, dy);
          const rad = 115;
          if (d < rad && d > 1) {
            const f = (1 - d / rad);
            const eased = f * f;
            sx += (dx / d) * eased * 16;
            sy += (dy / d) * eased * 16;
            anomaly = eased * 0.9;
          }
        }

        // Click scan wave sweep (vertical band)
        if (scanPhase >= -1.2 && scanPhase < 1.6) {
          const ny = y2 / baseRadius;
          const band = Math.abs(ny - scanPhase);
          if (band < 0.24) {
            anomaly = Math.max(anomaly, (1 - band / 0.24) * 0.95);
          }
        }

        // Rim density weighting so sphere silhouette reads crisp & dramatic (like halftone reference)
        const depthNorm = (z2 / baseRadius + 1) * 0.5; // 0 (back) .. 1 (front)
        const rimFactor = Math.pow(1 - Math.abs(z2 / baseRadius), 1.45);
        const alpha = Math.max(0.06, Math.min(0.95, 0.08 + depthNorm * 0.34 + rimFactor * 0.48 + anomaly * 0.3));
        const dotSize = (p.layer === 1 ? 0.95 : 1.05 + depthNorm * 1.15) * perspective + anomaly * 0.9;

        if (anomaly > 0.24) {
          // Restrained deep maroon anomaly flare (#BE123C / #9F1239)
          ctx.fillStyle = `rgba(190, 18, 60, ${Math.min(0.96, alpha).toFixed(3)})`;
        } else {
          // Pure crisp halftone white/silver
          const v = Math.round(165 + depthNorm * 85);
          ctx.fillStyle = `rgba(${v}, ${v}, ${v + 2 > 255 ? 255 : v + 2}, ${alpha.toFixed(3)})`;
        }

        ctx.fillRect(sx - dotSize / 2, sy - dotSize / 2, dotSize, dotSize);
      }

      rafId = window.requestAnimationFrame(render);
    };

    rafId = window.requestAnimationFrame(render);
    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
      wrap.removeEventListener('pointermove', onMove);
      wrap.removeEventListener('pointerleave', onLeave);
      wrap.removeEventListener('click', onClick);
    };
  }, [height]);

  return (
    <div
      ref={wrapRef}
      title="Move cursor to warp acoustic shell · click to run anomaly scan"
      className="relative w-full overflow-hidden cursor-crosshair select-none"
      style={{ height }}
    >
      <canvas ref={canvasRef} className="block w-full h-full" />
    </div>
  );
}
