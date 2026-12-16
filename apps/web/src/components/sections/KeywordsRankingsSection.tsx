'use client';

import { KeyRound, TrendingUp, Search, Info, FileText } from 'lucide-react';
import clsx from 'clsx';
import type { AuditReport } from '@/lib/format';
import { Card, SectionHeader, DataSourceBadge, Pill } from '@/components/ui/primitives';
import { IssuesTable } from '@/components/ui/IssuesTable';

export function KeywordsRankingsSection({ report }: { report: AuditReport }) {
  const mod = report.modules.keywordsRankings;
  const data = mod.data;
  const isFallback = data?.source === 'baseline_fallback' || data?.source === 'not_configured';

  return (
    <Card id="section-keywordsRankings">
      <SectionHeader
        title="Keywords Rankings"
        subtitle="SERP / Search Console adapter with a transparent on-page baseline when unconfigured"
        icon={<KeyRound className="h-4.5 w-4.5" />}
        right={<DataSourceBadge status={mod.dataStatus} />}
      />
      <div className="space-y-5 p-5 sm:p-6">
        {/* Transparency notice */}
        <div
          className={clsx(
            'flex items-start gap-3 rounded-xl border px-4 py-3 text-sm',
            isFallback ? 'border-amber-200 bg-amber-50/50 text-amber-900' : 'border-emerald-200 bg-emerald-50/50 text-emerald-900',
          )}
        >
          <Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
          <div>
            <p className="font-medium">{isFallback ? 'Baseline on-page analysis — no live ranking data' : 'Live keyword data connected'}</p>
            <p className="mt-0.5 text-[13px] leading-relaxed opacity-90">{data?.message}</p>
          </div>
        </div>

        {/* On-page keyword table */}
        <div className="rounded-xl border border-slate-200">
          <div className="flex items-center gap-2 border-b border-slate-100 px-4 py-2.5">
            <Search className="h-3.5 w-3.5 text-slate-400" aria-hidden />
            <span className="text-xs font-semibold tracking-wide text-slate-500 uppercase">On-page keyword density & TF-IDF</span>
            <span className="ml-auto text-[11px] text-slate-400">
              {data?.onPage.totalWords ?? 0} words · {data?.onPage.uniqueWords ?? 0} unique
            </span>
          </div>
          {data?.onPage.topKeywords.length ? (
            <div className="scroll-slim max-h-80 overflow-auto">
              <table className="w-full min-w-[560px] text-left text-xs">
                <thead className="sticky top-0 bg-slate-50 text-[10px] font-semibold tracking-wide text-slate-500 uppercase">
                  <tr>
                    <th className="px-4 py-2">Keyword / phrase</th>
                    <th className="px-2 py-2 text-right">Count</th>
                    <th className="px-2 py-2 text-right">Density</th>
                    <th className="px-2 py-2 text-right">TF-IDF</th>
                    <th className="px-4 py-2">Placement</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.onPage.topKeywords.map((k) => (
                    <tr key={k.keyword} className="hover:bg-slate-50/60">
                      <td className="px-4 py-2 font-medium text-slate-800">{k.keyword}</td>
                      <td className="px-2 py-2 text-right tabular-nums text-slate-600">{k.count}</td>
                      <td className="px-2 py-2 text-right tabular-nums text-slate-600">{k.density}%</td>
                      <td className="px-2 py-2 text-right tabular-nums text-slate-600">{k.tfidf.toFixed(4)}</td>
                      <td className="px-4 py-2">
                        <div className="flex flex-wrap gap-1">
                          {k.inTitle ? <Pill className="bg-emerald-50 text-[9px] text-emerald-700">title</Pill> : null}
                          {k.inDescription ? <Pill className="bg-sky-50 text-[9px] text-sky-700">desc</Pill> : null}
                          {k.inHeadings ? <Pill className="bg-violet-50 text-[9px] text-violet-700">headings</Pill> : null}
                          {k.inUrl ? <Pill className="bg-amber-50 text-[9px] text-amber-700">url</Pill> : null}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="px-4 py-6 text-center text-sm text-slate-500">No keyword phrases extracted.</p>
          )}
        </div>

        {/* SERP + GSC adapters */}
        <div className="grid gap-4 lg:grid-cols-2">
          <div className="rounded-xl border border-slate-200 p-4">
            <div className="mb-2 flex items-center gap-2">
              <TrendingUp className="h-3.5 w-3.5 text-slate-400" aria-hidden />
              <span className="text-[11px] font-semibold tracking-wide text-slate-500 uppercase">SERP API</span>
              <Pill className={clsx('ml-auto', data?.serp.configured ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-500')}>
                {data?.serp.configured ? 'configured' : 'not configured'}
              </Pill>
            </div>
            {data?.serp.configured && data.serp.results.length ? (
              <ul className="space-y-1 text-xs">
                {data.serp.results.slice(0, 8).map((r) => (
                  <li key={r.position} className="flex items-start gap-2">
                    <span className="w-5 shrink-0 text-right font-mono font-semibold text-slate-400">{r.position}</span>
                    <span className="min-w-0 flex-1 truncate text-slate-700">{r.title}</span>
                    <span className="shrink-0 font-mono text-[10px] text-slate-400">{r.domain}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-xs text-slate-500">
                {data?.serp.configured ? data.serp.error ?? 'No SERP results.' : 'Set SERPAPI_KEY to enable live Google SERP positions.'}
              </p>
            )}
          </div>

          <div className="rounded-xl border border-slate-200 p-4">
            <div className="mb-2 flex items-center gap-2">
              <FileText className="h-3.5 w-3.5 text-slate-400" aria-hidden />
              <span className="text-[11px] font-semibold tracking-wide text-slate-500 uppercase">Google Search Console</span>
              <Pill className={clsx('ml-auto', data?.gsc.configured ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-500')}>
                {data?.gsc.configured ? 'configured' : 'not configured'}
              </Pill>
            </div>
            {data?.gsc.configured && data.gsc.queries.length ? (
              <ul className="space-y-1 text-xs">
                {data.gsc.queries.slice(0, 8).map((q) => (
                  <li key={q.query} className="flex items-center justify-between gap-2">
                    <span className="min-w-0 flex-1 truncate text-slate-700">{q.query}</span>
                    <span className="shrink-0 tabular-nums text-slate-500">
                      pos {q.position} · {q.clicks} clicks
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-xs text-slate-500">
                {data?.gsc.configured ? data.gsc.error ?? 'No GSC query rows.' : 'Set GSC_ACCESS_TOKEN and GSC_SITE_URL to import real query rankings.'}
              </p>
            )}
          </div>
        </div>

        <p className="text-[11px] leading-relaxed text-slate-400">
          This module is informational and never contributes to the overall score. Ranking positions are only shown
          when a live SERP or Search Console integration responds — no positions are estimated or fabricated.
        </p>

        <IssuesTable items={mod.items} />
      </div>
    </Card>
  );
}
