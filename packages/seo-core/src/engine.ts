import type {
  AuditDependencies,
  AuditItem,
  AuditPriority,
  AuditProgressEvent,
  AuditReport,
  EngineContext,
  FetchResult,
  ModuleCounts,
  ModuleDefinition,
  ModuleId,
  ModuleResult,
  SummaryData,
} from './types.js';
import { MODULE_ORDER } from './types.js';
import type { SeoRules } from './rules.js';
import {
  aggregateDataStatus,
  buildTopPriorities,
  calculateOverallScore,
  countItems,
  ENGINE_VERSION,
  MODULE_TITLES,
  scoreModule,
  scoreToGrade,
} from './scoring.js';
import { fetchWithRedirects, type FetchOptions } from './http/fetcher.js';
import { buildSsrfOptionsFromRules, normalizeInputUrl, validateTargetUrl } from './security/url.js';
import { parseHtml } from './parsers/html.js';
import { seoAnalysisModule } from './modules/seoAnalysis.js';
import { siteComplianceModule } from './modules/siteCompliance.js';
import { linksModule } from './modules/links.js';
import { pageSpeedModule } from './modules/pageSpeed.js';
import { socialResultsModule } from './modules/socialResults.js';
import { localSeoModule } from './modules/localSeo.js';
import { technologyModule } from './modules/technology.js';
import { seoStrategyModule } from './modules/seoStrategy.js';
import { keywordsRankingsModule } from './modules/keywordsRankings.js';
import { accessibilityModule } from './modules/accessibility.js';
import { domainAnalyticsModule } from './modules/domainAnalytics.js';

export const AUDIT_MODULES: ModuleDefinition<unknown>[] = [
  domainAnalyticsModule as ModuleDefinition<unknown>,
  seoAnalysisModule as ModuleDefinition<unknown>,
  siteComplianceModule as ModuleDefinition<unknown>,
  linksModule as ModuleDefinition<unknown>,
  pageSpeedModule as ModuleDefinition<unknown>,
  socialResultsModule as ModuleDefinition<unknown>,
  localSeoModule as ModuleDefinition<unknown>,
  technologyModule as ModuleDefinition<unknown>,
  seoStrategyModule as ModuleDefinition<unknown>,
  keywordsRankingsModule as ModuleDefinition<unknown>,
  accessibilityModule as ModuleDefinition<unknown>,
];

export interface RunAuditOptions {
  auditId: string;
  url: string;
  rules: SeoRules;
  env?: Record<string, string | undefined>;
  deps?: AuditDependencies;
  /** Optional pre-fetched HTML (used by tests to avoid network I/O) */
  preloadedHtml?: string;
  onProgress?: (event: AuditProgressEvent) => void;
  logger?: (message: string) => void;
  signal?: AbortSignal;
}

export interface RunAuditResult {
  report: AuditReport;
}

/** Progress weights per module (arbitrary units summing to 100). */
const PROGRESS_WEIGHTS: Record<ModuleId, number> = {
  summary: 0,
  domainAnalytics: 8,
  seoAnalysis: 8,
  siteCompliance: 14,
  links: 14,
  pageSpeed: 10,
  socialResults: 6,
  localSeo: 6,
  technology: 5,
  seoStrategy: 6,
  keywordsRankings: 6,
  accessibility: 17,
};

function emptyModuleResult(id: ModuleId, rules: SeoRules, error: string): ModuleResult {
  return {
    id,
    title: MODULE_TITLES[id],
    score: null,
    weight: rules.scoring.weights[id] ?? 0,
    scored: (rules.scoring.weights[id] ?? 0) > 0,
    dataStatus: 'error',
    items: [],
    counts: { passed: 0, warnings: 0, errors: 1, notConfigured: 0 },
    data: null,
    durationMs: 0,
    error,
  };
}

function makeProgressEmitter(
  auditId: string,
  onProgress?: (event: AuditProgressEvent) => void,
): {
  emit: (status: AuditProgressEvent['status'], progress: number, currentModule: ModuleId | null, message: string) => void;
  completed: ModuleId[];
} {
  const completed: ModuleId[] = [];
  let lastPct = 0;
  return {
    completed,
    emit(status, progress, currentModule, message) {
      const pct = Math.max(lastPct, Math.min(100, Math.round(progress)));
      lastPct = pct;
      if (!onProgress) return;
      try {
        onProgress({
          auditId,
          status,
          progress: pct,
          currentModule,
          completedModules: [...completed],
          message,
          timestamp: new Date().toISOString(),
        });
      } catch { /* progress listener errors must never break the audit */ }
    },
  };
}

/**
 * Runs the full 12-module audit.
 *
 * 1. Normalizes and SSRF-validates the target URL.
 * 2. Layer 1: fast HTTP fetch + DOM parse (with redirect chain capture).
 * 3. Runs each module in isolation — a crash in one module produces an
 *    `error` module result but never aborts the remaining modules.
 * 4. Computes per-module scores, weighted overall score, and top priorities.
 */
export async function runAudit(options: RunAuditOptions): Promise<RunAuditResult> {
  const { auditId, rules } = options;
  const env = options.env ?? process.env;
  const logger = options.logger ?? (() => {});
  const startedAt = Date.now();
  const createdAt = new Date().toISOString();

  const normalized = normalizeInputUrl(options.url);
  if (!normalized.ok || !normalized.url) {
    throw new AuditInputError(normalized.error ?? 'Invalid URL');
  }

  const ssrfOptions = buildSsrfOptionsFromRules(rules, env);
  const hostCheck = validateTargetUrl(normalized.url, ssrfOptions);
  if (!hostCheck.allowed) {
    throw new AuditInputError(hostCheck.reason ?? 'Target URL is not allowed');
  }

  const urlObj = new URL(normalized.url);
  const progress = makeProgressEmitter(auditId, options.onProgress);
  progress.emit('running', 1, null, `Starting audit for ${urlObj.hostname}`);

  /* ── Layer 1: fetch + parse ── */
  let fetchResult: FetchResult;
  if (options.preloadedHtml !== undefined) {
    fetchResult = {
      url: normalized.url,
      finalUrl: normalized.url,
      status: 200,
      ok: true,
      headers: { 'content-type': 'text/html; charset=utf-8' },
      body: options.preloadedHtml,
      bytes: Buffer.byteLength(options.preloadedHtml, 'utf8'),
      durationMs: 0,
      redirects: [],
      contentType: 'text/html; charset=utf-8',
    };
  } else {
    const fetchOpts: FetchOptions = {
      userAgent: rules.crawler.userAgent,
      acceptLanguage: rules.crawler.acceptLanguage,
      timeoutMs: rules.crawler.requestTimeoutMs,
      maxRedirects: rules.crawler.maxRedirects,
      maxBytes: rules.crawler.maxHtmlBytes,
      ssrf: ssrfOptions,
      signal: options.signal,
    };
    fetchResult = await fetchWithRedirects(normalized.url, fetchOpts);
    if (!fetchResult.ok && fetchResult.status === 0) {
      throw new AuditFetchError(fetchResult.error ?? 'Unable to reach the target site');
    }
    if (fetchResult.status >= 400) {
      // A 4xx/5xx landing page can still be audited (compliance/SEO of the
      // error page), but we surface the status in the report meta.
      logger(`Target responded with HTTP ${fetchResult.status}; continuing audit of the response body.`);
    }
  }

  const finalUrl = fetchResult.finalUrl;
  const html = fetchResult.body ?? '';
  const $ = parseHtml(html);

  const ctx: EngineContext = {
    auditId,
    inputUrl: normalized.url,
    url: urlObj,
    finalUrl,
    origin: new URL(finalUrl).origin,
    domain: new URL(finalUrl).hostname,
    html,
    fetch: fetchResult,
    rendered: null,
    $,
    rules,
    env,
    deps: options.deps ?? {},
    logger,
    progress: (moduleId, fraction, message) => {
      const base = progressBase(moduleId);
      const weight = PROGRESS_WEIGHTS[moduleId] ?? 0;
      progress.emit('running', base + weight * Math.max(0, Math.min(1, fraction)), moduleId, message);
    },
  };

  /* ── Run modules with isolation ── */
  const moduleResults: Partial<Record<ModuleId, ModuleResult>> = {};
  let elapsedWeight = 0;

  for (const mod of AUDIT_MODULES) {
    const moduleStart = Date.now();
    const weight = rules.scoring.weights[mod.id] ?? 0;
    progress.emit('running', 5 + elapsedWeight, mod.id, `Running ${mod.title}…`);

    try {
      const result = await mod.run(ctx);
      const counts = countItems(result.items);
      const explicit = result.score;
      const score = explicit !== undefined
        ? explicit
        : weight > 0
          ? scoreModule(result.items, rules.scoring.statusPoints)
          : null;

      moduleResults[mod.id] = {
        id: mod.id,
        title: mod.title,
        score,
        weight,
        scored: weight > 0 && score !== null,
        dataStatus: result.dataStatus,
        items: result.items,
        counts,
        data: result.data,
        durationMs: Date.now() - moduleStart,
      };
    } catch (err) {
      // Error isolation: log and continue with the remaining modules.
      const message = err instanceof Error ? err.message : 'Module crashed';
      logger(`Module ${mod.id} failed: ${message}`);
      moduleResults[mod.id] = emptyModuleResult(mod.id, rules, message);
    }

    elapsedWeight += PROGRESS_WEIGHTS[mod.id] ?? 0;
    progress.completed.push(mod.id);
    progress.emit('running', 5 + elapsedWeight, null, `${mod.title} complete`);
  }

  /* ── Aggregate scoring ── */
  const { score: overallScore, moduleScores, excludedModules, effectiveWeights } = calculateOverallScore(
    moduleResults,
    rules.scoring.weights,
  );
  const grade = scoreToGrade(overallScore);

  const totals = { passed: 0, warnings: 0, errors: 0, notConfigured: 0 };
  const moduleSummaries: SummaryData['moduleScores'] = [];
  for (const id of MODULE_ORDER) {
    if (id === 'summary') continue;
    const m = moduleResults[id];
    if (!m) continue;
    totals.passed += m.counts.passed;
    totals.warnings += m.counts.warnings;
    totals.errors += m.counts.errors;
    totals.notConfigured += m.counts.notConfigured;
    moduleSummaries.push({
      id,
      title: m.title,
      score: m.score,
      weight: m.weight,
      scored: m.scored,
      dataStatus: m.dataStatus,
      counts: m.counts,
    });
  }

  const topPriorities: AuditPriority[] = buildTopPriorities(moduleResults, rules, rules.scoring.topPrioritiesLimit);

  /* ── Summary module ── */
  const summaryData: SummaryData = {
    overallScore,
    grade,
    totals,
    moduleScores: moduleSummaries,
  };

  const summaryItems: AuditItem[] = [];
  summaryItems.push({
    id: 'summary.overallScore',
    label: 'Overall SEO score',
    status: overallScore === null ? 'not_configured' : overallScore >= rules.scoring.bands.good ? 'pass' : overallScore >= rules.scoring.bands.needsImprovement ? 'warning' : 'error',
    weight: 1,
    message:
      overallScore === null
        ? 'Overall score could not be computed.'
        : `Overall score ${overallScore}/100 (grade ${grade}).`,
    details: { overallScore, grade, effectiveWeights, excludedModules },
    recommendation: 'Work through the top priorities below, starting with the highest-impact errors.',
  });
  summaryItems.push({
    id: 'summary.errors',
    label: 'Critical issues',
    status: totals.errors === 0 ? 'pass' : 'error',
    weight: 1,
    message: totals.errors === 0 ? 'No errors detected.' : `${totals.errors} error(s) require attention.`,
    details: { errors: totals.errors },
    recommendation: 'Resolve all error-level findings first.',
  });
  summaryItems.push({
    id: 'summary.warnings',
    label: 'Warnings',
    status: totals.warnings === 0 ? 'pass' : 'warning',
    weight: 1,
    message: totals.warnings === 0 ? 'No warnings detected.' : `${totals.warnings} warning(s) to review.`,
    details: { warnings: totals.warnings },
    recommendation: 'Address warnings to improve the overall score.',
  });

  const summaryResult: ModuleResult<SummaryData> = {
    id: 'summary',
    title: 'Summary',
    score: overallScore,
    weight: 0,
    scored: false,
    dataStatus: aggregateDataStatus(
      moduleSummaries.filter((m) => m.weight > 0).map((m) => m.dataStatus),
    ),
    items: summaryItems,
    counts: countItems(summaryItems),
    data: summaryData,
    durationMs: 0,
  };
  moduleResults.summary = summaryResult as ModuleResult;

  const completedAt = new Date().toISOString();
  const report: AuditReport = {
    id: auditId,
    url: normalized.url,
    finalUrl,
    domain: new URL(finalUrl).hostname,
    status: 'completed',
    score: overallScore,
    grade,
    createdAt,
    completedAt,
    durationMs: Date.now() - startedAt,
    modules: moduleResults as Record<ModuleId, ModuleResult>,
    topPriorities,
    scoring: {
      formula: 'overall = round(Σ(moduleScore × weight) / Σ(weights)) over modules with numeric scores',
      weights: Object.fromEntries(MODULE_ORDER.map((id) => [id, rules.scoring.weights[id] ?? 0])),
      moduleScores,
      excludedModules,
      dataSources: Object.fromEntries(
        MODULE_ORDER.map((id) => [id, moduleResults[id]?.dataStatus ?? 'not_configured']),
      ),
    },
    meta: {
      userAgent: rules.crawler.userAgent,
      rulesVersion: rules.version,
      targetOrigin: new URL(finalUrl).origin,
      allowInternalTargets: ssrfOptions.allowInternalTargets,
      engineVersion: ENGINE_VERSION,
    },
  };

  progress.emit('completed', 100, null, `Audit complete — score ${overallScore ?? '—'}/100`);
  return { report };
}

function progressBase(moduleId: ModuleId): number {
  let base = 5;
  for (const id of MODULE_ORDER) {
    if (id === moduleId) return base;
    base += PROGRESS_WEIGHTS[id] ?? 0;
  }
  return base;
}

export class AuditInputError extends Error {
  readonly code = 'INVALID_INPUT';
  constructor(message: string) {
    super(message);
    this.name = 'AuditInputError';
  }
}

export class AuditFetchError extends Error {
  readonly code = 'FETCH_FAILED';
  constructor(message: string) {
    super(message);
    this.name = 'AuditFetchError';
  }
}
