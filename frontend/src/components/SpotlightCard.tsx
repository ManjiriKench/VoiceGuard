import React, { useRef, useState } from 'react';
import { cn } from '@/utils/cn';

/**
 * Architectural ReticleCard (formerly SpotlightCard).
 * No AI radial gradient sheen — instead, hovering snaps four crisp hairline
 * optical corner brackets into view around the card with a subtle border shift
 * and optional gentle 3D perspective tilt.
 */
export function SpotlightCard({
  children,
  className,
  tilt = false,
  mono = false,
}: {
  children: React.ReactNode;
  className?: string;
  tilt?: boolean;
  mono?: boolean;
  accentColor?: string;
}) {
  const cardRef = useRef<HTMLDivElement | null>(null);
  const [inside, setInside] = useState(false);
  const [rotation, setRotation] = useState<{ rx: number; ry: number }>({ rx: 0, ry: 0 });

  const handleMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const el = cardRef.current;
    if (!el) return;
    if (!inside) setInside(true);

    if (tilt) {
      const rect = el.getBoundingClientRect();
      const px = ((e.clientX - rect.left) / rect.width - 0.5) * 2;
      const py = ((e.clientY - rect.top) / rect.height - 0.5) * 2;
      setRotation({ rx: -py * 4, ry: px * 4 });
    }
  };

  const handleLeave = () => {
    setInside(false);
    if (tilt) setRotation({ rx: 0, ry: 0 });
  };

  const cornerBase =
    'pointer-events-none absolute h-2.5 w-2.5 transition-all duration-250 ease-out';

  return (
    <div
      ref={cardRef}
      onMouseMove={handleMove}
      onMouseLeave={handleLeave}
      style={
        tilt
          ? {
              transform: `perspective(900px) rotateX(${rotation.rx.toFixed(2)}deg) rotateY(${rotation.ry.toFixed(2)}deg)`,
              transition: inside ? 'transform 120ms ease-out' : 'transform 380ms cubic-bezier(0.22, 1, 0.36, 1)',
            }
          : undefined
      }
      className={cn(
        'relative overflow-hidden rounded-xl border border-[#232327] bg-[#131316]/88 backdrop-blur-sm transition-colors duration-200',
        inside && (mono ? 'border-white/40 bg-[#18181B]/95' : 'border-[#9F1239]/40 bg-[#18181C]/92'),
        className
      )}
    >
      {/* Crisp optical corner-bracket ticks (solid brass or crisp white, zero gradient) */}
      <span
        aria-hidden="true"
        className={cn(
          cornerBase,
          'top-1.5 left-1.5 border-t border-l',
          mono ? 'border-white' : 'border-[#9F1239]',
          inside ? 'opacity-90 translate-x-0 translate-y-0' : 'opacity-0 -translate-x-1 -translate-y-1'
        )}
      />
      <span
        aria-hidden="true"
        className={cn(
          cornerBase,
          'top-1.5 right-1.5 border-t border-r',
          mono ? 'border-white' : 'border-[#9F1239]',
          inside ? 'opacity-90 translate-x-0 translate-y-0' : 'opacity-0 translate-x-1 -translate-y-1'
        )}
      />
      <span
        aria-hidden="true"
        className={cn(
          cornerBase,
          'bottom-1.5 left-1.5 border-b border-l',
          mono ? 'border-white' : 'border-[#9F1239]',
          inside ? 'opacity-90 translate-x-0 translate-y-0' : 'opacity-0 -translate-x-1 translate-y-1'
        )}
      />
      <span
        aria-hidden="true"
        className={cn(
          cornerBase,
          'bottom-1.5 right-1.5 border-b border-r',
          mono ? 'border-white' : 'border-[#9F1239]',
          inside ? 'opacity-90 translate-x-0 translate-y-0' : 'opacity-0 translate-x-1 translate-y-1'
        )}
      />

      <div className="relative z-10 h-full">{children}</div>
    </div>
  );
}

/**
 * Magnetic wrapper that gently pulls hero CTA buttons toward the cursor on hover.
 */
export function MagneticWrap({
  children,
  strength = 0.22,
  className,
}: {
  children: React.ReactNode;
  strength?: number;
  className?: string;
}) {
  const ref = useRef<HTMLDivElement | null>(null);
  const [offset, setOffset] = useState({ x: 0, y: 0 });

  const handleMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const el = ref.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const dx = e.clientX - (rect.left + rect.width / 2);
    const dy = e.clientY - (rect.top + rect.height / 2);
    setOffset({
      x: Math.max(-7, Math.min(7, dx * strength)),
      y: Math.max(-5, Math.min(5, dy * strength)),
    });
  };

  const handleLeave = () => setOffset({ x: 0, y: 0 });

  return (
    <div
      ref={ref}
      onMouseMove={handleMove}
      onMouseLeave={handleLeave}
      style={{
        transform: `translate3d(${offset.x.toFixed(1)}px, ${offset.y.toFixed(1)}px, 0)`,
        transition: offset.x === 0 && offset.y === 0 ? 'transform 360ms cubic-bezier(0.22, 1, 0.36, 1)' : 'transform 90ms ease-out',
      }}
      className={cn('inline-block', className)}
    >
      {children}
    </div>
  );
}
