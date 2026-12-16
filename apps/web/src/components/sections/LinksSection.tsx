'use client';

import { Link2, ExternalLink, Unlink, Tag, ArrowUpRight } from 'lucide-react';
import clsx from 'clsx';
import type { AuditReport } from '@/lib/format';
import { truncate } from '@/lib/format';
import { Card, SectionHeader, DataSourceBadge, Pill } from '@/components/ui/primitives';
import { IssuesTable } from '@/components/ui/IssuesTable';

export function LinksSection({ report }: { report: AuditReport }) {
  const mod = report.modules.links;
  const data = mod.data;

  return (
    <Card id="section-links">
      <SectionHeader
        title="Links"
        subtitle="Broken links, internal/external ratio, anchor text quality and rel attributes"
        icon={<Link2 className="h-4.5 w-4.5" />}
        right={<DataSourceBadge status={mod.dataStatus} />}
      />
      <div className="space-y-5 p-5 sm:p-6">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          <LinkStat label="Total" value={data?.total ?? 0} icon={<Link2 className="h-3.5 w-3.5" />} />
          <LinkStat label="Internal" value={data?.internal ?? 0} tone="good" />
          <LinkStat label="External" value={data?.external ?? 0} tone="info" />
          <LinkStat label="Broken" value={data?.check.broken ?? 0} tone={(data?.check.broken ?? 0) > 0 ? 'bad' : 'good'} />
          <LinkStat label="Generic anchors" value={data?.genericAnchors.length ?? 0} tone={(data?.genericAnchors.length ?? 0) > 0 ? 'warn' : 'good'} />
          <LinkStat label="Nofollow" value={data?.nofollow ?? 0} />
        </div>

        {/* Ratio bar */}
        <div className="rounded-xl border border-slate-200 p-4">
          <div className="mb-2 flex items-center justify-between text-xs">
            <span className="font-semibold text-slate-700">Internal vs external link ratio</span>
            <span className="tabular-nums text-slate-500">
              {Math.round((data?.internalRatio ?? 0) * 100)}% internal · {Math.round((data?.externalRatio ?? 0) * 100)}% external
            </span>
          </div>
          <div className="flex h-2 w-full overflow-hidden rounded-full bg-slate-100">
            <div className="h-full bg-emerald-500 transition-[width] duration-500" style={{ width: `${(data?.internalRatio ?? 0) * 100}%` }} />
            <div className="h-full bg-sky-400 transition-[width] duration-500" style={{ width: `${(data?.externalRatio ?? 0) * 100}%` }} />
          </div>
          <div className="mt-2 flex flex-wrap gap-1.5 text-[11px]">
            <Pill className="bg-slate-100 text-slate-600">nofollow {data?.nofollow ?? 0}</Pill>
            <Pill className="bg-slate-100 text-slate-600">sponsored {data?.sponsored ?? 0}</Pill>
            <Pill className="bg-slate-100 text-slate-600">ugc {data?.ugc ?? 0}</Pill>
            <Pill className="bg-slate-100 text-slate-600">checked {data?.check.checked ?? 0}</Pill>
            {data?.check.truncated ? <Pill className="bg-amber-50 text-amber-700">check truncated</Pill> : null}
          </div>
        </div>

        {/* Broken links */}
        {data?.brokenLinks.length ? (
          <div className="rounded-xl border border-rose-200 bg-rose-50/30">
            <div className="flex items-center gap-2 border-b border-rose-200/60 px-4 py-2.5">
              <Unlink className="h-3.5 w-3.5 text-rose-500" aria-hidden />
              <span className="text-xs font-semibold tracking-wide text-rose-700 uppercase">Broken links ({data.brokenLinks.length})</span>
            </div>
            <div className="scroll-slim max-h-64 overflow-auto">
              <table className="w-full min-w-[520px] text-left text-xs">
                <thead className="sticky top-0 bg-rose-50/90 text-[10px] font-semibold tracking-wide text-rose-600 uppercase backdrop-blur">
                  <tr>
                    <th className="px-4 py-2">URL</th>
                    <th className="px-2 py-2">Anchor</th>
                    <th className="w-16 px-4 py-2 text-right">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-rose-100">
                  {data.brokenLinks.slice(0, 50).map((l, i) => (
                    <tr key={i} className="hover:bg-rose-50/40">
                      <td className="max-w-xs truncate px-4 py-1.5 font-mono text-[11px] text-slate-700">{truncate(l.resolvedUrl ?? l.href, 64)}</td>
                      <td className="max-w-[160px] truncate px-2 py-1.5 text-slate-500">{l.text || '—'}</td>
                      <td className="px-4 py-1.5 text-right font-mono font-semibold text-rose-600">{l.status ?? 'ERR'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        ) : null}

        {/* Generic anchors + rel */}
        <div className="grid gap-4 lg:grid-cols-2">
          <div className="rounded-xl border border-slate-200 p-4">
            <div className="mb-2 flex items-center gap-2 text-[11px] font-semibold tracking-wide text-slate-500 uppercase">
              <Tag className="h-3.5 w-3.5" aria-hidden /> Generic anchor text
            </div>
            {data?.genericAnchors.length ? (
              <ul className="space-y-1 text-xs">
                {data.genericAnchors.slice(0, 8).map((a, i) => (
                  <li key={i} className="flex items-center gap-2">
                    <span className="rounded bg-amber-50 px-1.5 py-0.5 font-medium text-amber-700">“{a.text || '(empty)'}”</span>
                    <span className="truncate font-mono text-[11px] text-slate-500">{truncate(a.href, 44)}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-emerald-600">All anchors are descriptive.</p>
            )}
          </div>

          <div className="rounded-xl border border-slate-200 p-4">
            <div className="mb-2 flex items-center gap-2 text-[11px] font-semibold tracking-wide text-slate-500 uppercase">
              <ArrowUpRight className="h-3.5 w-3.5" aria-hidden /> External domains linked
            </div>
            {data?.externalDomains.length ? (
              <ul className="space-y-1 text-xs">
                {data.externalDomains.slice(0, 8).map((d) => (
                  <li key={d.domain} className="flex items-center justify-between gap-2">
                    <span className="truncate font-mono text-[11px] text-slate-600">{d.domain}</span>
                    <span className="shrink-0 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600">{d.count}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-slate-500">No external links.</p>
            )}
          </div>
        </div>

        <IssuesTable items={mod.items} />
      </div>
    </Card>
  );
}

function LinkStat({
  label,
  value,
  icon,
  tone = 'neutral',
}: {
  label: string;
  value: number;
  icon?: React.ReactNode;
  tone?: 'neutral' | 'good' | 'warn' | 'bad' | 'info';
}) {
  const toneClass =
    tone === 'good'
      ? 'text-emerald-600'
      : tone === 'warn'
        ? 'text-amber-600'
        : tone === 'bad'
          ? 'text-rose-600'
          : tone === 'info'
            ? 'text-sky-600'
            : 'text-slate-900';
  return (
    <div className="rounded-xl border border-slate-200 bg-white px-3.5 py-2.5">
      <div className="flex items-center gap-1.5 text-[11px] font-medium tracking-wide text-slate-500 uppercase">
        {icon}
        {label}
      </div>
      <div className={clsx('mt-0.5 text-xl font-semibold tabular-nums', toneClass)}>{value}</div>
    </div>
  );
}
