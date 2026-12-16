'use client';

import { memo } from 'react';
import { Layers, Network, FileJson, BarChart2, Compass, CheckCircle2, XCircle } from 'lucide-react';
import clsx from 'clsx';
import type { AuditReport } from '@/lib/format';
import { Card, SectionHeader, DataSourceBadge, Pill } from '@/components/ui/primitives';
import { IssuesTable } from '@/components/ui/IssuesTable';

const PREFERRED_TYPES = ['Article', 'BreadcrumbList', 'FAQPage', 'Product', 'WebSite'];

function SeoStrategySectionBase({ report }: { report: AuditReport }) {
  const mod = report.modules.seoStrategy;
  const data = mod.data;

  return (
    <Card id="section-seoStrategy">
      <SectionHeader
        title="SEO Strategy"
        subtitle="Rich-result schema coverage, internal linking, breadcrumbs and text-to-HTML ratio"
        icon={<Compass className="h-4.5 w-4.5" />}
        right={<DataSourceBadge status={mod.dataStatus} />}
      />
      <div className="space-y-5 p-5 sm:p-6">
        {/* Schema coverage */}
        <div className="rounded-lg bg-sunken/50 p-4">
          <div className="mb-2.5 flex items-center gap-2">
            <FileJson className="h-3.5 w-3.5 text-ink-3" aria-hidden />
            <span className="text-[11px] font-semibold tracking-wide text-ink-3 uppercase">Rich-result schema coverage</span>
            <Pill className="ml-auto bg-sunken text-ink-2">
              {data?.schema.valid ?? 0} valid · {data?.schema.invalid ?? 0} invalid
            </Pill>
          </div>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
            {PREFERRED_TYPES.map((type) => {
              const present = data?.schema.types.includes(type) ?? false;
              return (
                <div
                  key={type}
                  className={clsx(
                    'flex items-center gap-1.5 rounded-lg border px-2.5 py-2 text-xs font-medium',
                    present ? 'border-success/30 bg-success-tint/60 text-success' : 'border-line bg-sunken/50 text-ink-3',
                  )}
                >
                  {present ? <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden /> : <XCircle className="h-3.5 w-3.5 shrink-0" aria-hidden />}
                  <span className="truncate">{type}</span>
                </div>
              );
            })}
          </div>
          {data?.schema.types.length ? (
            <div className="mt-2.5 flex flex-wrap gap-1.5">
              {data.schema.types.map((t) => (
                <Pill key={t} className="bg-sunken text-ink-2">{t}</Pill>
              ))}
            </div>
          ) : null}
        </div>

        {/* Metrics grid */}
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <MetricTile
            icon={<Network className="h-3.5 w-3.5" />}
            label="Internal links"
            value={String(data?.internalLinking.internalLinks ?? 0)}
            hint={`${data?.internalLinking.externalLinks ?? 0} external`}
          />
          <MetricTile
            icon={<Layers className="h-3.5 w-3.5" />}
            label="Breadcrumbs"
            value={data?.internalLinking.hasBreadcrumbNav ? 'Present' : 'Missing'}
            hint={data?.internalLinking.hasBreadcrumbSchema ? 'BreadcrumbList schema ✓' : 'No BreadcrumbList schema'}
            ok={Boolean(data?.internalLinking.hasBreadcrumbNav && data?.internalLinking.hasBreadcrumbSchema)}
          />
          <MetricTile
            icon={<BarChart2 className="h-3.5 w-3.5" />}
            label="Text-to-HTML ratio"
            value={`${((data?.textToHtmlRatio ?? 0) * 100).toFixed(1)}%`}
            hint="min 8%"
            ok={(data?.textToHtmlRatio ?? 0) >= 0.08}
          />
          <MetricTile
            icon={<Compass className="h-3.5 w-3.5" />}
            label="Link density"
            value={`${((data?.internalLinking.linkDensity ?? 0) * 100).toFixed(1)}%`}
            hint="links per 100 words"
          />
        </div>

        {/* Content depth */}
        {data?.contentDepth ? (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <DepthItem label="Words" value={data.contentDepth.wordCount} />
            <DepthItem label="Headings" value={data.contentDepth.headingCount} />
            <DepthItem label="Paragraphs" value={data.contentDepth.paragraphCount} />
            <DepthItem label="Media elements" value={data.contentDepth.mediaCount} />
          </div>
        ) : null}

        <IssuesTable items={mod.items} label="SEO strategy checks" />
      </div>
    </Card>
  );
}

function MetricTile({
  icon,
  label,
  value,
  hint,
  ok,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
  hint?: string;
  ok?: boolean;
}) {
  return (
    <div className="rounded-lg bg-sunken/50 px-3.5 py-2.5">
      <div className="flex items-center gap-1.5 text-[11px] font-medium tracking-wide text-ink-3 uppercase">
        {icon}
        {label}
      </div>
      <div className={clsx('mt-0.5 text-lg font-semibold', ok === false ? 'text-warn' : 'text-ink')}>{value}</div>
      {hint ? <div className="mt-0.5 truncate text-xs text-ink-3">{hint}</div> : null}
    </div>
  );
}

function DepthItem({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-lg bg-sunken px-3 py-2 text-center">
      <div className="text-lg font-semibold tabular-nums text-ink">{value}</div>
      <div className="text-[11px] font-medium tracking-wide text-ink-3 uppercase">{label}</div>
    </div>
  );
}

export const SeoStrategySection = memo(SeoStrategySectionBase);
