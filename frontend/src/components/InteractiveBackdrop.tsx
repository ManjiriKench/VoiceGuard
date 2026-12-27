import { useEffect, useRef } from 'react';

/**
 * Monochrome + Deep Maroon Whisper Live Backdrop.
 * - Pure #09090B matte base with subtle silver ambient depth + a faint hint of deep maroon (#9F1239).
 * - Hover-only subtle 36px repeating radial pattern strictly revealed beneath the cursor spotlight.
 * - Zero grid lines, zero gradients on cards, zero blue/purple/gold.
 */
export function InteractiveBackdrop() {
  const spotlightRef = useRef<HTMLDivElement | null>(null);
  const patternRef = useRef<HTMLDivElement | null>(null);
  const beamLayerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const prefersReducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    let rafId = 0;
    let t = 0;
    let scrollY = window.scrollY;
    let smoothScroll = scrollY;

    const mouse = {
      x: window.innerWidth * 0.5,
      y: window.innerHeight * 0.35,
      tx: window.innerWidth * 0.5,
      ty: window.innerHeight * 0.35,
      active: false,
    };

    const onMove = (e: PointerEvent) => {
      mouse.tx = e.clientX;
      mouse.ty = e.clientY;
      mouse.active = true;
    };

    const onLeave = () => {
      mouse.active = false;
    };

    const onScroll = () => {
      scrollY = window.scrollY;
    };

    window.addEventListener('pointermove', onMove, { passive: true });
    document.addEventListener('pointerleave', onLeave);
    window.addEventListener('scroll', onScroll, { passive: true });

    const frame = () => {
      if (!prefersReducedMotion) t += 0.005;
      smoothScroll += (scrollY - smoothScroll) * 0.08;

      if (!mouse.active && !prefersReducedMotion) {
        mouse.tx = window.innerWidth * (0.5 + Math.sin(t * 0.7) * 0.14);
        mouse.ty = window.innerHeight * (0.3 + Math.cos(t * 0.55) * 0.1);
      }

      mouse.x += (mouse.tx - mouse.x) * 0.07;
      mouse.y += (mouse.ty - mouse.y) * 0.07;

      // Subtle monochrome cursor spotlight with whisper-faint maroon undertone
      if (spotlightRef.current) {
        spotlightRef.current.style.background = `radial-gradient(480px circle at ${mouse.x.toFixed(0)}px ${mouse.y.toFixed(0)}px, rgba(255, 255, 255, 0.042), rgba(159, 18, 57, 0.028) 42%, transparent 72%)`;
      }

      // Hover-only subtle 36px repeating radial pattern strictly under cursor spotlight
      if (patternRef.current) {
        const mask = `radial-gradient(230px circle at ${mouse.x.toFixed(0)}px ${mouse.y.toFixed(0)}px, rgba(0,0,0,0.68) 0%, rgba(0,0,0,0.2) 50%, transparent 100%)`;
        patternRef.current.style.maskImage = mask;
        patternRef.current.style.webkitMaskImage = mask;
        patternRef.current.style.opacity = mouse.active ? '1' : '0';
      }

      // Slow subtle parallax shift on ambient neutral sheen
      if (beamLayerRef.current && !prefersReducedMotion) {
        const dx = Math.sin(t * 0.5) * 20;
        const dy = Math.cos(t * 0.4) * 14 - smoothScroll * 0.1;
        beamLayerRef.current.style.transform = `translate3d(${dx.toFixed(1)}px, ${dy.toFixed(1)}px, 0)`;
      }

      rafId = window.requestAnimationFrame(frame);
    };

    rafId = window.requestAnimationFrame(frame);
    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('pointermove', onMove);
      document.removeEventListener('pointerleave', onLeave);
      window.removeEventListener('scroll', onScroll);
    };
  }, []);

  return (
    <div aria-hidden="true" className="fixed inset-0 z-0 pointer-events-none overflow-hidden bg-[#09090B]">
      {/* Whisper-subtle drifting depth lights (pure monochrome + hint of deep maroon) */}
      <div ref={beamLayerRef} className="absolute -inset-[16%] will-change-transform">
        <div
          className="absolute top-[8%] left-[36%] h-[62vh] w-[28vw] -rotate-[22deg] rounded-full blur-[120px]"
          style={{ background: 'linear-gradient(180deg, rgba(255, 255, 255, 0.048) 0%, transparent 78%)' }}
        />
        <div
          className="absolute top-[36%] left-[54%] h-[48vh] w-[24vw] -rotate-[18deg] rounded-full blur-[130px]"
          style={{ background: 'linear-gradient(180deg, rgba(159, 18, 57, 0.055) 0%, transparent 80%)' }}
        />
      </div>

      {/* Hover-only subtle 36px repeating radial pattern */}
      <div
        ref={patternRef}
        className="absolute inset-0 transition-opacity duration-300"
        style={{
          opacity: 0,
          backgroundImage:
            'radial-gradient(ellipse 65% 45% at 50% -10%, rgba(255, 255, 255, 0.22), transparent 70%), radial-gradient(ellipse 40% 30% at 85% 15%, rgba(190, 18, 60, 0.14), transparent 70%)',
          backgroundSize: '36px 36px',
        }}
      />

      {/* Silky cursor spotlight */}
      <div ref={spotlightRef} className="absolute inset-0" />

      {/* Subtle matte film grain */}
      <div
        className="absolute inset-0 opacity-[0.025]"
        style={{
          backgroundImage:
            "url(\"data:image/svg+xml,%3Csvg viewBox='0 0 200 200' xmlns='http://www.w3.org/2000/svg'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.85' numOctaves='3' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)' opacity='1'/%3E%3C/svg%3E\")",
        }}
      />
    </div>
  );
}
