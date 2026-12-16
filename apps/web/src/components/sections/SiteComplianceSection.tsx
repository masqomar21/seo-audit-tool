'use client';

import { ShieldCheck, Globe, FileText, Route, AlertTriangle, Lock, SearchX, Bot } from 'lucide-react';
import clsx from 'clsx';
import type { AuditReport } from '@/lib/format';
import { truncate } from '@/lib/format';
import { Card, SectionHeader, DataSourceBadge, Pill } from '@/components/ui/primitives';
import { IssuesTable } from '@/components/ui/IssuesTable';

export function SiteComplianceSection({ report }: { report: AuditReport }) {
  const mod = report.modules.siteCompliance;
  const data = mod.data;

  return (
    <Card id="section-siteCompliance">
      <SectionHeader
        title="Site Compliance"
        subtitle="HTTPS, redirect chain, robots.txt, XML sitemap, indexability and mixed content"
        icon={<ShieldCheck className="h-4.5 w-4.5" />}
        right={<DataSourceBadge status={mod.dataStatus} />}
      />
      <div className="space-y-5 p-5 sm:p-6">
        {/* Status strip */}
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <ComplianceTile
            icon={<Lock className="h-4 w-4" />}
            label="HTTPS"
            value={data?.https ? 'Active' : 'Inactive'}
            ok={Boolean(data?.https)}
          />
          <ComplianceTile
            icon={<Route className="h-4 w-4" />}
            label="Redirect hops"
            value={String(data?.redirectChain.totalHops ?? 0)}
            ok={(data?.redirectChain.totalHops ?? 0) <= 2}
          />
          <ComplianceTile
            icon={<FileText className="h-4 w-4" />}
            label="robots.txt"
            value={data?.robotsTxt.exists ? `HTTP ${data.robotsTxt.status}` : 'Missing'}
            ok={Boolean(data?.robotsTxt.exists)}
          />
          <ComplianceTile
            icon={<Globe className="h-4 w-4" />}
            label="Sitemap URLs"
            value={data?.sitemap.exists ? String(data.sitemap.urlCount) : 'Missing'}
            ok={Boolean(data?.sitemap.exists && data.sitemap.urlCount > 0)}
          />
        </div>

        {/* Redirect chain */}
        {data && data.redirectChain.chain.length > 1 ? (
          <div className="rounded-xl border border-slate-200 p-4">
            <div className="mb-2 flex items-center gap-2 text-[11px] font-semibold tracking-wide text-slate-500 uppercase">
              <Route className="h-3.5 w-3.5" aria-hidden /> Redirect chain
            </div>
            <ol className="space-y-1.5 text-xs">
              {data.redirectChain.hops.map((hop, i) => (
                <li key={i} className="flex items-center gap-2">
                  <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] font-bold text-slate-600">
                    {hop.status}
                  </span>
                  <span className="truncate font-mono text-[11px] text-slate-600">{truncate(hop.url, 70)}</span>
                  <span className="text-slate-400">→</span>
                  <span className="truncate font-mono text-[11px] text-slate-600">{truncate(hop.location, 70)}</span>
                </li>
              ))}
              <li className="flex items-center gap-2">
                <span className="rounded bg-emerald-100 px-1.5 py-0.5 font-mono text-[10px] font-bold text-emerald-700">
                  {data.redirectChain.finalStatus ?? 200}
                </span>
                <span className="truncate font-mono text-[11px] font-semibold text-slate-800">
                  {truncate(data.redirectChain.finalUrl, 80)}
                </span>
              </li>
            </ol>
          </div>
        ) : null}

        <div className="grid gap-4 lg:grid-cols-2">
          {/* robots.txt */}
          <div className="rounded-xl border border-slate-200 p-4">
            <div className="mb-2 flex items-center gap-2">
              <Bot className="h-3.5 w-3.5 text-slate-400" aria-hidden />
              <span className="text-[11px] font-semibold tracking-wide text-slate-500 uppercase">robots.txt</span>
              <span className="ml-auto font-mono text-[10px] text-slate-400">{truncate(data?.robotsTxt.url, 36)}</span>
            </div>
            {data?.robotsTxt.exists ? (
              <>
                <div className="flex flex-wrap gap-1.5">
                  <Pill className={data.robotsTxt.wildcardPresent ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700'}>
                    * {data.robotsTxt.wildcardPresent ? 'present' : 'missing'}
                  </Pill>
                  <Pill className={data.robotsTxt.googlebotPresent ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700'}>
                    Googlebot {data.robotsTxt.googlebotPresent ? 'present' : 'missing'}
                  </Pill>
                  <Pill className="bg-slate-100 text-slate-600">{data.robotsTxt.groups.length} group(s)</Pill>
                  <Pill className="bg-slate-100 text-slate-600">{data.robotsTxt.sitemaps.length} sitemap ref(s)</Pill>
                </div>
                <div className="mt-3">
                  <div className="text-[10px] font-semibold tracking-wide text-slate-400 uppercase">AI crawler rules</div>
                  <ul className="mt-1.5 space-y-1 text-xs">
                    {data.robotsTxt.aiBotRules.map((bot) => (
                      <li key={bot.bot} className="flex items-center justify-between gap-2">
                        <span className="font-mono text-[11px] text-slate-600">{bot.bot}</span>
                        <span
                          className={clsx(
                            'rounded px-1.5 py-0.5 text-[10px] font-semibold',
                            !bot.present
                              ? 'bg-slate-100 text-slate-500'
                              : bot.disallowAll
                                ? 'bg-rose-50 text-rose-700'
                                : 'bg-emerald-50 text-emerald-700',
                          )}
                        >
                          {!bot.present ? 'not mentioned' : bot.disallowAll ? 'disallow /' : bot.allowAll ? 'allow all' : 'custom rules'}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              </>
            ) : (
              <p className="text-sm text-slate-500">No robots.txt found.</p>
            )}
          </div>

          {/* Sitemap */}
          <div className="rounded-xl border border-slate-200 p-4">
            <div className="mb-2 flex items-center gap-2">
              <FileText className="h-3.5 w-3.5 text-slate-400" aria-hidden />
              <span className="text-[11px] font-semibold tracking-wide text-slate-500 uppercase">XML sitemap</span>
              <span className="ml-auto font-mono text-[10px] text-slate-400">{truncate(data?.sitemap.url, 36)}</span>
            </div>
            {data?.sitemap.exists ? (
              <>
                <div className="flex flex-wrap gap-1.5">
                  <Pill className="bg-slate-100 text-slate-600">{data.sitemap.isIndex ? 'sitemap index' : 'urlset'}</Pill>
                  <Pill className="bg-slate-100 text-slate-600">{data.sitemap.urlCount} URL(s)</Pill>
                  {data.sitemap.childSitemaps.length > 0 ? (
                    <Pill className="bg-slate-100 text-slate-600">{data.sitemap.childSitemaps.length} child sitemap(s)</Pill>
                  ) : null}
                  {data.sitemap.invalidXml ? <Pill className="bg-rose-50 text-rose-700">invalid XML</Pill> : null}
                </div>
                {data.sitemap.sample.length > 0 ? (
                  <div className="mt-3">
                    <div className="text-[10px] font-semibold tracking-wide text-slate-400 uppercase">Sampled URLs</div>
                    <ul className="mt-1.5 space-y-1 text-xs">
                      {data.sitemap.sample.map((s) => (
                        <li key={s.loc} className="flex items-center justify-between gap-2">
                          <span className="truncate font-mono text-[11px] text-slate-600">{truncate(s.loc, 48)}</span>
                          {s.status ? (
                            <span
                              className={clsx(
                                'shrink-0 rounded px-1.5 py-0.5 font-mono text-[10px] font-semibold',
                                s.status >= 200 && s.status < 300 ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700',
                              )}
                            >
                              {s.status}
                            </span>
                          ) : null}
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null}
              </>
            ) : (
              <p className="text-sm text-slate-500">No valid sitemap found.</p>
            )}
          </div>
        </div>

        {/* Mixed content + security headers */}
        <div className="grid gap-4 lg:grid-cols-2">
          <div className="rounded-xl border border-slate-200 p-4">
            <div className="mb-2 flex items-center gap-2 text-[11px] font-semibold tracking-wide text-slate-500 uppercase">
              <AlertTriangle className="h-3.5 w-3.5" aria-hidden /> Mixed content
            </div>
            {data?.mixedContent.length ? (
              <ul className="space-y-1 text-xs">
                {data.mixedContent.slice(0, 8).map((m, i) => (
                  <li key={i} className="flex items-start gap-2">
                    <span className="rounded bg-rose-100 px-1.5 py-0.5 text-[10px] font-semibold text-rose-700">{m.type}</span>
                    <span className="truncate font-mono text-[11px] text-slate-600">{truncate(m.url, 60)}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-emerald-600">No insecure HTTP resources detected.</p>
            )}
          </div>

          <div className="rounded-xl border border-slate-200 p-4">
            <div className="mb-2 flex items-center gap-2 text-[11px] font-semibold tracking-wide text-slate-500 uppercase">
              <SearchX className="h-3.5 w-3.5" aria-hidden /> Indexability & 404 handling
            </div>
            <ul className="space-y-1.5 text-xs">
              <li className="flex items-center justify-between gap-2">
                <span className="text-slate-600">Meta robots</span>
                <span className="font-mono text-[11px] text-slate-800">
                  {data?.metaRobots.length ? data.metaRobots.map((m) => `${m.name}: ${m.content}`).join(' | ') : 'none (indexable)'}
                </span>
              </li>
              <li className="flex items-center justify-between gap-2">
                <span className="text-slate-600">X-Robots-Tag</span>
                <span className="font-mono text-[11px] text-slate-800">{data?.xRobotsTag ?? 'none'}</span>
              </li>
              <li className="flex items-center justify-between gap-2">
                <span className="text-slate-600">404 handling</span>
                <span className="font-mono text-[11px] text-slate-800">
                  {data?.notFoundHandling.returns404
                    ? 'returns 404 ✓'
                    : data?.notFoundHandling.isSoft404
                      ? 'soft 404 (HTTP 200)'
                      : `HTTP ${data?.notFoundHandling.status ?? '—'}`}
                </span>
              </li>
            </ul>
          </div>
        </div>

        <IssuesTable items={mod.items} />
      </div>
    </Card>
  );
}

function ComplianceTile({
  icon,
  label,
  value,
  ok,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
  ok: boolean;
}) {
  return (
    <div className={clsx('rounded-xl border px-3.5 py-2.5', ok ? 'border-emerald-200 bg-emerald-50/40' : 'border-rose-200 bg-rose-50/40')}>
      <div className={clsx('flex items-center gap-1.5 text-[11px] font-semibold tracking-wide uppercase', ok ? 'text-emerald-700' : 'text-rose-700')}>
        {icon}
        {label}
      </div>
      <div className="mt-1 text-lg font-semibold text-slate-900">{value}</div>
    </div>
  );
}
