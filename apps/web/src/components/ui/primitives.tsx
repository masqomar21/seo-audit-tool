import clsx from 'clsx';
import type { ReactNode } from 'react';
import type { DataStatus, ItemStatus } from '@/lib/format';
import { DATA_STATUS_LABEL, STATUS_STYLE } from '@/lib/format';

export function StatusBadge({ status, className }: { status: ItemStatus; className?: string }) {
  const style = STATUS_STYLE[status];
  return (
    <span
      className={clsx(
        'inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium whitespace-nowrap',
        style.badge,
        className,
      )}
    >
      <span className={clsx('h-1.5 w-1.5 rounded-full', style.dot)} />
      {style.label}
    </span>
  );
}

export function DataSourceBadge({ status, className }: { status: DataStatus; className?: string }) {
  const meta = DATA_STATUS_LABEL[status] ?? DATA_STATUS_LABEL.not_configured;
  const toneClass =
    meta.tone === 'ok'
      ? 'bg-success-tint text-success ring-success/30'
      : meta.tone === 'warn'
        ? 'bg-warn-tint text-warn ring-warn/30'
        : meta.tone === 'info'
          ? 'bg-info-tint text-info ring-info/30'
          : 'bg-sunken text-ink-2 ring-line';
  return (
    <span
      className={clsx(
        'inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-xs font-medium ring-1',
        toneClass,
        className,
      )}
      title={`Data source: ${meta.label}`}
    >
      {status === 'live' || status === 'live_api' ? (
        <span className="h-1.5 w-1.5 rounded-full bg-success-fill" />
      ) : (
        <span className="h-1.5 w-1.5 rounded-full bg-current opacity-60" />
      )}
      {meta.label}
    </span>
  );
}

export function Card({
  children,
  className,
  id,
}: {
  children: ReactNode;
  className?: string;
  id?: string;
}) {
  return (
    <section
      id={id}
      className={clsx(
        'section-anchor rounded-2xl border border-line bg-surface shadow-[0_1px_2px_rgba(15,23,42,0.04)]',
        className,
      )}
    >
      {children}
    </section>
  );
}

export function SectionHeader({
  title,
  subtitle,
  icon,
  right,
}: {
  title: string;
  subtitle?: string;
  icon?: ReactNode;
  right?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-3 border-b border-line-soft px-5 py-4 sm:px-6">
      <div className="flex items-start gap-3">
        {icon ? (
          <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-sunken text-ink-2 ring-1 ring-line">
            {icon}
          </div>
        ) : null}
        <div>
          <h2 className="text-base font-semibold tracking-tight text-ink">{title}</h2>
          {subtitle ? <p className="mt-0.5 text-sm text-ink-3">{subtitle}</p> : null}
        </div>
      </div>
      {right ? <div className="flex shrink-0 items-center gap-2">{right}</div> : null}
    </div>
  );
}

export function EmptyState({
  message,
  tone = 'neutral',
}: {
  message: string;
  tone?: 'neutral' | 'good';
}) {
  return (
    <div
      className={clsx(
        'rounded-lg border border-dashed px-4 py-8 text-center text-sm',
        tone === 'good'
          ? 'border-success/30 bg-success-tint/60 text-success'
          : 'border-line bg-sunken/50 text-ink-3',
      )}
    >
      {message}
    </div>
  );
}

export function KpiTile({
  label,
  value,
  hint,
  tone = 'neutral',
}: {
  label: string;
  value: string | number;
  hint?: string;
  tone?: 'neutral' | 'good' | 'warn' | 'bad';
}) {
  const toneClass =
    tone === 'good'
      ? 'text-success'
      : tone === 'warn'
        ? 'text-warn'
        : tone === 'bad'
          ? 'text-danger'
          : 'text-ink';
  return (
    <div className="rounded-lg bg-sunken/50 px-4 py-3">
      <div className="text-[11px] font-medium tracking-wide text-ink-3 uppercase">{label}</div>
      <div className={clsx('mt-1 text-2xl font-semibold tabular-nums', toneClass)}>{value}</div>
      {hint ? <div className="mt-0.5 text-xs text-ink-3">{hint}</div> : null}
    </div>
  );
}

export function Pill({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <span className={clsx('inline-flex items-center rounded-full px-2.5 py-1 text-xs font-medium', className)}>
      {children}
    </span>
  );
}
