import React from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Info,
  X,
  XCircle,
} from 'lucide-react';
import { cn } from '@/utils/cn';
import { SpotlightCard } from './SpotlightCard';
import type {
  AudioQuality,
  IncidentStatus,
  RiskLevel,
  TransactionStatus,
} from '@/types/voiceguard';
import { getAudioQualityLabel, getRiskLabel } from '@/utils/format';
import type { ToastMessage } from '@/services/store';

export function RiskBadge({
  level,
  size = 'sm',
  className,
}: {
  level: RiskLevel;
  size?: 'xs' | 'sm' | 'md';
  className?: string;
}) {
  const textStyles: Record<RiskLevel, string> = {
    HIGH: 'text-rose-400',
    VERIFY: 'text-amber-400',
    LOW: 'text-emerald-400',
    INSUFFICIENT_EVIDENCE: 'text-neutral-400',
  };

  const dotStyles: Record<RiskLevel, string> = {
    HIGH: 'bg-rose-400',
    VERIFY: 'bg-amber-400',
    LOW: 'bg-emerald-400',
    INSUFFICIENT_EVIDENCE: 'bg-neutral-500',
  };

  const sizing =
    size === 'xs'
      ? 'text-[11px] gap-1.5'
      : size === 'md'
        ? 'text-xs gap-2 tracking-[0.12em]'
        : 'text-[11px] gap-1.5';

  return (
    <span
      className={cn(
        'inline-flex items-center font-mono font-semibold uppercase tracking-wider whitespace-nowrap',
        textStyles[level],
        sizing,
        className
      )}
    >
      <span className={cn('h-1.5 w-1.5 rounded-full shrink-0', dotStyles[level])} />
      {getRiskLabel(level)}
    </span>
  );
}

export function AudioQualityBadge({ quality }: { quality: AudioQuality }) {
  const map: Record<AudioQuality, { text: string; dot: string }> = {
    usable: { text: 'text-emerald-400', dot: 'bg-emerald-400' },
    low_speech: { text: 'text-amber-400', dot: 'bg-amber-400' },
    noisy: { text: 'text-amber-400', dot: 'bg-amber-400' },
    silent: { text: 'text-neutral-400', dot: 'bg-neutral-500' },
    insufficient_evidence: { text: 'text-neutral-400', dot: 'bg-neutral-500' },
  };

  return (
    <span className={cn('inline-flex items-center gap-1.5 font-mono text-[11px] uppercase tracking-wider', map[quality].text)}>
      <span className={cn('h-1.5 w-1.5 rounded-full shrink-0', map[quality].dot)} />
      {getAudioQualityLabel(quality)}
    </span>
  );
}

export function IncidentStatusBadge({ status }: { status: IncidentStatus }) {
  const map: Record<IncidentStatus, { text: string; dot: string; label: string }> = {
    OPEN: { text: 'text-[#F4F4F5]', dot: 'bg-[#FAFAFA]', label: 'Open' },
    PENDING_VERIFICATION: { text: 'text-amber-400', dot: 'bg-amber-400', label: 'Pending Verify' },
    ESCALATED: { text: 'text-rose-400', dot: 'bg-rose-400', label: 'Escalated' },
    RESOLVED: { text: 'text-emerald-400', dot: 'bg-emerald-400', label: 'Resolved' },
  };
  return (
    <span className={cn('inline-flex items-center gap-1.5 font-mono text-[11px] uppercase tracking-wider whitespace-nowrap', map[status].text)}>
      <span className={cn('h-1.5 w-1.5 rounded-full shrink-0', map[status].dot)} />
      {map[status].label}
    </span>
  );
}

export function TransactionStatusBadge({ status }: { status: TransactionStatus }) {
  const map: Record<TransactionStatus, { text: string; dot: string; label: string }> = {
    ALLOWED: { text: 'text-emerald-400', dot: 'bg-emerald-400', label: 'Standard Policy' },
    PAUSED: { text: 'text-rose-400', dot: 'bg-rose-400', label: 'Paused — Verify' },
    VERIFIED: { text: 'text-[#F4F4F5]', dot: 'bg-[#FAFAFA]', label: 'Verified (Sim)' },
    APPROVED_SIMULATED: { text: 'text-emerald-400', dot: 'bg-emerald-400', label: 'Approved (Sim)' },
    ESCALATED: { text: 'text-amber-400', dot: 'bg-amber-400', label: 'Escalated' },
    REJECTED: { text: 'text-neutral-400', dot: 'bg-neutral-500', label: 'Rejected' },
  };
  return (
    <span className={cn('inline-flex items-center gap-1.5 font-mono text-[11px] uppercase tracking-wider whitespace-nowrap', map[status].text)}>
      <span className={cn('h-1.5 w-1.5 rounded-full shrink-0', map[status].dot)} />
      {map[status].label}
    </span>
  );
}

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'danger' | 'ghost' | 'success';
  size?: 'sm' | 'md' | 'lg';
}

export function Button({
  variant = 'primary',
  size = 'md',
  className,
  ...props
}: ButtonProps) {
  const variants = {
    primary:
      'bg-[#FAFAFA] text-[#09090B] font-semibold border border-transparent border-b-2 border-b-[#9F1239]/55 hover:bg-[#E4E4E7] hover:border-b-[#BE123C] active:bg-[#D4D4D8] disabled:opacity-50 disabled:cursor-not-allowed',
    secondary:
      'bg-[#1D1D21] text-neutral-100 border border-[#2E2E35] hover:bg-[#25252A] hover:border-[#3D3D46] disabled:opacity-50 disabled:cursor-not-allowed',
    danger:
      'bg-rose-500/15 text-rose-200 border border-rose-500/40 hover:bg-rose-500/25 hover:border-rose-400/60 disabled:opacity-45 disabled:cursor-not-allowed',
    success:
      'bg-emerald-500/20 text-emerald-200 border border-emerald-500/40 hover:bg-emerald-500/30 disabled:opacity-45 disabled:cursor-not-allowed',
    ghost:
      'text-neutral-300 hover:text-white hover:bg-neutral-800/60 disabled:opacity-50 disabled:cursor-not-allowed',
  };

  const sizes = {
    sm: 'px-3 py-1.5 text-xs gap-1.5 rounded-lg',
    md: 'px-4 py-2 text-sm gap-2 rounded-lg',
    lg: 'px-5 py-2.5 text-sm gap-2 rounded-xl',
  };

  return (
    <button
      className={cn(
        'inline-flex items-center justify-center font-medium transition-all duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-300/60',
        variants[variant],
        sizes[size],
        className
      )}
      {...props}
    />
  );
}

export function MetricTile({
  label,
  value,
  sublabel,
  icon,
  accent = 'sky',
}: {
  label: string;
  value: string | number;
  sublabel?: string;
  icon: React.ReactNode;
  accent?: 'sky' | 'rose' | 'amber' | 'emerald';
}) {
  const accentMap = {
    sky: 'bg-neutral-200/10 text-neutral-300 border-neutral-200/20',
    rose: 'bg-rose-500/10 text-rose-400 border-rose-500/20',
    amber: 'bg-amber-500/10 text-amber-400 border-amber-500/20',
    emerald: 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20',
  };

  return (
    <SpotlightCard className="p-5">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <p className="text-xs font-medium uppercase tracking-wider text-neutral-400">{label}</p>
          <p className="mt-2 text-3xl font-bold tracking-tight text-white tabular-nums">{value}</p>
          {sublabel ? <p className="mt-1 text-xs text-neutral-400">{sublabel}</p> : null}
        </div>
        <div className={cn('h-10 w-10 rounded-xl border flex items-center justify-center shrink-0', accentMap[accent])}>
          {icon}
        </div>
      </div>
    </SpotlightCard>
  );
}

export function PageHeader({
  title,
  description,
  actions,
  badge,
}: {
  title: string;
  description: string;
  actions?: React.ReactNode;
  badge?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-6">
      <div className="min-w-0">
        <span className="block h-[2px] w-7 bg-[#BE123C]/85 rounded-full mb-2.5" aria-hidden="true" />
        <div className="flex items-center gap-2.5 flex-wrap">
          <h1 className="text-2xl font-bold tracking-tight text-white">{title}</h1>
          {badge}
        </div>
        <p className="mt-1 text-sm text-neutral-400">{description}</p>
      </div>
      {actions ? <div className="flex items-center gap-2.5 flex-wrap">{actions}</div> : null}
    </div>
  );
}

export function ToastContainer({
  toasts,
  onDismiss,
}: {
  toasts: ToastMessage[];
  onDismiss: (id: string) => void;
}) {
  if (toasts.length === 0) return null;

  return (
    <div className="fixed bottom-4 right-4 z-50 flex flex-col gap-2 w-[calc(100vw-2rem)] max-w-sm pointer-events-none">
      {toasts.map((toast) => {
        const styles = {
          info: 'border-neutral-200/30 bg-neutral-900/95 text-neutral-100',
          success: 'border-emerald-500/30 bg-neutral-900/95 text-emerald-100',
          warning: 'border-amber-500/35 bg-neutral-900/95 text-amber-100',
          error: 'border-rose-500/40 bg-neutral-900/95 text-rose-100',
        }[toast.variant];

        const icon = {
          info: <Info className="h-4 w-4 text-neutral-300 shrink-0 mt-0.5" />,
          success: <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0 mt-0.5" />,
          warning: <AlertTriangle className="h-4 w-4 text-amber-400 shrink-0 mt-0.5" />,
          error: <XCircle className="h-4 w-4 text-rose-400 shrink-0 mt-0.5" />,
        }[toast.variant];

        return (
          <div
            key={toast.id}
            className={cn(
              'pointer-events-auto flex items-start gap-3 rounded-xl border p-3.5 shadow-xl backdrop-blur-md',
              styles
            )}
          >
            {icon}
            <div className="flex-1 min-w-0">
              <p className="text-sm font-medium text-white">{toast.title}</p>
              {toast.description ? (
                <p className="mt-0.5 text-xs text-neutral-300">{toast.description}</p>
              ) : null}
            </div>
            <button
              onClick={() => onDismiss(toast.id)}
              className="text-neutral-400 hover:text-white transition-colors cursor-pointer"
              aria-label="Dismiss notification"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
