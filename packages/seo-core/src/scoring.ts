import type {
  AuditItem,
  AuditPriority,
  ModuleCounts,
  ModuleId,
  ModuleResult,
  AuditReport,
  DataStatus,
} from './types.js';
import { MODULE_ORDER } from './types.js';
import type { SeoRules } from './rules.js';

export const MODULE_TITLES: Record<ModuleId, string> = {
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

export const ENGINE_VERSION = '1.0.0';

/** Items with these statuses are excluded from the module score denominator. */
export function countItems(items: AuditItem[]): ModuleCounts {
  const counts: ModuleCounts = { passed: 0, warnings: 0, errors: 0, notConfigured: 0 };
  for (const item of items) {
    switch (item.status) {
      case 'pass': counts.passed++; break;
      case 'warning': counts.warnings++; break;
      case 'error': counts.errors++; break;
      case 'not_configured': counts.notConfigured++; break;
    }
  }
  return counts;
}

/**
 * Module score = earned points / attainable points, where each item's
 * status maps to a fraction (pass=1, warning=0.5, error=0). `not_configured`
 * items are excluded from both numerator and denominator so a missing API
 * key never artificially lowers a technical score. Returns null when there
 * are no scored items.
 */
export function scoreModule(
  items: AuditItem[],
  statusPoints: SeoRules['scoring']['statusPoints'],
): number | null {
  let earned = 0;
  let attainable = 0;
  for (const item of items) {
    const points = statusPoints[item.status];
    if (points === null || points === undefined) continue; // not_configured
    const weight = item.weight ?? 1;
    earned += points * weight;
    attainable += weight;
  }
  if (attainable === 0) return null;
  return Math.round((earned / attainable) * 100);
}

/**
 * Overall score = Σ(moduleScore × weight) / Σ(weights of modules that have a
 * numeric score). Modules with null score (informational or fully
 * not_configured) are excluded and reported in `excludedModules` so the
 * arithmetic stays transparent.
 */
export function calculateOverallScore(
  modules: Partial<Record<ModuleId, Pick<ModuleResult, 'id' | 'score' | 'weight' | 'scored' | 'dataStatus'>>>,
  weights: Record<ModuleId, number>,
): {
  score: number | null;
  moduleScores: Record<string, number | null>;
  excludedModules: string[];
  effectiveWeights: Record<string, number>;
} {
  let weightedSum = 0;
  let totalWeight = 0;
  const moduleScores: Record<string, number | null> = {};
  const excludedModules: string[] = [];
  const effectiveWeights: Record<string, number> = {};

  for (const id of MODULE_ORDER) {
    const mod = modules[id];
    const weight = weights[id] ?? 0;
    const score = mod?.score ?? null;
    moduleScores[id] = score;

    if (weight <= 0) {
      excludedModules.push(id);
      continue;
    }
    if (score === null) {
      // Scored module with no measurable items (e.g. all not_configured)
      excludedModules.push(id);
      continue;
    }
    effectiveWeights[id] = weight;
    weightedSum += score * weight;
    totalWeight += weight;
  }

  if (totalWeight === 0) {
    return { score: null, moduleScores, excludedModules, effectiveWeights };
  }

  // Renormalize to the 0–100 scale over the weights that actually counted.
  const raw = weightedSum / totalWeight;
  return {
    score: Math.round(raw),
    moduleScores,
    excludedModules,
    effectiveWeights,
  };
}

export function scoreToGrade(score: number | null): AuditReport['grade'] {
  if (score === null) return null;
  if (score >= 90) return 'A';
  if (score >= 80) return 'B';
  if (score >= 70) return 'C';
  if (score >= 50) return 'D';
  return 'F';
}

export function scoreBand(score: number | null, bands: SeoRules['scoring']['bands']): 'good' | 'needs_improvement' | 'poor' | 'unknown' {
  if (score === null) return 'unknown';
  if (score >= bands.good) return 'good';
  if (score >= bands.needsImprovement) return 'needs_improvement';
  return 'poor';
}

/**
 * Ranks failed/warning items by severity × module impact × item weight.
 * Returns at most `limit` (default 5) actionable priorities.
 */
export function buildTopPriorities(
  modules: Partial<Record<ModuleId, ModuleResult>>,
  rules: SeoRules,
  limit = 5,
): AuditPriority[] {
  const priorities: AuditPriority[] = [];
  const severityRank = rules.priorities.severityRank;
  const moduleImpact = rules.priorities.moduleImpact;

  for (const id of MODULE_ORDER) {
    const mod = modules[id];
    if (!mod) continue;
    const impactFactor = moduleImpact[id] ?? 0.5;
    for (const item of mod.items) {
      if (item.status !== 'error' && item.status !== 'warning') continue;
      const severity = severityRank[item.status] ?? 0;
      const itemWeight = item.weight ?? 1;
      const impactScore = severity * impactFactor * itemWeight;
      priorities.push({
        id: `${id}:${item.id}`,
        module: id,
        moduleTitle: mod.title,
        itemId: item.id,
        severity: item.status,
        title: item.label,
        message: item.message,
        impact: impactScore >= 2.4 ? 'high' : impactScore >= 1.2 ? 'medium' : 'low',
        impactScore: Number(impactScore.toFixed(3)),
        recommendation: item.recommendation ?? 'Review this item and apply the recommended SEO fix.',
      });
    }
  }

  priorities.sort((a, b) => {
    if (b.impactScore !== a.impactScore) return b.impactScore - a.impactScore;
    // Errors before warnings on ties
    if (a.severity !== b.severity) return a.severity === 'error' ? -1 : 1;
    return a.id.localeCompare(b.id);
  });

  return priorities.slice(0, limit);
}

/** Weighted score helper for external/API-driven modules (PageSpeed, Accessibility). */
export function weightedScore(
  parts: Array<{ score: number | null; weight: number }>,
): number | null {
  let sum = 0;
  let total = 0;
  for (const p of parts) {
    if (p.score === null) continue;
    sum += p.score * p.weight;
    total += p.weight;
  }
  if (total === 0) return null;
  return Math.round(sum / total);
}

export function clampScore(n: number): number {
  if (Number.isNaN(n)) return 0;
  return Math.max(0, Math.min(100, Math.round(n)));
}

export function aggregateDataStatus(statuses: DataStatus[]): DataStatus {
  if (statuses.length === 0) return 'live';
  if (statuses.includes('error')) return 'error';
  if (statuses.every((s) => s === 'not_configured')) return 'not_configured';
  if (statuses.includes('baseline_fallback')) return 'baseline_fallback';
  if (statuses.includes('live_api')) return 'live_api';
  return 'live';
}
