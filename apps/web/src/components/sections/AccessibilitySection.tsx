'use client';

import { memo } from 'react';
import { Accessibility, Smartphone, Monitor, Palette, FormInput, Braces, Hand, Landmark } from 'lucide-react';
import clsx from 'clsx';
import type { AuditReport, AxeViolation } from '@/lib/format';
import { Card, SectionHeader, DataSourceBadge, Pill } from '@/components/ui/primitives';
import { IssuesTable } from '@/components/ui/IssuesTable';

const IMPACT_STYLE = {
  critical: { badge: 'bg-danger-tint text-danger', band: 'bg-danger-tint/40' },
  serious: { badge: 'bg-warn-tint text-warn', band: 'bg-warn-tint/40' },
  moderate: { badge: 'bg-warn-tint text-warn', band: 'bg-warn-tint/25' },
  minor: { badge: 'bg-sunken text-ink-2', band: 'bg-sunken/60' },
} as const;

function AccessibilitySectionBase({ report }: { report: AuditReport }) {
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
          <div className="rounded-lg bg-sunken px-4 py-3 text-sm text-ink-2">
            <p className="font-medium text-ink">Headless browser audit did not run</p>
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
                      'rounded-lg px-3.5 py-2.5',
                      count === 0 ? 'bg-success-tint/50' : IMPACT_STYLE[impact].band,
                    )}
                  >
                    <div className="text-[11px] font-semibold tracking-wide text-ink-3 uppercase">{impact}</div>
                    <div className={clsx('mt-0.5 text-2xl font-bold tabular-nums', count === 0 ? 'text-success' : 'text-ink')}>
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
                  <div key={strategy} className="rounded-lg bg-sunken/50 px-4 py-3">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2 text-xs font-semibold text-ink-2">
                        {strategy === 'mobile' ? <Smartphone className="h-3.5 w-3.5" aria-hidden /> : <Monitor className="h-3.5 w-3.5" aria-hidden />}
                        {strategy === 'mobile' ? 'Mobile' : 'Desktop'}
                      </div>
                      <span className="text-xs text-ink-3">
                        {s?.violations.length ?? 0} violation(s) · {s?.passes ?? 0} passed
                      </span>
                    </div>
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      <Pill className="bg-sunken text-ink-2">critical {s?.counts.critical ?? 0}</Pill>
                      <Pill className="bg-sunken text-ink-2">serious {s?.counts.serious ?? 0}</Pill>
                      <Pill className="bg-sunken text-ink-2">moderate {s?.counts.moderate ?? 0}</Pill>
                      <Pill className="bg-sunken text-ink-2">minor {s?.counts.minor ?? 0}</Pill>
                    </div>
                  </div>
                );
              })}
            </div>

            {data && data.totalViolations > 0 ? (
              <div className="space-y-2.5">
                <div className="text-xs font-semibold tracking-wide text-ink-3 uppercase">
                  Violations by rule ({data.distinctRules})
                </div>
                {(['critical', 'serious', 'moderate', 'minor'] as const).map((impact) =>
                  data.grouped[impact].map((v) => <ViolationCard key={v.id} violation={v} impact={impact} />),
                )}
              </div>
            ) : null}
          </>
        )}

        <IssuesTable items={mod.items} label="Accessibility checks" />
      </div>
    </Card>
  );
}

function CategoryTile({ icon, label, count }: { icon: React.ReactNode; label: string; count: number }) {
  return (
    <div className="flex items-center justify-between rounded-lg bg-sunken/50 px-3.5 py-2.5">
      <div className="flex items-center gap-1.5 text-xs font-medium text-ink-2">
        {icon}
        {label}
      </div>
      <span className={clsx('text-sm font-bold tabular-nums', count === 0 ? 'text-success' : 'text-warn')}>{count}</span>
    </div>
  );
}

function ViolationCard({ violation, impact }: { violation: AxeViolation; impact: keyof typeof IMPACT_STYLE }) {
  return (
    <details className={clsx('group rounded-lg px-4 py-3', IMPACT_STYLE[impact].band)}>
      <summary className="flex cursor-pointer list-none items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className={clsx('rounded px-1.5 py-0.5 text-[11px] font-bold tracking-wide uppercase', IMPACT_STYLE[impact].badge)}>
              {impact}
            </span>
            <span className="font-mono text-xs font-semibold text-ink">{violation.id}</span>
            <span className="rounded bg-sunken px-1.5 py-0.5 text-xs font-medium text-ink-2">
              {violation.nodes.length} node(s)
            </span>
          </div>
          <p className="mt-1 text-[13px] leading-relaxed text-ink-2">{violation.help}</p>
        </div>
        <span className="mt-0.5 shrink-0 text-xs text-ink-3 group-open:rotate-180">▾</span>
      </summary>
      <div className="mt-3 space-y-2 border-t border-line-soft pt-3">
        <div className="flex flex-wrap gap-1">
          {violation.tags.slice(0, 8).map((t) => (
            <span key={t} className="rounded bg-sunken px-1.5 py-0.5 text-xs text-ink-3">{t}</span>
          ))}
        </div>
        <ul className="space-y-1.5">
          {violation.nodes.slice(0, 3).map((n, i) => (
            <li key={i} className="rounded-lg bg-ink px-2.5 py-2 text-xs text-surface">
              <div className="font-mono break-all">{n.html}</div>
              {n.failureSummary ? <div className="mt-1 text-surface/80">{n.failureSummary}</div> : null}
            </li>
          ))}
        </ul>
        <a
          href={violation.helpUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex min-h-6 items-center text-xs font-medium text-accent-ink hover:text-accent-ink"
        >
          axe-core rule documentation →
        </a>
      </div>
    </details>
  );
}

export const AccessibilitySection = memo(AccessibilitySectionBase);
