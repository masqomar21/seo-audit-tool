'use client';

import { scoreColor, scoreBandLabel } from '@/lib/format';

/** Circular score gauge (0–100) rendered with SVG. */
export function ScoreGauge({
  score,
  size = 168,
  strokeWidth = 14,
  label = 'Overall SEO score',
}: {
  score: number | null;
  size?: number;
  strokeWidth?: number;
  label?: string;
}) {
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const clamped = score === null ? 0 : Math.max(0, Math.min(100, score));
  const dash = (clamped / 100) * circumference;
  const colors = scoreColor(score);

  return (
    <div className="relative inline-flex items-center justify-center" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="var(--color-line)"
          strokeWidth={strokeWidth}
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke={colors.hex}
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeDasharray={`${dash} ${circumference - dash}`}
          className="transition-[stroke-dasharray] duration-700 ease-out"
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <div className="flex items-baseline gap-0.5">
          <span className="text-4xl font-bold tracking-tight tabular-nums" style={{ color: colors.hex }}>
            {score === null ? '—' : score}
          </span>
          <span className="text-sm font-medium text-ink-3">/100</span>
        </div>
        <span className="mt-1 text-xs font-medium text-ink-3">{scoreBandLabel(score)}</span>
      </div>
      <span className="sr-only">{label}</span>
    </div>
  );
}

/** Horizontal progress bar used for module scores. */
export function ScoreBar({ score, className = '' }: { score: number | null; className?: string }) {
  const colors = scoreColor(score);
  const ratio = score === null ? 0 : Math.max(0, Math.min(100, score)) / 100;
  return (
    <div className={`h-1.5 w-full overflow-hidden rounded-full bg-sunken ${className}`}>
      <div
        className="h-full w-full origin-left rounded-full transition-transform duration-700 ease-out"
        style={{ transform: `scaleX(${ratio})`, backgroundColor: colors.hex }}
      />
    </div>
  );
}
