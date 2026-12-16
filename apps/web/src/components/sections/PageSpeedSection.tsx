'use client';

import { useState, memo } from 'react';
import { Gauge, Monitor, Smartphone, Info, Zap, Server } from 'lucide-react';
import clsx from 'clsx';
import type { AuditReport, CwvRating, MetricValue } from '@/lib/format';
import { formatBytes, formatDuration } from '@/lib/format';
import { Card, SectionHeader, DataSourceBadge, Pill } from '@/components/ui/primitives';
import { IssuesTable } from '@/components/ui/IssuesTable';

const RATING_STYLE: Record<CwvRating, { label: string; card: string; value: string; dot: string }> = {
  good: { label: 'Good', card: 'bg-success-tint/60', value: 'text-success', dot: 'bg-success-fill' },
  'needs-improvement': { label: 'Needs Improvement', card: 'bg-warn-tint/60', value: 'text-warn', dot: 'bg-warn-fill' },
  poor: { label: 'Poor', card: 'bg-danger-tint/60', value: 'text-danger', dot: 'bg-danger-fill' },
  unknown: { label: 'No data', card: 'bg-sunken', value: 'text-ink-3', dot: 'bg-line' },
};

const METRIC_META = [
  { key: 'lcp', label: 'LCP', full: 'Largest Contentful Paint', good: '≤ 2.5 s' },
  { key: 'inp', label: 'INP', full: 'Interaction to Next Paint', good: '≤ 200 ms' },
  { key: 'cls', label: 'CLS', full: 'Cumulative Layout Shift', good: '< 0.1' },
] as const;

function PageSpeedSectionBase({ report }: { report: AuditReport }) {
  const mod = report.modules.pageSpeed;
  const data = mod.data;
  const [strategy, setStrategy] = useState<'mobile' | 'desktop'>('mobile');
  const current = data?.strategies[strategy];

  return (
    <Card id="section-pageSpeed">
      <SectionHeader
        title="PageSpeed & Core Web Vitals"
        subtitle={data?.message ?? 'Performance metrics from Google PageSpeed Insights API v5'}
        icon={<Gauge className="h-4.5 w-4.5" />}
        right={<DataSourceBadge status={mod.dataStatus} />}
      />
      <div className="space-y-5 p-5 sm:p-6">
        {!data?.apiConfigured ? (
          <div className="flex items-start gap-3 rounded-lg bg-sunken px-4 py-3 text-sm text-ink-2">
            <Info className="mt-0.5 h-4 w-4 shrink-0 text-ink-3" aria-hidden />
            <div>
              <p className="font-medium text-ink">Core Web Vitals are not configured</p>
              <p className="mt-0.5 text-[13px] leading-relaxed">
                Set <code className="rounded bg-surface px-1 py-0.5 font-mono text-xs ring-1 ring-line">PAGESPEED_API_KEY</code> to
                measure LCP, INP and CLS via Google PageSpeed Insights (CrUX field + Lighthouse lab data). The module is
                excluded from the overall score until it can measure real data.
              </p>
            </div>
          </div>
        ) : null}

        {/* Strategy toggle */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex rounded-lg border border-line bg-sunken p-0.5" role="group" aria-label="Device strategy">
            {(['mobile', 'desktop'] as const).map((s) => {
              const active = strategy === s;
              return (
                <button
                  key={s}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setStrategy(s)}
                  className={clsx(
                    'inline-flex min-h-9 items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium transition-colors',
                    active ? 'bg-surface text-ink shadow-sm ring-1 ring-line' : 'text-ink-2 hover:text-ink',
                  )}
                >
                  {s === 'mobile' ? <Smartphone className="h-4 w-4" aria-hidden /> : <Monitor className="h-4 w-4" aria-hidden />}
                  {s === 'mobile' ? 'Mobile' : 'Desktop'}
                </button>
              );
            })}
          </div>

          {current?.performanceScore !== null && current?.performanceScore !== undefined ? (
            <div className="flex items-center gap-2">
              <span className="text-xs font-medium text-ink-3">Performance score</span>
              <span
                className={clsx(
                  'rounded-lg px-2.5 py-1 text-sm font-bold tabular-nums ring-1',
                  current.performanceScore >= 90
                    ? 'bg-success-tint text-success ring-success/30'
                    : current.performanceScore >= 50
                      ? 'bg-warn-tint text-warn ring-warn/30'
                      : 'bg-danger-tint text-danger ring-danger/30',
                )}
              >
                {current.performanceScore}/100
              </span>
            </div>
          ) : null}
        </div>

        {/* Core Web Vitals cards */}
        <div className="grid gap-3 sm:grid-cols-3">
          {METRIC_META.map((meta) => {
            const metric: MetricValue | undefined = current?.metrics[meta.key];
            const rating = metric?.rating ?? 'unknown';
            const style = RATING_STYLE[rating];
            return (
              <div key={meta.key} className={clsx('rounded-lg px-4 py-3.5', style.card)}>
                <div className="flex items-center justify-between">
                  <span className="text-sm font-bold text-ink">{meta.label}</span>
                  <span className={clsx('inline-flex items-center gap-1.5 text-xs font-semibold', style.value)}>
                    <span className={clsx('h-1.5 w-1.5 rounded-full', style.dot)} />
                    {style.label}
                  </span>
                </div>
                <div className={clsx('mt-1.5 text-2xl font-bold tabular-nums', style.value)}>
                  {metric?.display ?? '—'}
                </div>
                <div className="mt-1 text-xs text-ink-3">
                  {meta.full} · good {meta.good}
                </div>
                {metric?.source && metric.source !== 'none' ? (
                  <div className="mt-1.5">
                    <Pill className="bg-surface/70 text-xs text-ink-3 ring-1 ring-line">
                      {metric.source === 'crux' ? 'CrUX field (p75)' : 'Lighthouse lab'}
                    </Pill>
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>

        {/* Secondary metrics */}
        {current ? (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <SmallMetric label="FCP" value={current.metrics.fcp.display ?? '—'} rating={current.metrics.fcp.rating} />
            <SmallMetric label="TTFB" value={current.metrics.ttfb.display ?? '—'} rating={current.metrics.ttfb.rating} />
            <SmallMetric
              label="Performance"
              value={current.performanceScore !== null ? `${current.performanceScore}/100` : '—'}
              rating={current.performanceScore === null ? 'unknown' : current.performanceScore >= 90 ? 'good' : current.performanceScore >= 50 ? 'needs-improvement' : 'poor'}
            />
            <SmallMetric label="Data source" value={current.source === 'live_api' ? 'PSI API v5' : current.source === 'error' ? 'API error' : 'Not configured'} rating="unknown" />
          </div>
        ) : null}

        {/* HTTP fallback */}
        {data?.fallback ? (
          <div className="rounded-lg bg-sunken/40">
            <div className="flex items-center gap-2 border-b border-line-soft px-4 py-2.5">
              <Server className="h-3.5 w-3.5 text-ink-3" aria-hidden />
              <span className="text-xs font-semibold tracking-wide text-ink-3 uppercase">HTTP-level diagnostics</span>
              {!data.apiConfigured ? (
                <Pill className="ml-auto bg-warn-tint text-xs text-warn ring-1 ring-warn/30">baseline fallback</Pill>
              ) : null}
            </div>
            <dl className="grid grid-cols-2 gap-x-4 gap-y-2.5 px-4 py-3 text-[13px] sm:grid-cols-4">
              <DiagItem label="Compression" value={data.fallback.contentEncoding ?? 'none'} ok={data.fallback.compressionEnabled} />
              <DiagItem label="Cache-Control" value={data.fallback.cacheControl ?? 'none'} ok={/max-age|public|immutable/i.test(data.fallback.cacheControl ?? '')} />
              <DiagItem label="HTML size" value={formatBytes(data.fallback.htmlBytes)} />
              <DiagItem label="Server response" value={formatDuration(data.fallback.serverResponseMs)} />
              <DiagItem label="Assets found" value={String(data.fallback.assetCount)} />
              <DiagItem label="Assets measured" value={String(data.fallback.assetRequestsChecked)} />
              <DiagItem label="Total asset weight" value={formatBytes(data.fallback.totalAssetBytes)} />
              <DiagItem label="Large assets" value={String(data.fallback.largeAssets.length)} ok={data.fallback.largeAssets.length === 0} />
            </dl>
            {data.fallback.largeAssets.length > 0 ? (
              <ul className="border-t border-line-soft px-4 py-2.5 text-xs">
                {data.fallback.largeAssets.slice(0, 5).map((a) => (
                  <li key={a.url} className="flex items-center justify-between gap-3 py-0.5">
                    <span className="truncate font-mono text-xs text-ink-3">{a.url}</span>
                    <span className="shrink-0 font-semibold text-warn">{formatBytes(a.bytes)}</span>
                  </li>
                ))}
              </ul>
            ) : null}
          </div>
        ) : null}

        <IssuesTable items={mod.items} label="PageSpeed checks" />
      </div>
    </Card>
  );
}

function SmallMetric({ label, value, rating }: { label: string; value: string; rating: CwvRating }) {
  return (
    <div className="rounded-lg bg-sunken/50 px-3.5 py-2.5">
      <div className="text-[11px] font-medium tracking-wide text-ink-3 uppercase">{label}</div>
      <div className="mt-0.5 flex items-center gap-2">
        <span className="text-base font-semibold tabular-nums text-ink">{value}</span>
        {rating !== 'unknown' ? (
          <span className={clsx('h-1.5 w-1.5 rounded-full', RATING_STYLE[rating].dot)} aria-hidden />
        ) : null}
      </div>
    </div>
  );
}

function DiagItem({ label, value, ok }: { label: string; value: string; ok?: boolean }) {
  return (
    <div className="min-w-0">
      <dt className="text-[11px] font-medium tracking-wide text-ink-3 uppercase">{label}</dt>
      <dd className={clsx('truncate font-medium', ok === false ? 'text-warn' : ok === true ? 'text-success' : 'text-ink')}>
        {value}
      </dd>
    </div>
  );
}

export const PageSpeedSection = memo(PageSpeedSectionBase);
