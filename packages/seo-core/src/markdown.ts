/**
 * Markdown export for an audit report.
 *
 * Deliberately dependency-free (no `node:` imports, no rules/engine coupling)
 * so the exact same renderer runs in the browser (download button) and on the
 * server (`GET /api/audits/:id/export?format=md`).
 *
 * The document is built around "what do I need to fix": prioritised issues
 * first, then a per-module checklist of every non-passing check.
 */

import type {
  AuditItem,
  AuditPriority,
  AuditReport,
  ItemStatus,
  ModuleId,
  ModuleResult,
} from './types.js';

/**
 * Local mirrors of `MODULE_ORDER` / `MODULE_TITLES`. Duplicated on purpose:
 * this module must have **zero runtime imports** so bundlers that cannot map
 * the repo's `.js`-suffixed relative imports (Next.js/Turbopack) can still
 * compile it for the browser. `tests/markdown.test.ts` asserts both stay in
 * sync with `types.ts` and `scoring.ts`.
 */
const MODULE_SEQUENCE: ModuleId[] = [
  'summary',
  'domainAnalytics',
  'seoAnalysis',
  'siteCompliance',
  'links',
  'pageSpeed',
  'socialResults',
  'localSeo',
  'technology',
  'seoStrategy',
  'keywordsRankings',
  'accessibility',
];

const FALLBACK_TITLES: Record<ModuleId, string> = {
  summary: 'Summary',
  domainAnalytics: 'Domain Analytics',
  seoAnalysis: 'SEO Analysis',
  siteCompliance: 'Site Compliance',
  links: 'Links',
  pageSpeed: 'PageSpeed',
  socialResults: 'Social Results',
  localSeo: 'Local SEO',
  technology: 'Technology',
  seoStrategy: 'SEO Strategy',
  keywordsRankings: 'Keywords Rankings',
  accessibility: 'Accessibility',
};

export interface MarkdownExportOptions {
  /** Append a per-module checklist of every check. Defaults to true. */
  includeChecklist?: boolean;
  /** Also list checks that passed inside the checklist. Defaults to false. */
  includePassed?: boolean;
  /** Maximum rows rendered per detail list. Defaults to 10. */
  maxDetailRows?: number;
  /** Public URL of the rendered report, appended to the footer. */
  reportUrl?: string;
}

const STATUS_ICON: Record<ItemStatus, string> = {
  error: '🔴',
  warning: '🟠',
  pass: '✅',
  not_configured: '⚪',
};

const STATUS_LABEL: Record<ItemStatus, string> = {
  error: 'ERROR',
  warning: 'WARNING',
  pass: 'PASS',
  not_configured: 'NOT CONFIGURED',
};

/** Inline-safe text: collapse whitespace into a single line. */
function inline(value: string | null | undefined): string {
  if (!value) return '';
  return value.replace(/\s+/g, ' ').trim();
}

/** Table-cell-safe text: inline plus escaped pipes so cells never split. */
function cell(value: string | null | undefined): string {
  return inline(value).replace(/\|/g, '\\|');
}

/** Fenced-safe block text: keep newlines, strip trailing whitespace. */
function block(value: string | null | undefined): string {
  if (!value) return '';
  return value.replace(/\r\n/g, '\n').replace(/[ \t]+$/gm, '').trim();
}

function fmtDateTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())} UTC`;
}

function fmtDuration(ms: number | null | undefined): string {
  if (ms === null || ms === undefined) return '—';
  if (ms < 1000) return `${ms} ms`;
  return `${(ms / 1000).toFixed(1)} s`;
}

function scoreLabel(score: number | null | undefined): string {
  if (score === null || score === undefined) return 'not scored';
  return `${score}/100`;
}

function bandLabel(score: number | null): string {
  if (score === null) return 'Not scored';
  if (score >= 70) return 'Good';
  if (score >= 40) return 'Needs improvement';
  return 'Poor';
}

/**
 * Renders `AuditItem.details` (arbitrary JSON) as a readable bullet tree
 * instead of dumping raw JSON, which stays legible in any Markdown viewer.
 */
function renderDetails(value: unknown, depth: number, maxRows: number): string[] {
  const pad = '  '.repeat(depth);

  if (value === null || value === undefined || value === '') return [];

  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
    return [`${pad}- ${inline(String(value))}`];
  }

  if (Array.isArray(value)) {
    const rows: string[] = [];
    for (const entry of value.slice(0, maxRows)) {
      if (entry !== null && typeof entry === 'object' && !Array.isArray(entry)) {
        const parts = Object.entries(entry as Record<string, unknown>)
          .filter(([, v]) => v !== null && v !== undefined && v !== '')
          .map(([k, v]) => `${k}: ${typeof v === 'object' ? inline(JSON.stringify(v)) : inline(String(v))}`);
        if (parts.length > 0) rows.push(`${pad}- ${parts.join(' · ')}`);
      } else if (entry !== null && entry !== undefined) {
        rows.push(`${pad}- ${inline(String(entry))}`);
      }
    }
    if (value.length > maxRows) rows.push(`${pad}- … ${value.length - maxRows} more`);
    return rows;
  }

  const rows: string[] = [];
  const entries = Object.entries(value as Record<string, unknown>);
  for (const [key, entry] of entries.slice(0, maxRows)) {
    if (entry === null || entry === undefined || entry === '') continue;
    if (Array.isArray(entry) || typeof entry === 'object') {
      const nested = renderDetails(entry, depth + 1, maxRows);
      if (nested.length > 0) {
        rows.push(`${pad}- **${key}:**`);
        rows.push(...nested);
      }
    } else {
      rows.push(`${pad}- **${key}:** ${inline(String(entry))}`);
    }
  }
  if (entries.length > maxRows) rows.push(`${pad}- … ${entries.length - maxRows} more field(s)`);
  return rows;
}

/** Collapses duplicate priorities that point at the same check. */
function priorityKey(p: AuditPriority): string {
  return `${p.module}:${p.itemId}`;
}

function moduleOf(report: AuditReport, id: ModuleId): ModuleResult | undefined {
  return (report.modules as Partial<Record<ModuleId, ModuleResult>>)[id];
}

function moduleTitle(id: ModuleId, fallback?: string): string {
  return FALLBACK_TITLES[id] ?? fallback ?? id;
}

function renderPriority(report: AuditReport, p: AuditPriority, index: number, maxRows: number): string[] {
  const lines: string[] = [];
  const icon = p.severity === 'error' ? STATUS_ICON.error : STATUS_ICON.warning;

  lines.push(`### ${index}. ${icon} ${inline(p.title)}`);
  lines.push('');
  lines.push(`- **Module:** ${inline(p.moduleTitle || moduleTitle(p.module))}`);
  lines.push(`- **Severity:** \`${p.severity}\` · **Impact:** \`${p.impact}\` (score ${p.impactScore})`);
  lines.push(`- **Finding:** ${inline(p.message)}`);
  lines.push(`- **Fix:** ${inline(p.recommendation)}`);

  // Pull the structured evidence off the matching check, when present.
  const mod = moduleOf(report, p.module);
  const item = mod?.items.find((i) => i.id === p.itemId);
  const detailRows = item?.details ? renderDetails(item.details, 0, maxRows) : [];
  const evidence = item?.evidence ? block(item.evidence) : '';

  if (detailRows.length > 0 || evidence) {
    lines.push('');
    lines.push('<details>');
    lines.push('<summary>Evidence</summary>');
    lines.push('');
    if (evidence) {
      lines.push('```');
      lines.push(evidence);
      lines.push('```');
    }
    if (detailRows.length > 0) lines.push(...detailRows);
    lines.push('');
    lines.push('</details>');
  }

  lines.push('');
  return lines;
}

function renderChecklist(report: AuditReport, options: MarkdownExportOptions): string[] {
  const maxRows = options.maxDetailRows ?? 10;
  const includePassed = options.includePassed ?? false;
  const lines: string[] = [];

  for (const id of MODULE_SEQUENCE) {
    if (id === 'summary') continue; // aggregate counts only, no actionable checks
    const mod = moduleOf(report, id);
    if (!mod) continue;

    // `not_configured` items are setup gaps, not fixes — they get their own
    // section so "need to fix" stays purely actionable.
    const items = mod.items.filter(
      (i) => includePassed || (i.status !== 'pass' && i.status !== 'not_configured'),
    );
    if (items.length === 0) continue;

    const heading = moduleTitle(id, mod.title);
    lines.push(`### ${heading} — ${scoreLabel(mod.score)} (weight ${mod.weight}%)`);
    lines.push('');

    for (const item of items) lines.push(...renderChecklistItem(item, maxRows));
    lines.push('');
  }

  return lines;
}

/** Lists every `not_configured` check, i.e. what is missing an integration. */
function renderSetupGaps(report: AuditReport, options: MarkdownExportOptions): string[] {
  const maxRows = options.maxDetailRows ?? 10;
  const lines: string[] = [];

  for (const id of MODULE_SEQUENCE) {
    if (id === 'summary') continue;
    const mod = moduleOf(report, id);
    if (!mod) continue;

    const items = mod.items.filter((i) => i.status === 'not_configured');
    if (items.length === 0) continue;

    lines.push(`### ${moduleTitle(id, mod.title)}`);
    lines.push('');
    for (const item of items) lines.push(...renderChecklistItem(item, maxRows));
    lines.push('');
  }

  return lines;
}

function renderChecklistItem(item: AuditItem, maxRows: number): string[] {
  const box = item.status === 'pass' ? 'x' : ' ';
  const icon = STATUS_ICON[item.status] ?? '';
  const lines: string[] = [];
  lines.push(`- [${box}] ${icon} **${inline(item.label)}** — ${inline(item.message)}`);
  if (item.status !== 'pass' && item.recommendation) {
    lines.push(`  - _Fix:_ ${inline(item.recommendation)}`);
  }
  if (item.status !== 'pass' && item.details) {
    for (const row of renderDetails(item.details, 1, maxRows)) lines.push(row);
  }
  return lines;
}

/**
 * Renders a completed audit as a Markdown document focused on what to fix.
 */
export function renderAuditMarkdown(report: AuditReport, options: MarkdownExportOptions = {}): string {
  const maxRows = options.maxDetailRows ?? 10;
  const includeChecklist = options.includeChecklist ?? true;

  const summary = moduleOf(report, 'summary')?.data as
    | { totals?: { passed: number; warnings: number; errors: number; notConfigured: number } }
    | undefined;
  const totals =
    summary?.totals ??
    { passed: 0, warnings: 0, errors: 0, notConfigured: 0 };

  const priorities = report.topPriorities ?? [];
  const errorCount = priorities.filter((p) => p.severity === 'error').length;
  const warningCount = priorities.filter((p) => p.severity === 'warning').length;

  const out: string[] = [];

  /* ── Header ── */
  out.push(`# SEO Audit — ${inline(report.domain)}`);
  out.push('');
  out.push('| | |');
  out.push('|:--|:--|');
  out.push(`| **Overall score** | **${report.score ?? '—'}/100** · Grade ${report.grade ?? '—'} · ${bandLabel(report.score)} |`);
  out.push(`| **URL** | ${cell(report.finalUrl || report.url)} |`);
  out.push(`| **Audit ID** | \`${report.id}\` |`);
  out.push(`| **Completed** | ${fmtDateTime(report.completedAt ?? report.createdAt)} |`);
  out.push(`| **Duration** | ${fmtDuration(report.durationMs)} |`);
  out.push(`| **Rules / engine** | rules v${report.meta?.rulesVersion ?? '—'} · engine v${report.meta?.engineVersion ?? '—'} |`);
  out.push('');

  /* ── At a glance ── */
  out.push('## At a glance');
  out.push('');
  out.push(`- ${STATUS_ICON.error} **${totals.errors} error(s)** — fix first`);
  out.push(`- ${STATUS_ICON.warning} **${totals.warnings} warning(s)** — worth reviewing`);
  out.push(`- ${STATUS_ICON.pass} **${totals.passed} check(s) passed**`);
  out.push(`- ${STATUS_ICON.not_configured} **${totals.notConfigured} check(s) not configured** — integration missing, excluded from scoring`);
  out.push('');
  out.push(`> ${priorities.length} prioritised issue(s) below, ranked by severity × module impact.`);
  out.push('');

  /* ── Module scores ── */
  out.push('### Module scores');
  out.push('');
  out.push('| Module | Score | Weight | Data source | Pass | Warn | Error | N/A |');
  out.push('|:--|--:|--:|:--|--:|--:|--:|--:|');
  for (const id of MODULE_SEQUENCE) {
    const mod = moduleOf(report, id);
    if (!mod) continue;
    out.push(
      `| ${moduleTitle(id, mod.title)} | ${mod.score ?? '—'} | ${mod.weight > 0 ? `${mod.weight}%` : 'info'} | \`${mod.dataStatus}\` | ${mod.counts?.passed ?? 0} | ${mod.counts?.warnings ?? 0} | ${mod.counts?.errors ?? 0} | ${mod.counts?.notConfigured ?? 0} |`,
    );
  }
  out.push('');
  out.push(`_${inline(report.scoring?.formula ?? '')}_`);
  if (report.scoring?.excludedModules?.length) {
    out.push('');
    out.push(`Excluded from the weighted score: ${report.scoring.excludedModules.map((m) => `\`${m}\``).join(', ')}.`);
  }
  out.push('');

  /* ── Need to fix ── */
  out.push('## Need to fix');
  out.push('');

  if (priorities.length === 0) {
    out.push('No actionable issues were found in the prioritised set. 🎉');
    out.push('');
  } else {
    out.push(`${errorCount} error(s) and ${warningCount} warning(s) in the prioritised set.`);
    out.push('');
    const seen = new Set<string>();
    let index = 0;
    for (const p of priorities) {
      const key = priorityKey(p);
      if (seen.has(key)) continue;
      seen.add(key);
      index += 1;
      out.push(...renderPriority(report, p, index, maxRows));
    }
  }

  /* ── Checklist ── */
  if (includeChecklist) {
    out.push('## Checklist');
    out.push('');
    out.push(
      options.includePassed
        ? 'Every check in every module, as a tickable list.'
        : 'Every failing or warning check, grouped by module, as a tickable list.',
    );
    out.push('');
    const body = renderChecklist(report, options);
    if (body.length === 0) {
      out.push('Nothing left to fix — every check passed.');
      out.push('');
    } else {
      out.push(...body);
    }

    /* ── Setup gaps (missing integrations) ── */
    const gaps = renderSetupGaps(report, options);
    if (gaps.length > 0) {
      out.push('## Setup gaps');
      out.push('');
      out.push('These checks need an API key or integration before they can run. They are excluded from the score.');
      out.push('');
      out.push(...gaps);
    }
  }

  /* ── Footer ── */
  out.push('---');
  out.push('');
  out.push(
    `Generated by SEO Audit Tool · engine v${report.meta?.engineVersion ?? '—'} · rules v${report.meta?.rulesVersion ?? '—'}`,
  );
  if (options.reportUrl) out.push(`Report: ${options.reportUrl}`);
  out.push('');

  return out.join('\n');
}

/** Suggested download filename, e.g. `seo-audit-masqomar.com-ae89e483.md`. */
export function markdownFileName(report: Pick<AuditReport, 'domain' | 'id'>): string {
  const domain = (report.domain || 'report').replace(/[^a-z0-9.-]+/gi, '-');
  return `seo-audit-${domain}-${report.id.slice(0, 8)}.md`;
}
