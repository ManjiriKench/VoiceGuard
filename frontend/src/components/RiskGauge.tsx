import type { RiskLevel } from '@/types/voiceguard';
import { getRiskLabel, riskColorHex } from '@/utils/format';

export function RiskGauge({
  value,
  level,
  size = 186,
  subtitle = 'Operational Risk Index',
}: {
  value: number | null;
  level: RiskLevel;
  size?: number;
  subtitle?: string;
}) {
  const stroke = 12;
  const radius = (size - stroke) / 2;
  const circumference = Math.PI * radius; // Semi-circle arc
  const clamped = value === null ? 0 : Math.max(0, Math.min(100, value));
  const dashOffset = circumference * (1 - clamped / 100);
  const color = riskColorHex(level);

  return (
    <div className="flex flex-col items-center justify-center">
      <div className="relative" style={{ width: size, height: size * 0.62 }}>
        <svg
          width={size}
          height={size * 0.62}
          viewBox={`0 0 ${size} ${size * 0.62}`}
          className="overflow-visible"
        >
          <path
            d={`M ${stroke / 2} ${size / 2} A ${radius} ${radius} 0 0 1 ${size - stroke / 2} ${size / 2}`}
            fill="none"
            stroke="rgba(255, 255, 255,0.14)"
            strokeWidth={stroke}
            strokeLinecap="round"
          />
          {value !== null ? (
            <path
              d={`M ${stroke / 2} ${size / 2} A ${radius} ${radius} 0 0 1 ${size - stroke / 2} ${size / 2}`}
              fill="none"
              stroke={color}
              strokeWidth={stroke}
              strokeLinecap="round"
              strokeDasharray={circumference}
              strokeDashoffset={dashOffset}
              style={{
                transition: 'stroke-dashoffset 600ms cubic-bezier(0.22, 1, 0.36, 1), stroke 300ms ease',
                filter: `drop-shadow(0 0 8px ${color}55)`,
              }}
            />
          ) : null}
        </svg>

        <div className="absolute inset-x-0 bottom-0 flex flex-col items-center">
          <span
            className="text-4xl font-bold tracking-tight tabular-nums leading-none"
            style={{ color: value === null ? '#8A8A8A' : '#F5F5F5' }}
          >
            {value === null ? '—' : value}
          </span>
          <span className="mt-1.5 text-[11px] font-semibold uppercase tracking-widest" style={{ color }}>
            {getRiskLabel(level)}
          </span>
        </div>
      </div>

      <p className="mt-3 text-center text-[11px] text-neutral-400">
        {subtitle} (0–100) · Not fraud probability
      </p>
    </div>
  );
}
