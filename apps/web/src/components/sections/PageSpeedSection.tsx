'use client';

import { useState } from 'react';
import { Gauge, Monitor, Smartphone, Info, Zap, Server } from 'lucide-react';
import clsx from 'clsx';
import type { AuditReport, CwvRating, MetricValue } from '@/lib/format';
import { formatBytes, formatDuration } from '@/lib/format';
import { Card, SectionHeader, DataSourceBadge, Pill } from '@/components/ui/primitives';
import { IssuesTable } from '@/components/ui/IssuesTable';

const RATING_STYLE: Record<CwvRating, { label: string; card: string; value: string; dot: string }> = {
  good: { label: 'Good', card: 'border-emerald-200 bg-emerald-50/50', value: 'text-emerald-600', dot: 'bg-emerald-500' },
  'needs-improvement': { label: 'Needs Improvement', card: 'border-amber-200 bg-amber-50/50', value: 'text-amber-600', dot: 'bg-amber-400' },
  poor: { label: 'Poor', card: 'border-rose-200 bg-rose-50/50', value: 'text-rose-600', dot: 'bg-rose-500' },
  unknown: { label: 'No data', card: 'border-slate-200 bg-slate-50', value: 'text-slate-400', dot: 'bg-slate-300' },
};

const METRIC_META = [
  { key: 'lcp', label: 'LCP', full: 'Largest Contentful Paint', good: '≤ 2.5 s' },
  { key: 'inp', label: 'INP', full: 'Interaction to Next Paint', good: '≤ 200 ms' },
  { key: 'cls', label: 'CLS', full: 'Cumulative Layout Shift', good: '< 0.1' },
] as const;

export function PageSpeedSection({ report }: { report: AuditReport }) {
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
          <div className="flex items-start gap-3 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-600">
            <Info className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" aria-hidden />
            <div>
              <p className="font-medium text-slate-800">Core Web Vitals are not configured</p>
              <p className="mt-0.5 text-[13px] leading-relaxed">
                Set <code className="rounded bg-white px-1 py-0.5 font-mono text-xs ring-1 ring-slate-200">PAGESPEED_API_KEY</code> to
                measure LCP, INP and CLS via Google PageSpeed Insights (CrUX field + Lighthouse lab data). The module is
                excluded from the overall score until it can measure real data.
              </p>
            </div>
          </div>
        ) : null}

        {/* Strategy toggle */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5" role="tablist" aria-label="Device strategy">
            {(['mobile', 'desktop'] as const).map((s) => {
              const active = strategy === s;
              return (
                <button
                  key={s}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setStrategy(s)}
                  className={clsx(
                    'inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium transition-colors',
                    active ? 'bg-white text-slate-900 shadow-sm ring-1 ring-slate-200' : 'text-slate-500 hover:text-slate-700',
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
              <span className="text-xs font-medium text-slate-500">Performance score</span>
              <span
                className={clsx(
                  'rounded-lg px-2.5 py-1 text-sm font-bold tabular-nums ring-1',
                  current.performanceScore >= 90
                    ? 'bg-emerald-50 text-emerald-700 ring-emerald-200'
                    : current.performanceScore >= 50
                      ? 'bg-amber-50 text-amber-700 ring-amber-200'
                      : 'bg-rose-50 text-rose-700 ring-rose-200',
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
              <div key={meta.key} className={clsx('rounded-xl border px-4 py-3.5', style.card)}>
                <div className="flex items-center justify-between">
                  <span className="text-sm font-bold text-slate-900">{meta.label}</span>
                  <span className={clsx('inline-flex items-center gap-1.5 text-[11px] font-semibold', style.value)}>
                    <span className={clsx('h-1.5 w-1.5 rounded-full', style.dot)} />
                    {style.label}
                  </span>
                </div>
                <div className={clsx('mt-1.5 text-2xl font-bold tabular-nums', style.value)}>
                  {metric?.display ?? '—'}
                </div>
                <div className="mt-1 text-[11px] text-slate-500">
                  {meta.full} · good {meta.good}
                </div>
                {metric?.source && metric.source !== 'none' ? (
                  <div className="mt-1.5">
                    <Pill className="bg-white/70 text-[10px] text-slate-500 ring-1 ring-slate-200">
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
          <div className="rounded-xl border border-slate-200">
            <div className="flex items-center gap-2 border-b border-slate-100 px-4 py-2.5">
              <Server className="h-3.5 w-3.5 text-slate-400" aria-hidden />
              <span className="text-xs font-semibold tracking-wide text-slate-500 uppercase">HTTP-level diagnostics</span>
              {!data.apiConfigured ? (
                <Pill className="ml-auto bg-amber-50 text-[10px] text-amber-700 ring-1 ring-amber-200">baseline fallback</Pill>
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
              <ul className="border-t border-slate-100 px-4 py-2.5 text-xs">
                {data.fallback.largeAssets.slice(0, 5).map((a) => (
                  <li key={a.url} className="flex items-center justify-between gap-3 py-0.5">
                    <span className="truncate font-mono text-[11px] text-slate-500">{a.url}</span>
                    <span className="shrink-0 font-semibold text-amber-600">{formatBytes(a.bytes)}</span>
                  </li>
                ))}
              </ul>
            ) : null}
          </div>
        ) : null}

        <IssuesTable items={mod.items} />
      </div>
    </Card>
  );
}

function SmallMetric({ label, value, rating }: { label: string; value: string; rating: CwvRating }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white px-3.5 py-2.5">
      <div className="text-[11px] font-medium tracking-wide text-slate-500 uppercase">{label}</div>
      <div className="mt-0.5 flex items-center gap-2">
        <span className="text-base font-semibold tabular-nums text-slate-900">{value}</span>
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
      <dt className="text-[11px] font-medium tracking-wide text-slate-500 uppercase">{label}</dt>
      <dd className={clsx('truncate font-medium', ok === false ? 'text-amber-600' : ok === true ? 'text-emerald-600' : 'text-slate-800')}>
        {value}
      </dd>
    </div>
  );
}
