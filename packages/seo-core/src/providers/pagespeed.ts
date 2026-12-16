import type { MetricValue, PageSpeedData, StrategyMetrics, CwvRating } from '../types.js';
import type { SeoRules } from '../rules.js';

export interface PsiMetric {
  percentile?: number;
  category?: string;
}

export interface PsiResponse {
  lighthouseResult?: {
    categories?: { performance?: { score?: number } };
    audits?: Record<string, { numericValue?: number; score?: number }>;
  };
  loadingExperience?: {
    metrics?: Record<string, PsiMetric>;
    overall_category?: string;
  };
  error?: { code?: number; message?: string };
}

export function ratingFor(value: number | null, threshold: { good: number; needsImprovement: number }): CwvRating {
  if (value === null || Number.isNaN(value)) return 'unknown';
  if (value <= threshold.good) return 'good';
  if (value <= threshold.needsImprovement) return 'needs-improvement';
  return 'poor';
}

function formatMs(ms: number | null): string | null {
  if (ms === null) return null;
  return ms >= 1000 ? `${(ms / 1000).toFixed(2)} s` : `${Math.round(ms)} ms`;
}

function makeMetric(
  value: number | null,
  unit: MetricValue['unit'],
  threshold: { good: number; needsImprovement: number },
  source: MetricValue['source'],
): MetricValue {
  return {
    value,
    unit,
    rating: ratingFor(value, threshold),
    display: unit === 'ms' ? formatMs(value) : value === null ? null : String(Number(value.toFixed(3))),
    source,
  };
}

function emptyMetric(threshold: { good: number; needsImprovement: number }): MetricValue {
  return makeMetric(null, 'ms', threshold, 'none');
}

export function mapPsiResponse(
  psi: PsiResponse,
  strategy: 'mobile' | 'desktop',
  rules: SeoRules,
): StrategyMetrics {
  const t = rules.pageSpeed.thresholds;
  const lh = psi.lighthouseResult;
  const field = psi.loadingExperience?.metrics ?? {};

  const performanceScore = typeof lh?.categories?.performance?.score === 'number'
    ? Math.round(lh.categories.performance.score * 100)
    : null;

  // CrUX field data takes precedence when available (real-user p75).
  const cruxLcp = field.LARGEST_CONTENTFUL_PAINT_MS?.percentile ?? null;
  const cruxInp = field.INTERACTION_TO_NEXT_PAINT?.percentile ?? null;
  const cruxClsRaw = field.CUMULATIVE_LAYOUT_SHIFT_SCORE?.percentile ?? null;
  // CrUX reports CLS × 100 (e.g. 10 means 0.10)
  const cruxCls = cruxClsRaw !== null ? cruxClsRaw / 100 : null;
  const cruxFcp = field.FIRST_CONTENTFUL_PAINT_MS?.percentile ?? null;
  const cruxTtfb = field.EXPERIMENTAL_TIME_TO_FIRST_BYTE?.percentile ?? null;

  // Lab data fallbacks from Lighthouse audits.
  const audits = lh?.audits ?? {};
  const labLcp = audits['largest-contentful-paint']?.numericValue ?? null;
  const labInp = audits['experimental-interaction-to-next-paint']?.numericValue
    ?? audits['total-blocking-time']?.numericValue
    ?? null;
  const labCls = audits['cumulative-layout-shift']?.numericValue ?? null;
  const labFcp = audits['first-contentful-paint']?.numericValue ?? null;
  const labTtfb = audits['server-response-time']?.numericValue ?? null;

  const pick = <T,>(crux: T | null, lab: T | null): { value: T | null; source: MetricValue['source'] } => {
    if (crux !== null && crux !== undefined) return { value: crux, source: 'crux' };
    if (lab !== null && lab !== undefined) return { value: lab, source: 'lab' };
    return { value: null, source: 'none' };
  };

  const lcp = pick(cruxLcp, labLcp);
  const inp = pick(cruxInp, labInp);
  const cls = pick(cruxCls, labCls);
  const fcp = pick(cruxFcp, labFcp);
  const ttfb = pick(cruxTtfb, labTtfb);

  const hasAny = performanceScore !== null || lcp.value !== null || inp.value !== null || cls.value !== null;

  return {
    strategy,
    performanceScore,
    metrics: {
      lcp: makeMetric(lcp.value, 'ms', t.lcp, lcp.source),
      inp: makeMetric(inp.value, 'ms', t.inp, inp.source),
      cls: makeMetric(cls.value, 'score', t.cls, cls.source),
      fcp: makeMetric(fcp.value, 'ms', t.fcp, fcp.source),
      ttfb: makeMetric(ttfb.value, 'ms', t.ttfb, ttfb.source),
    },
    source: hasAny ? 'live_api' : 'error',
    originSummary: psi.loadingExperience?.overall_category
      ? { overallCategory: psi.loadingExperience.overall_category }
      : null,
  };
}

export function emptyStrategy(strategy: 'mobile' | 'desktop', rules: SeoRules, error?: string): StrategyMetrics {
  const t = rules.pageSpeed.thresholds;
  return {
    strategy,
    performanceScore: null,
    metrics: {
      lcp: emptyMetric(t.lcp),
      inp: emptyMetric(t.inp),
      cls: emptyMetric(t.cls),
      fcp: emptyMetric(t.fcp),
      ttfb: emptyMetric(t.ttfb),
    },
    source: error ? 'error' : 'not_configured',
    originSummary: null,
    error,
  };
}

/** Calls PageSpeed Insights API v5 for one strategy. */
export async function fetchPsiStrategy(
  url: string,
  strategy: 'mobile' | 'desktop',
  rules: SeoRules,
  env: Record<string, string | undefined>,
): Promise<StrategyMetrics> {
  const apiKey = env[rules.pageSpeed.apiKeyEnv] || env.PAGESPEED_API_KEY;
  const params = new URLSearchParams({ url, strategy });
  params.set('category', 'performance');
  if (apiKey) params.set('key', apiKey);

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), rules.pageSpeed.timeoutMs);
  try {
    const res = await fetch(`${rules.pageSpeed.apiEndpoint}?${params.toString()}`, {
      signal: controller.signal,
      headers: { Accept: 'application/json' },
    });
    const json = (await res.json()) as PsiResponse;
    if (!res.ok || json.error) {
      return emptyStrategy(strategy, rules, json.error?.message ?? `PSI API returned HTTP ${res.status}`);
    }
    return mapPsiResponse(json, strategy, rules);
  } catch (err) {
    return emptyStrategy(strategy, rules, err instanceof Error ? err.message : 'PSI request failed');
  } finally {
    clearTimeout(timer);
  }
}
