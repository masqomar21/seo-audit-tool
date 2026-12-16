'use client';

import { Cpu, Code2, Server, Cloud, BarChart3, Tags } from 'lucide-react';
import type { AuditReport } from '@/lib/format';
import { Card, SectionHeader, DataSourceBadge, Pill } from '@/components/ui/primitives';
import { IssuesTable } from '@/components/ui/IssuesTable';

const CATEGORY_META: Record<string, { label: string; icon: React.ReactNode; color: string }> = {
  cms: { label: 'CMS', icon: <Code2 className="h-3.5 w-3.5" />, color: 'bg-violet-50 text-violet-700 ring-violet-200' },
  framework: { label: 'Framework', icon: <Cpu className="h-3.5 w-3.5" />, color: 'bg-sky-50 text-sky-700 ring-sky-200' },
  library: { label: 'Library', icon: <Cpu className="h-3.5 w-3.5" />, color: 'bg-sky-50 text-sky-700 ring-sky-200' },
  server: { label: 'Server', icon: <Server className="h-3.5 w-3.5" />, color: 'bg-slate-100 text-slate-700 ring-slate-200' },
  hosting: { label: 'Hosting', icon: <Cloud className="h-3.5 w-3.5" />, color: 'bg-indigo-50 text-indigo-700 ring-indigo-200' },
  cdn: { label: 'CDN', icon: <Cloud className="h-3.5 w-3.5" />, color: 'bg-cyan-50 text-cyan-700 ring-cyan-200' },
  analytics: { label: 'Analytics', icon: <BarChart3 className="h-3.5 w-3.5" />, color: 'bg-emerald-50 text-emerald-700 ring-emerald-200' },
  tagManager: { label: 'Tag Manager', icon: <Tags className="h-3.5 w-3.5" />, color: 'bg-emerald-50 text-emerald-700 ring-emerald-200' },
  ecommerce: { label: 'E-commerce', icon: <Tags className="h-3.5 w-3.5" />, color: 'bg-amber-50 text-amber-700 ring-amber-200' },
  other: { label: 'Other', icon: <Cpu className="h-3.5 w-3.5" />, color: 'bg-slate-100 text-slate-600 ring-slate-200' },
};

export function TechnologySection({ report }: { report: AuditReport }) {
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
                  <span className="rounded bg-white/60 px-1 text-[9px] font-bold tracking-wide uppercase opacity-70">
                    {d.confidence}
                  </span>
                </span>
              );
            })}
          </div>
        ) : (
          <p className="text-sm text-slate-500">No technology signatures detected.</p>
        )}

        <div className="grid gap-4 lg:grid-cols-2">
          <div className="min-w-0 rounded-xl border border-slate-200 p-4">
            <div className="mb-2 text-[11px] font-semibold tracking-wide text-slate-500 uppercase">Response headers</div>
            <dl className="space-y-1 text-xs">
              {data &&
                Object.entries(data.headers)
                  .filter(([, v]) => v !== null)
                  .map(([k, v]) => (
                    <div key={k} className="flex items-start gap-2">
                      <dt className="w-36 shrink-0 truncate font-mono text-[11px] text-slate-400">{k}</dt>
                      <dd className="min-w-0 flex-1 truncate font-mono text-[11px] text-slate-700">{v}</dd>
                    </div>
                  ))}
            </dl>
            {data && Object.values(data.headers).every((v) => v === null) ? (
              <p className="text-xs text-slate-500">No notable headers.</p>
            ) : null}
          </div>

          <div className="min-w-0 rounded-xl border border-slate-200 p-4">
            <div className="mb-2 text-[11px] font-semibold tracking-wide text-slate-500 uppercase">Meta & cookies</div>
            <dl className="space-y-1.5 text-xs">
              <div className="flex items-start gap-2">
                <dt className="w-24 shrink-0 text-slate-400">Generator</dt>
                <dd className="min-w-0 flex-1 truncate font-mono text-[11px] text-slate-700">{data?.generator ?? '—'}</dd>
              </div>
              <div className="flex items-start gap-2">
                <dt className="w-24 shrink-0 text-slate-400">X-Powered-By</dt>
                <dd className="min-w-0 flex-1 truncate font-mono text-[11px] text-slate-700">{data?.poweredBy ?? '—'}</dd>
              </div>
              <div className="flex items-start gap-2">
                <dt className="w-24 shrink-0 text-slate-400">Cookies</dt>
                <dd className="flex min-w-0 flex-1 flex-wrap gap-1">
                  {data?.cookies.length ? (
                    data.cookies.slice(0, 8).map((c) => (
                      <Pill key={c} className="bg-slate-100 text-[10px] text-slate-600">{c}</Pill>
                    ))
                  ) : (
                    <span className="text-slate-500">none set on this response</span>
                  )}
                </dd>
              </div>
            </dl>
          </div>
        </div>

        <IssuesTable items={mod.items} />
      </div>
    </Card>
  );
}
