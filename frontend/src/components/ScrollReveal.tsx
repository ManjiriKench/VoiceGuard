import React, { useEffect, useRef, useState } from 'react';
import { cn } from '@/utils/cn';

/**
 * Crisp Astro/Linear-style scroll reveal.
 * Smoothly slides elements up & fades them in once when entering the viewport.
 */
export function ScrollReveal({
  children,
  delayMs = 0,
  className,
}: {
  children: React.ReactNode;
  delayMs?: number;
  className?: string;
}) {
  const ref = useRef<HTMLDivElement | null>(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          setVisible(true);
          observer.disconnect();
        }
      },
      { threshold: 0.14, rootMargin: '0px 0px -36px 0px' }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  return (
    <div
      ref={ref}
      style={{
        transitionDelay: `${delayMs}ms`,
        transitionTimingFunction: 'cubic-bezier(0.22, 1, 0.36, 1)',
      }}
      className={cn(
        'transition-all duration-700 will-change-transform',
        visible ? 'opacity-100 translate-y-0 scale-100' : 'opacity-0 translate-y-7 scale-[0.985]',
        className
      )}
    >
      {children}
    </div>
  );
}

/**
 * Razor-thin scroll progress hairline fixed to the bottom of the sticky header.
 */
export function ScrollProgressBar() {
  const [pct, setPct] = useState(0);

  useEffect(() => {
    const onScroll = () => {
      const doc = document.documentElement;
      const max = Math.max(1, doc.scrollHeight - doc.clientHeight);
      setPct(Math.max(0, Math.min(100, (window.scrollY / max) * 100)));
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  return (
    <div className="absolute inset-x-0 bottom-0 h-[2px] bg-transparent pointer-events-none">
      <div
        className="h-full bg-[#FAFAFA] transition-[width] duration-75 ease-out"
        style={{ width: `${pct.toFixed(1)}%` }}
      />
    </div>
  );
}

/**
 * Tracks scroll progress (0..1) inside a given container section so child
 * UI timelines and indicators physically animate as the user scrolls past.
 */
export function useScrollProgress() {
  const ref = useRef<HTMLDivElement | null>(null);
  const [progress, setProgress] = useState(0);

  useEffect(() => {
    const onScroll = () => {
      const el = ref.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const vh = window.innerHeight;
      const start = vh * 0.78;
      const end = vh * 0.2;
      const total = rect.height + (start - end);
      const raw = (start - rect.top) / Math.max(1, total);
      setProgress(Math.max(0, Math.min(1, raw)));
    };

    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
    };
  }, []);

  return { ref, progress };
}
