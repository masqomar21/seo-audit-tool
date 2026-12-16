'use client';

import { memo } from 'react';
import { Cpu, Code2, Server, Cloud, BarChart3, Tags } from 'lucide-react';
import type { AuditReport } from '@/lib/format';
import { Card, SectionHeader, DataSourceBadge, Pill } from '@/components/ui/primitives';
import { IssuesTable } from '@/components/ui/IssuesTable';

const CATEGORY_META: Record<string, { label: string; icon: React.ReactNode; color: string }> = {
  cms: { label: 'CMS', icon: <Code2 className="h-3.5 w-3.5" />, color: 'bg-accent-tint text-accent-ink ring-accent/25' },
  framework: { label: 'Framework', icon: <Cpu className="h-3.5 w-3.5" />, color: 'bg-info-tint text-info ring-info/30' },
  library: { label: 'Library', icon: <Cpu className="h-3.5 w-3.5" />, color: 'bg-info-tint text-info ring-info/30' },
  server: { label: 'Server', icon: <Server className="h-3.5 w-3.5" />, color: 'bg-sunken text-ink-2 ring-line' },
  hosting: { label: 'Hosting', icon: <Cloud className="h-3.5 w-3.5" />, color: 'bg-accent-tint text-accent-ink ring-accent/25' },
  cdn: { label: 'CDN', icon: <Cloud className="h-3.5 w-3.5" />, color: 'bg-info-tint text-info ring-info/30' },
  analytics: { label: 'Analytics', icon: <BarChart3 className="h-3.5 w-3.5" />, color: 'bg-success-tint text-success ring-success/30' },
  tagManager: { label: 'Tag Manager', icon: <Tags className="h-3.5 w-3.5" />, color: 'bg-success-tint text-success ring-success/30' },
  ecommerce: { label: 'E-commerce', icon: <Tags className="h-3.5 w-3.5" />, color: 'bg-warn-tint text-warn ring-warn/30' },
  other: { label: 'Other', icon: <Cpu className="h-3.5 w-3.5" />, color: 'bg-sunken text-ink-2 ring-line' },
};

function TechnologySectionBase({ report }: { report: AuditReport }) {
  const mod = report.modules.technology;
  const data = mod.data;

  return (
    <Card id="section-technology">
      <SectionHeader
        title="Technology"
        subtitle="Stack detected from headers, cookies, meta generator and asset URLs"
        icon={<Cpu className="h-4.5 w-4.5" />}
        right={<DataSourceBadge status={mod.dataStatus} />}
      />
      <div className="space-y-5 p-5 sm:p-6">
        {data && data.detections.length > 0 ? (
          <div className="flex flex-wrap gap-2">
            {data.detections.map((d) => {
              const meta = CATEGORY_META[d.category] ?? CATEGORY_META.other!;
              return (
                <span
                  key={`${d.name}-${d.category}`}
                  title={`${d.evidence}`}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium ring-1 ${meta.color}`}
                >
                  {meta.icon}
                  {d.name}
                  <span className="rounded bg-surface/70 px-1 text-[11px] font-bold tracking-wide uppercase text-ink-2">
                    {d.confidence}
                  </span>
                </span>
              );
            })}
          </div>
        ) : (
          <p className="text-sm text-ink-3">No technology signatures detected.</p>
        )}

        <div className="grid gap-4 lg:grid-cols-2">
          <div className="min-w-0 rounded-lg bg-sunken/50 p-4">
            <div className="mb-2 text-[11px] font-semibold tracking-wide text-ink-3 uppercase">Response headers</div>
            <dl className="space-y-1 text-xs">
              {data &&
                Object.entries(data.headers)
                  .filter(([, v]) => v !== null)
                  .map(([k, v]) => (
                    <div key={k} className="flex items-start gap-2">
                      <dt className="w-36 shrink-0 truncate font-mono text-xs text-ink-3">{k}</dt>
                      <dd className="min-w-0 flex-1 truncate font-mono text-xs text-ink-2">{v}</dd>
                    </div>
                  ))}
            </dl>
            {data && Object.values(data.headers).every((v) => v === null) ? (
              <p className="text-xs text-ink-3">No notable headers.</p>
            ) : null}
          </div>

          <div className="min-w-0 rounded-lg bg-sunken/50 p-4">
            <div className="mb-2 text-[11px] font-semibold tracking-wide text-ink-3 uppercase">Meta & cookies</div>
            <dl className="space-y-1.5 text-xs">
              <div className="flex items-start gap-2">
                <dt className="w-24 shrink-0 text-ink-3">Generator</dt>
                <dd className="min-w-0 flex-1 truncate font-mono text-xs text-ink-2">{data?.generator ?? '—'}</dd>
              </div>
              <div className="flex items-start gap-2">
                <dt className="w-24 shrink-0 text-ink-3">X-Powered-By</dt>
                <dd className="min-w-0 flex-1 truncate font-mono text-xs text-ink-2">{data?.poweredBy ?? '—'}</dd>
              </div>
              <div className="flex items-start gap-2">
                <dt className="w-24 shrink-0 text-ink-3">Cookies</dt>
                <dd className="flex min-w-0 flex-1 flex-wrap gap-1">
                  {data?.cookies.length ? (
                    data.cookies.slice(0, 8).map((c) => (
                      <Pill key={c} className="bg-sunken text-xs text-ink-2">{c}</Pill>
                    ))
                  ) : (
                    <span className="text-ink-3">none set on this response</span>
                  )}
                </dd>
              </div>
            </dl>
          </div>
        </div>

        <IssuesTable items={mod.items} label="Technology checks" />
      </div>
    </Card>
  );
}

export const TechnologySection = memo(TechnologySectionBase);
