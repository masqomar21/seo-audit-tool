'use client';

import { Accessibility, Smartphone, Monitor, Palette, FormInput, Braces, Hand, Landmark } from 'lucide-react';
import clsx from 'clsx';
import type { AuditReport, AxeViolation } from '@/lib/format';
import { Card, SectionHeader, DataSourceBadge, Pill } from '@/components/ui/primitives';
import { IssuesTable } from '@/components/ui/IssuesTable';

const IMPACT_STYLE = {
  critical: { badge: 'bg-rose-100 text-rose-700', border: 'border-rose-200' },
  serious: { badge: 'bg-orange-100 text-orange-700', border: 'border-orange-200' },
  moderate: { badge: 'bg-amber-100 text-amber-700', border: 'border-amber-200' },
  minor: { badge: 'bg-slate-100 text-slate-600', border: 'border-slate-200' },
} as const;

export function AccessibilitySection({ report }: { report: AuditReport }) {
  const mod = report.modules.accessibility;
  const data = mod.data;
  const ran = data?.strategies.mobile.engine === 'axe-core' || data?.strategies.desktop.engine === 'axe-core';

  return (
    <Card id="section-accessibility">
      <SectionHeader
        title="Accessibility"
        subtitle="axe-core WCAG 2.1 A/AA scan at mobile and desktop viewports"
        icon={<Accessibility className="h-4.5 w-4.5" />}
        right={<DataSourceBadge status={mod.dataStatus} />}
      />
      <div className="space-y-5 p-5 sm:p-6">
        {!ran ? (
          <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-600">
            <p className="font-medium text-slate-800">Headless browser audit did not run</p>
            <p className="mt-0.5 text-[13px]">
              {data?.strategies.mobile.error ?? 'Playwright + @axe-core/playwright is not available in this environment.'}
            </p>
          </div>
        ) : (
          <>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {(['critical', 'serious', 'moderate', 'minor'] as const).map((impact) => {
                const count = data?.grouped[impact].length ?? 0;
                return (
                  <div
                    key={impact}
                    className={clsx(
                      'rounded-xl border px-3.5 py-2.5',
                      count === 0 ? 'border-emerald-200 bg-emerald-50/40' : IMPACT_STYLE[impact].border,
                      count > 0 && impact === 'critical' ? 'bg-rose-50/40' : count > 0 && impact === 'serious' ? 'bg-orange-50/40' : count > 0 ? 'bg-amber-50/30' : '',
                    )}
                  >
                    <div className="text-[11px] font-semibold tracking-wide text-slate-500 uppercase">{impact}</div>
                    <div className={clsx('mt-0.5 text-2xl font-bold tabular-nums', count === 0 ? 'text-emerald-600' : 'text-slate-900')}>
                      {count}
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
              <CategoryTile icon={<Palette className="h-3.5 w-3.5" />} label="Colour contrast" count={data?.summary.contrast ?? 0} />
              <CategoryTile icon={<FormInput className="h-3.5 w-3.5" />} label="Form labels" count={data?.summary.formLabels ?? 0} />
              <CategoryTile icon={<Braces className="h-3.5 w-3.5" />} label="ARIA" count={data?.summary.aria ?? 0} />
              <CategoryTile icon={<Hand className="h-3.5 w-3.5" />} label="Tap targets" count={data?.summary.tapTargets ?? 0} />
              <CategoryTile icon={<Landmark className="h-3.5 w-3.5" />} label="Landmarks" count={data?.summary.landmarks ?? 0} />
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              {(['mobile', 'desktop'] as const).map((strategy) => {
                const s = data?.strategies[strategy];
                return (
                  <div key={strategy} className="rounded-xl border border-slate-200 px-4 py-3">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2 text-xs font-semibold text-slate-700">
                        {strategy === 'mobile' ? <Smartphone className="h-3.5 w-3.5" aria-hidden /> : <Monitor className="h-3.5 w-3.5" aria-hidden />}
                        {strategy === 'mobile' ? 'Mobile' : 'Desktop'}
                      </div>
                      <span className="text-[11px] text-slate-500">
                        {s?.violations.length ?? 0} violation(s) · {s?.passes ?? 0} passed
                      </span>
                    </div>
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      <Pill className="bg-slate-100 text-slate-600">critical {s?.counts.critical ?? 0}</Pill>
                      <Pill className="bg-slate-100 text-slate-600">serious {s?.counts.serious ?? 0}</Pill>
                      <Pill className="bg-slate-100 text-slate-600">moderate {s?.counts.moderate ?? 0}</Pill>
                      <Pill className="bg-slate-100 text-slate-600">minor {s?.counts.minor ?? 0}</Pill>
                    </div>
                  </div>
                );
              })}
            </div>

            {data && data.totalViolations > 0 ? (
              <div className="space-y-2.5">
                <div className="text-xs font-semibold tracking-wide text-slate-500 uppercase">
                  Violations by rule ({data.distinctRules})
                </div>
                {(['critical', 'serious', 'moderate', 'minor'] as const).map((impact) =>
                  data.grouped[impact].map((v) => <ViolationCard key={v.id} violation={v} impact={impact} />),
                )}
              </div>
            ) : null}
          </>
        )}

        <IssuesTable items={mod.items} />
      </div>
    </Card>
  );
}

function CategoryTile({ icon, label, count }: { icon: React.ReactNode; label: string; count: number }) {
  return (
    <div className="flex items-center justify-between rounded-xl border border-slate-200 px-3.5 py-2.5">
      <div className="flex items-center gap-1.5 text-[11px] font-medium text-slate-600">
        {icon}
        {label}
      </div>
      <span className={clsx('text-sm font-bold tabular-nums', count === 0 ? 'text-emerald-600' : 'text-amber-600')}>{count}</span>
    </div>
  );
}

function ViolationCard({ violation, impact }: { violation: AxeViolation; impact: keyof typeof IMPACT_STYLE }) {
  return (
    <details className={clsx('group rounded-xl border bg-white px-4 py-3', IMPACT_STYLE[impact].border)}>
      <summary className="flex cursor-pointer list-none items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className={clsx('rounded px-1.5 py-0.5 text-[10px] font-bold tracking-wide uppercase', IMPACT_STYLE[impact].badge)}>
              {impact}
            </span>
            <span className="font-mono text-xs font-semibold text-slate-800">{violation.id}</span>
            <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-600">
              {violation.nodes.length} node(s)
            </span>
          </div>
          <p className="mt-1 text-[13px] leading-relaxed text-slate-600">{violation.help}</p>
        </div>
        <span className="mt-0.5 shrink-0 text-xs text-slate-400 group-open:rotate-180">▾</span>
      </summary>
      <div className="mt-3 space-y-2 border-t border-slate-100 pt-3">
        <div className="flex flex-wrap gap-1">
          {violation.tags.slice(0, 8).map((t) => (
            <span key={t} className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-500">{t}</span>
          ))}
        </div>
        <ul className="space-y-1.5">
          {violation.nodes.slice(0, 3).map((n, i) => (
            <li key={i} className="rounded-lg bg-slate-900 px-2.5 py-2 text-[11px] text-slate-100">
              <div className="font-mono break-all">{n.html}</div>
              {n.failureSummary ? <div className="mt-1 text-slate-400">{n.failureSummary}</div> : null}
            </li>
          ))}
        </ul>
        <a
          href={violation.helpUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-block text-xs font-medium text-violet-600 hover:text-violet-800"
        >
          axe-core rule documentation →
        </a>
      </div>
    </details>
  );
}
