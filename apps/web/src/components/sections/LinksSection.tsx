'use client';

import { memo } from 'react';
import { Link2, ExternalLink, Unlink, Tag, ArrowUpRight } from 'lucide-react';
import clsx from 'clsx';
import type { AuditReport } from '@/lib/format';
import { truncate } from '@/lib/format';
import { Card, SectionHeader, DataSourceBadge, Pill } from '@/components/ui/primitives';
import { IssuesTable } from '@/components/ui/IssuesTable';

function LinksSectionBase({ report }: { report: AuditReport }) {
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
        <div className="rounded-lg bg-sunken/50 p-4">
          <div className="mb-2 flex items-center justify-between text-xs">
            <span className="font-semibold text-ink-2">Internal vs external link ratio</span>
            <span className="tabular-nums text-ink-3">
              {Math.round((data?.internalRatio ?? 0) * 100)}% internal · {Math.round((data?.externalRatio ?? 0) * 100)}% external
            </span>
          </div>
          <div className="flex h-2 w-full overflow-hidden rounded-full bg-sunken">
            <div
              className="h-full origin-left bg-success-fill transition-transform duration-500"
              style={{ transform: `scaleX(${data?.internalRatio ?? 0})` }}
            />
            <div
              className="h-full origin-left bg-info-fill transition-transform duration-500"
              style={{ transform: `scaleX(${data?.externalRatio ?? 0})` }}
            />
          </div>
          <div className="mt-2 flex flex-wrap gap-1.5 text-xs">
            <Pill className="bg-sunken text-ink-2">nofollow {data?.nofollow ?? 0}</Pill>
            <Pill className="bg-sunken text-ink-2">sponsored {data?.sponsored ?? 0}</Pill>
            <Pill className="bg-sunken text-ink-2">ugc {data?.ugc ?? 0}</Pill>
            <Pill className="bg-sunken text-ink-2">checked {data?.check.checked ?? 0}</Pill>
            {data?.check.truncated ? <Pill className="bg-warn-tint text-warn">check truncated</Pill> : null}
          </div>
        </div>

        {/* Broken links */}
        {data?.brokenLinks.length ? (
          <div className="rounded-lg bg-danger-tint/50">
            <div className="flex items-center gap-2 border-b border-danger/20 px-4 py-2.5">
              <Unlink className="h-3.5 w-3.5 text-danger" aria-hidden />
              <span className="text-xs font-semibold tracking-wide text-danger uppercase">Broken links ({data.brokenLinks.length})</span>
            </div>
            <div className="scroll-slim max-h-64 overflow-auto" tabIndex={0} role="region" aria-label="Broken links">
              <table className="w-full min-w-[520px] text-left text-xs">
                <thead className="sticky top-0 bg-danger-tint/90 text-[11px] font-semibold tracking-wide text-danger uppercase backdrop-blur">
                  <tr>
                    <th className="px-4 py-2">URL</th>
                    <th className="px-2 py-2">Anchor</th>
                    <th className="w-16 px-4 py-2 text-right">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-danger/20">
                  {data.brokenLinks.slice(0, 50).map((l, i) => (
                    <tr key={i} className="hover:bg-danger-tint/50">
                      <td className="max-w-xs truncate px-4 py-1.5 font-mono text-xs text-ink-2">{truncate(l.resolvedUrl ?? l.href, 64)}</td>
                      <td className="max-w-[160px] truncate px-2 py-1.5 text-ink-3">{l.text || '—'}</td>
                      <td className="px-4 py-1.5 text-right font-mono font-semibold text-danger">{l.status ?? 'ERR'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        ) : null}

        {/* Generic anchors + rel */}
        <div className="grid gap-4 lg:grid-cols-2">
          <div className="rounded-lg bg-sunken/50 p-4">
            <div className="mb-2 flex items-center gap-2 text-[11px] font-semibold tracking-wide text-ink-3 uppercase">
              <Tag className="h-3.5 w-3.5" aria-hidden /> Generic anchor text
            </div>
            {data?.genericAnchors.length ? (
              <ul className="space-y-1 text-xs">
                {data.genericAnchors.slice(0, 8).map((a, i) => (
                  <li key={i} className="flex items-center gap-2">
                    <span className="rounded bg-warn-tint px-2 py-1 font-medium text-warn">“{a.text || '(empty)'}”</span>
                    <span className="truncate font-mono text-xs text-ink-3">{truncate(a.href, 44)}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-success">All anchors are descriptive.</p>
            )}
          </div>

          <div className="rounded-lg bg-sunken/50 p-4">
            <div className="mb-2 flex items-center gap-2 text-[11px] font-semibold tracking-wide text-ink-3 uppercase">
              <ArrowUpRight className="h-3.5 w-3.5" aria-hidden /> External domains linked
            </div>
            {data?.externalDomains.length ? (
              <ul className="space-y-1 text-xs">
                {data.externalDomains.slice(0, 8).map((d) => (
                  <li key={d.domain} className="flex items-center justify-between gap-2">
                    <span className="truncate font-mono text-xs text-ink-2">{d.domain}</span>
                    <span className="shrink-0 rounded bg-sunken px-1.5 py-0.5 text-xs font-semibold text-ink-2">{d.count}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-ink-3">No external links.</p>
            )}
          </div>
        </div>

        <IssuesTable items={mod.items} label="Links checks" />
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
      ? 'text-success'
      : tone === 'warn'
        ? 'text-warn'
        : tone === 'bad'
          ? 'text-danger'
          : tone === 'info'
            ? 'text-info'
            : 'text-ink';
  return (
    <div className="rounded-lg bg-sunken/50 px-3.5 py-2.5">
      <div className="flex items-center gap-1.5 text-[11px] font-medium tracking-wide text-ink-3 uppercase">
        {icon}
        {label}
      </div>
      <div className={clsx('mt-0.5 text-xl font-semibold tabular-nums', toneClass)}>{value}</div>
    </div>
  );
}

export const LinksSection = memo(LinksSectionBase);
