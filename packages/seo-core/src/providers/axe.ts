import type { AxeStrategyResult, AxeViolation, EngineContext } from '../types.js';

export interface AxeRunResult {
  violations: Array<{
    id: string;
    impact: string | null;
    help: string;
    description: string;
    helpUrl: string;
    tags: string[];
    nodes: Array<{ html: string; target: unknown; failureSummary?: string }>;
  }>;
  passes: Array<{ id: string }>;
  incomplete: Array<{ id: string }>;
}

export function normalizeImpact(impact: string | null | undefined): AxeViolation['impact'] {
  if (impact === 'critical' || impact === 'serious' || impact === 'moderate' || impact === 'minor') return impact;
  return null;
}

export function mapAxeResult(
  raw: AxeRunResult,
  strategy: 'mobile' | 'desktop',
  rules: EngineContext['rules'],
): AxeStrategyResult {
  const violations: AxeViolation[] = raw.violations.slice(0, rules.accessibility.maxIssuesReported).map((v) => ({
    id: v.id,
    impact: normalizeImpact(v.impact),
    help: v.help,
    description: v.description,
    helpUrl: v.helpUrl,
    tags: v.tags ?? [],
    nodes: (v.nodes ?? []).slice(0, 10).map((n) => ({
      html: typeof n.html === 'string' ? n.html.slice(0, 500) : '',
      target: Array.isArray(n.target) ? n.target.map(String) : [String(n.target ?? '')],
      failureSummary: n.failureSummary,
    })),
  }));

  const counts = { critical: 0, serious: 0, moderate: 0, minor: 0 };
  for (const v of violations) {
    if (v.impact) counts[v.impact]++;
  }

  return {
    strategy,
    engine: 'axe-core',
    violations,
    counts,
    passes: raw.passes?.length ?? 0,
    incomplete: raw.incomplete?.length ?? 0,
  };
}

export function emptyAxeResult(strategy: 'mobile' | 'desktop', error?: string): AxeStrategyResult {
  return {
    strategy,
    engine: 'none',
    violations: [],
    counts: { critical: 0, serious: 0, moderate: 0, minor: 0 },
    passes: 0,
    incomplete: 0,
    error,
  };
}

/** Categorise violations into the buckets shown on the dashboard. */
export function categorizeViolations(violations: AxeViolation[]): {
  contrast: number;
  formLabels: number;
  aria: number;
  tapTargets: number;
  landmarks: number;
  other: number;
} {
  const summary = { contrast: 0, formLabels: 0, aria: 0, tapTargets: 0, landmarks: 0, other: 0 };
  for (const v of violations) {
    const id = v.id.toLowerCase();
    if (id.includes('color-contrast')) summary.contrast++;
    else if (id.includes('label') || id.includes('form-field-multiple-labels')) summary.formLabels++;
    else if (id.includes('aria') || id.includes('role')) summary.aria++;
    else if (id.includes('target-size') || id.includes('tap')) summary.tapTargets++;
    else if (id.includes('landmark') || id.includes('region') || id.includes('page-has-heading-one') || id.includes('bypass')) summary.landmarks++;
    else summary.other++;
  }
  return summary;
}

/** Computes a 0–100 accessibility score from weighted violation counts. */
export function scoreAxeResult(
  result: AxeStrategyResult,
  weights: Record<'critical' | 'serious' | 'moderate' | 'minor', number>,
): number | null {
  if (result.engine !== 'axe-core') return null;
  const totalChecks = result.passes + result.violations.length;
  if (totalChecks === 0) return null;
  let penalty = 0;
  for (const v of result.violations) {
    const w = v.impact ? weights[v.impact] ?? 0.5 : 0.25;
    // Each violated rule costs proportionally to the number of affected nodes.
    penalty += w * Math.min(3, 1 + Math.log2(Math.max(1, v.nodes.length)));
  }
  // Normalise against the total number of rules evaluated.
  const raw = 100 - (penalty / Math.max(totalChecks, 1)) * 100;
  return Math.max(0, Math.min(100, Math.round(raw)));
}
