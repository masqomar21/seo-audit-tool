'use client';

import { useState } from 'react';
import { AlertTriangle, ChevronDown, ChevronRight, CheckCircle2, XCircle, MinusCircle, ListChecks, Target } from 'lucide-react';
import clsx from 'clsx';
import type { AuditPriority, AuditReport, ModuleId } from '@/lib/format';
import { MODULE_MENU, MODULE_TITLES, formatDuration } from '@/lib/format';
import { Card, SectionHeader, Pill } from '@/components/ui/primitives';
import { ScoreGauge, ScoreBar } from '@/components/ui/ScoreGauge';

export function SummarySection({
  report,
  onJumpTo,
}: {
  report: AuditReport;
  onJumpTo: (id: ModuleId) => void;
}) {
  const summary = report.modules.summary.data;
  const totals = summary?.totals ?? { passed: 0, warnings: 0, errors: 0, notConfigured: 0 };
  const moduleRows = MODULE_MENU.filter((m) => m.id !== 'summary')
    .map((m) => ({ meta: m, module: report.modules[m.id] }))
    .filter((r) => Boolean(r.module));

  return (
    <Card id="section-summary">
      <SectionHeader
        title="Audit Summary"
        subtitle={`Weighted score across 9 scored modules · completed in ${formatDuration(report.durationMs)}`}
        icon={<Target className="h-4.5 w-4.5" />}
        right={
          <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-600">
            Grade {report.grade ?? '—'}
          </span>
        }
      />

      <div className="grid gap-5 p-5 sm:p-6 lg:grid-cols-[auto_1fr]">
        <div className="flex flex-col items-center justify-center gap-2">
          <ScoreGauge score={report.score} />
          <div className="text-center text-xs text-slate-500">
            {report.scoring.excludedModules.length > 0
              ? `${report.scoring.excludedModules.filter((m) => !['summary', 'domainAnalytics', 'keywordsRankings'].includes(m)).length} weighted module(s) excluded (no measurable data)`
              : 'All weighted modules scored'}
          </div>
        </div>

        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <CountTile
              icon={<CheckCircle2 className="h-4 w-4" />}
              label="Passed"
              value={totals.passed}
              className="border-emerald-200 bg-emerald-50/50 text-emerald-700"
            />
            <CountTile
              icon={<AlertTriangle className="h-4 w-4" />}
              label="Warnings"
              value={totals.warnings}
              className="border-amber-200 bg-amber-50/50 text-amber-700"
            />
            <CountTile
              icon={<XCircle className="h-4 w-4" />}
              label="Errors"
              value={totals.errors}
              className="border-rose-200 bg-rose-50/50 text-rose-700"
            />
            <CountTile
              icon={<MinusCircle className="h-4 w-4" />}
              label="Not configured"
              value={totals.notConfigured}
              className="border-slate-200 bg-slate-50 text-slate-600"
            />
          </div>

          <div className="rounded-xl border border-slate-200">
            <div className="flex items-center justify-between border-b border-slate-100 px-4 py-2.5">
              <span className="text-xs font-semibold tracking-wide text-slate-500 uppercase">Module scores</span>
              <span className="text-[11px] text-slate-400">weighted 0–100</span>
            </div>
            <ul className="divide-y divide-slate-100">
              {moduleRows.map(({ meta, module }) => (
                <li key={meta.id}>
                  <button
                    type="button"
                    onClick={() => onJumpTo(meta.id)}
                    className="flex w-full items-center gap-3 px-4 py-2.5 text-left transition-colors hover:bg-slate-50"
                  >
                    <span className="w-36 shrink-0 truncate text-[13px] font-medium text-slate-700">{meta.label}</span>
                    <ScoreBar score={module.score} className="flex-1" />
                    <span className="w-14 shrink-0 text-right text-xs font-semibold tabular-nums text-slate-700">
                      {module.score === null ? '—' : module.score}
                    </span>
                    <span
                      className={clsx(
                        'hidden w-16 shrink-0 text-right text-[10px] font-medium sm:block',
                        module.weight > 0 ? 'text-slate-400' : 'text-slate-300',
                      )}
                    >
                      {module.weight > 0 ? `w ${module.weight}%` : 'info'}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>

      {/* Top priorities */}
      <div className="border-t border-slate-100 p-5 sm:p-6">
        <div className="mb-3 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <ListChecks className="h-4 w-4 text-slate-500" aria-hidden />
            <h3 className="text-sm font-semibold text-slate-900">Actionable Issues</h3>
            <Pill className="bg-slate-100 text-slate-600">{report.topPriorities.length} top priorities</Pill>
          </div>
          <span className="text-xs text-slate-400">Ranked by severity × module impact</span>
        </div>

        {report.topPriorities.length === 0 ? (
          <div className="rounded-xl border border-dashed border-emerald-200 bg-emerald-50/50 px-4 py-8 text-center text-sm text-emerald-700">
            No high-impact issues found — great work!
          </div>
        ) : (
          <ul className="space-y-2">
            {report.topPriorities.map((p, i) => (
              <PriorityRow key={p.id} priority={p} index={i + 1} onJump={() => onJumpTo(p.module)} />
            ))}
          </ul>
        )}
      </div>
    </Card>
  );
}

function CountTile({
  icon,
  label,
  value,
  className,
}: {
  icon: React.ReactNode;
  label: string;
  value: number;
  className: string;
}) {
  return (
    <div className={clsx('rounded-xl border px-3 py-2.5', className)}>
      <div className="flex items-center gap-1.5 text-[11px] font-semibold tracking-wide uppercase">
        {icon}
        {label}
      </div>
      <div className="mt-1 text-2xl font-bold tabular-nums">{value}</div>
    </div>
  );
}

function PriorityRow({
  priority,
  index,
  onJump,
}: {
  priority: AuditPriority;
  index: number;
  onJump: () => void;
}) {
  const [open, setOpen] = useState(index === 1);
  const isError = priority.severity === 'error';
  return (
    <li
      className={clsx(
        'overflow-hidden rounded-xl border',
        isError ? 'border-rose-200 bg-rose-50/40' : 'border-amber-200 bg-amber-50/40',
      )}
    >
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-start gap-3 px-3.5 py-3 text-left"
        aria-expanded={open}
      >
        <span
          className={clsx(
            'mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold',
            isError ? 'bg-rose-500 text-white' : 'bg-amber-500 text-white',
          )}
        >
          {index}
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-center gap-2">
            <span className="text-sm font-semibold text-slate-900">{priority.title}</span>
            <span
              className={clsx(
                'rounded px-1.5 py-0.5 text-[10px] font-bold tracking-wide uppercase',
                isError ? 'bg-rose-100 text-rose-700' : 'bg-amber-100 text-amber-700',
              )}
            >
              {priority.severity}
            </span>
            <span className="rounded bg-white/70 px-1.5 py-0.5 text-[10px] font-medium text-slate-500 ring-1 ring-slate-200">
              {MODULE_TITLES[priority.module]}
            </span>
            <span className="rounded bg-white/70 px-1.5 py-0.5 text-[10px] font-medium text-slate-500 ring-1 ring-slate-200">
              {priority.impact} impact
            </span>
          </span>
          <span className="mt-1 block text-[13px] leading-relaxed text-slate-600">{priority.message}</span>
        </span>
        {open ? (
          <ChevronDown className="mt-1 h-4 w-4 shrink-0 text-slate-400" aria-hidden />
        ) : (
          <ChevronRight className="mt-1 h-4 w-4 shrink-0 text-slate-400" aria-hidden />
        )}
      </button>
      {open ? (
        <div className="border-t border-slate-200/70 bg-white/70 px-3.5 py-3">
          <div className="text-[11px] font-semibold tracking-wide text-emerald-700 uppercase">Recommended fix</div>
          <p className="mt-1 text-[13px] leading-relaxed text-slate-700">{priority.recommendation}</p>
          <button
            type="button"
            onClick={onJump}
            className="mt-2.5 inline-flex items-center gap-1 text-xs font-semibold text-violet-600 hover:text-violet-800"
          >
            Open {MODULE_TITLES[priority.module]} details
            <ChevronRight className="h-3.5 w-3.5" aria-hidden />
          </button>
        </div>
      ) : null}
    </li>
  );
}
