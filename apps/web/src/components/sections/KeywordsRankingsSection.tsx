'use client';

import { memo } from 'react';
import { KeyRound, TrendingUp, Search, Info, FileText } from 'lucide-react';
import clsx from 'clsx';
import type { AuditReport } from '@/lib/format';
import { Card, SectionHeader, DataSourceBadge, Pill } from '@/components/ui/primitives';
import { IssuesTable } from '@/components/ui/IssuesTable';

function KeywordsRankingsSectionBase({ report }: { report: AuditReport }) {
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
            'flex items-start gap-3 rounded-lg px-4 py-3 text-sm',
            isFallback ? 'bg-warn-tint/60 text-warn' : 'bg-success-tint/60 text-success',
          )}
        >
          <Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
          <div>
            <p className="font-medium">{isFallback ? 'Baseline on-page analysis — no live ranking data' : 'Live keyword data connected'}</p>
            <p className="mt-0.5 text-[13px] leading-relaxed">{data?.message}</p>
          </div>
        </div>

        {/* On-page keyword table */}
        <div className="rounded-lg bg-sunken/40">
          <div className="flex items-center gap-2 border-b border-line-soft px-4 py-2.5">
            <Search className="h-3.5 w-3.5 text-ink-3" aria-hidden />
            <span className="text-xs font-semibold tracking-wide text-ink-3 uppercase">On-page keyword density & TF-IDF</span>
            <span className="ml-auto text-xs text-ink-3">
              {data?.onPage.totalWords ?? 0} words · {data?.onPage.uniqueWords ?? 0} unique
            </span>
          </div>
          {data?.onPage.topKeywords.length ? (
            <div className="scroll-slim max-h-80 overflow-auto" tabIndex={0} role="region" aria-label="On-page keyword density table">
              <table className="w-full min-w-[560px] text-left text-xs">
                <thead className="sticky top-0 bg-sunken text-[11px] font-semibold tracking-wide text-ink-3 uppercase">
                  <tr>
                    <th className="px-4 py-2">Keyword / phrase</th>
                    <th className="px-2 py-2 text-right">Count</th>
                    <th className="px-2 py-2 text-right">Density</th>
                    <th className="px-2 py-2 text-right">TF-IDF</th>
                    <th className="px-4 py-2">Placement</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line-soft">
                  {data.onPage.topKeywords.map((k) => (
                    <tr key={k.keyword} className="hover:bg-sunken/60">
                      <td className="px-4 py-2 font-medium text-ink">{k.keyword}</td>
                      <td className="px-2 py-2 text-right tabular-nums text-ink-2">{k.count}</td>
                      <td className="px-2 py-2 text-right tabular-nums text-ink-2">{k.density}%</td>
                      <td className="px-2 py-2 text-right tabular-nums text-ink-2">{k.tfidf.toFixed(4)}</td>
                      <td className="px-4 py-2">
                        <div className="flex flex-wrap gap-1">
                          {k.inTitle ? <Pill className="bg-success-tint text-xs text-success">title</Pill> : null}
                          {k.inDescription ? <Pill className="bg-info-tint text-xs text-info">desc</Pill> : null}
                          {k.inHeadings ? <Pill className="bg-accent-tint text-xs text-accent-ink">headings</Pill> : null}
                          {k.inUrl ? <Pill className="bg-warn-tint text-xs text-warn">url</Pill> : null}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="px-4 py-6 text-center text-sm text-ink-3">No keyword phrases extracted.</p>
          )}
        </div>

        {/* SERP + GSC adapters */}
        <div className="grid gap-4 lg:grid-cols-2">
          <div className="rounded-lg bg-sunken/50 p-4">
            <div className="mb-2 flex items-center gap-2">
              <TrendingUp className="h-3.5 w-3.5 text-ink-3" aria-hidden />
              <span className="text-[11px] font-semibold tracking-wide text-ink-3 uppercase">SERP API</span>
              <Pill className={clsx('ml-auto', data?.serp.configured ? 'bg-success-tint text-success' : 'bg-sunken text-ink-3')}>
                {data?.serp.configured ? 'configured' : 'not configured'}
              </Pill>
            </div>
            {data?.serp.configured && data.serp.results.length ? (
              <ul className="space-y-1 text-xs">
                {data.serp.results.slice(0, 8).map((r) => (
                  <li key={r.position} className="flex items-start gap-2">
                    <span className="w-5 shrink-0 text-right font-mono font-semibold text-ink-3">{r.position}</span>
                    <span className="min-w-0 flex-1 truncate text-ink-2">{r.title}</span>
                    <span className="shrink-0 font-mono text-xs text-ink-3">{r.domain}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-xs text-ink-3">
                {data?.serp.configured ? data.serp.error ?? 'No SERP results.' : 'Set SERPAPI_KEY to enable live Google SERP positions.'}
              </p>
            )}
          </div>

          <div className="rounded-lg bg-sunken/50 p-4">
            <div className="mb-2 flex items-center gap-2">
              <FileText className="h-3.5 w-3.5 text-ink-3" aria-hidden />
              <span className="text-[11px] font-semibold tracking-wide text-ink-3 uppercase">Google Search Console</span>
              <Pill className={clsx('ml-auto', data?.gsc.configured ? 'bg-success-tint text-success' : 'bg-sunken text-ink-3')}>
                {data?.gsc.configured ? 'configured' : 'not configured'}
              </Pill>
            </div>
            {data?.gsc.configured && data.gsc.queries.length ? (
              <ul className="space-y-1 text-xs">
                {data.gsc.queries.slice(0, 8).map((q) => (
                  <li key={q.query} className="flex items-center justify-between gap-2">
                    <span className="min-w-0 flex-1 truncate text-ink-2">{q.query}</span>
                    <span className="shrink-0 tabular-nums text-ink-3">
                      pos {q.position} · {q.clicks} clicks
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-xs text-ink-3">
                {data?.gsc.configured ? data.gsc.error ?? 'No GSC query rows.' : 'Set GSC_SERVICE_ACCOUNT_FILE / _JSON (or GSC_OAUTH_* refresh token) to import real query rankings.'}
              </p>
            )}
          </div>
        </div>

        <p className="text-xs leading-relaxed text-ink-3">
          This module is informational and never contributes to the overall score. Ranking positions are only shown
          when a live SERP or Search Console integration responds — no positions are estimated or fabricated.
        </p>

        <IssuesTable items={mod.items} label="Keywords rankings checks" />
      </div>
    </Card>
  );
}

export const KeywordsRankingsSection = memo(KeywordsRankingsSectionBase);
