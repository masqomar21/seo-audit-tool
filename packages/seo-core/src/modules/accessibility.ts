import type {
  AccessibilityData,
  AuditItem,
  AxeStrategyResult,
  AxeViolation,
  EngineContext,
  ModuleDefinition,
} from '../types.js';
import { categorizeViolations, emptyAxeResult, scoreAxeResult } from '../providers/axe.js';
import { weightedScore } from '../scoring.js';

type Impact = 'critical' | 'serious' | 'moderate' | 'minor';

export const accessibilityModule: ModuleDefinition<AccessibilityData> = {
  id: 'accessibility',
  title: 'Accessibility',
  scored: true,
  async run(ctx) {
    const { rules, env, finalUrl } = ctx;
    const cfg = rules.accessibility;
    const items: AuditItem[] = [];

    const strategies: Record<'mobile' | 'desktop', AxeStrategyResult> = {
      mobile: emptyAxeResult('mobile'),
      desktop: emptyAxeResult('desktop'),
    };

    let engineUnavailableReason: string | null = null;

    if (ctx.deps.axe) {
      ctx.progress('accessibility', 0.2, 'Running axe-core accessibility scan (mobile & desktop)');
      try {
        const results = await ctx.deps.axe(finalUrl, rules, env);
        strategies.mobile = results.mobile;
        strategies.desktop = results.desktop;
      } catch (err) {
        engineUnavailableReason = err instanceof Error ? err.message : 'axe-core run failed';
        strategies.mobile = emptyAxeResult('mobile', engineUnavailableReason);
        strategies.desktop = emptyAxeResult('desktop', engineUnavailableReason);
      }
    } else {
      engineUnavailableReason = 'Headless browser (Playwright + @axe-core/playwright) is not available in this environment.';
    }

    const mobile = strategies.mobile;
    const desktop = strategies.desktop;
    const ran = mobile.engine === 'axe-core' || desktop.engine === 'axe-core';

    // Merge violations across strategies by rule id, keeping the worst impact.
    const merged = new Map<string, AxeViolation & { strategies: string[] }>();
    for (const result of [mobile, desktop]) {
      for (const v of result.violations) {
        const existing = merged.get(v.id);
        if (existing) {
          if (!existing.strategies.includes(result.strategy)) existing.strategies.push(result.strategy);
          const rank = { critical: 4, serious: 3, moderate: 2, minor: 1 } as Record<string, number>;
          if ((rank[v.impact ?? ''] ?? 0) > (rank[existing.impact ?? ''] ?? 0)) existing.impact = v.impact;
          if (v.nodes.length > existing.nodes.length) existing.nodes = v.nodes;
        } else {
          merged.set(v.id, { ...v, strategies: [result.strategy] });
        }
      }
    }
    const allViolations = [...merged.values()];

    const grouped: AccessibilityData['grouped'] = { critical: [], serious: [], moderate: [], minor: [] };
    for (const v of allViolations) {
      const impact: Impact = v.impact ?? 'minor';
      grouped[impact].push(v);
    }

    const summary = categorizeViolations(allViolations);
    const totalViolations = allViolations.length;

    if (!ran) {
      items.push({
        id: 'a11y.engine',
        label: 'Accessibility engine (axe-core)',
        status: 'not_configured',
        weight: 1,
        message: `Accessibility scan not run: ${engineUnavailableReason}`,
        details: { engine: 'none', reason: engineUnavailableReason },
        recommendation: 'Install Playwright browsers (pnpm exec playwright install chromium) so axe-core can render and audit the page.',
      });
    } else {
      items.push({
        id: 'a11y.critical',
        label: 'Critical accessibility issues',
        status: grouped.critical.length === 0 ? 'pass' : 'error',
        weight: 3,
        message: grouped.critical.length === 0
          ? 'No critical axe-core violations detected.'
          : `${grouped.critical.length} critical violation(s): ${grouped.critical.slice(0, 3).map((v) => v.id).join(', ')}.`,
        details: { count: grouped.critical.length, rules: grouped.critical.map((v) => v.id) },
        recommendation: 'Fix critical violations first — they usually block assistive technology from using the page.',
      });
      items.push({
        id: 'a11y.serious',
        label: 'Serious accessibility issues',
        status: grouped.serious.length === 0 ? 'pass' : 'warning',
        weight: 2,
        message: grouped.serious.length === 0
          ? 'No serious axe-core violations detected.'
          : `${grouped.serious.length} serious violation(s): ${grouped.serious.slice(0, 3).map((v) => v.id).join(', ')}.`,
        details: { count: grouped.serious.length, rules: grouped.serious.map((v) => v.id) },
        recommendation: 'Address serious issues such as missing form labels and insufficient colour contrast.',
      });
      items.push({
        id: 'a11y.moderate',
        label: 'Moderate accessibility issues',
        status: grouped.moderate.length === 0 ? 'pass' : 'warning',
        weight: 1,
        message: grouped.moderate.length === 0
          ? 'No moderate axe-core violations detected.'
          : `${grouped.moderate.length} moderate violation(s).`,
        details: { count: grouped.moderate.length, rules: grouped.moderate.map((v) => v.id) },
        recommendation: 'Review moderate issues (ARIA usage, landmark structure, tap targets) during the next iteration.',
      });
      items.push({
        id: 'a11y.contrast',
        label: 'Colour contrast',
        status: summary.contrast === 0 ? 'pass' : 'warning',
        weight: 2,
        message: summary.contrast === 0
          ? 'No colour-contrast violations detected.'
          : `${summary.contrast} colour-contrast rule violation(s) — text may be hard to read.`,
        details: { count: summary.contrast },
        recommendation: 'Ensure text/background contrast meets WCAG AA (4.5:1 for normal text, 3:1 for large text).',
      });
      items.push({
        id: 'a11y.landmarks',
        label: 'Landmarks & page structure',
        status: summary.landmarks === 0 ? 'pass' : 'warning',
        weight: 1,
        message: summary.landmarks === 0
          ? 'Page has proper landmarks and a single H1.'
          : `${summary.landmarks} landmark/structure issue(s) detected.`,
        details: { count: summary.landmarks },
        recommendation: 'Use semantic landmarks (<header>, <nav>, <main>, <footer>) and one <h1>.',
      });
    }

    const score = ran
      ? weightedScore([
          { score: scoreAxeResult(mobile, cfg.impactWeights), weight: 1 },
          { score: scoreAxeResult(desktop, cfg.impactWeights), weight: 1 },
        ])
      : null;

    const data: AccessibilityData = {
      strategies,
      grouped,
      totalViolations,
      distinctRules: totalViolations,
      summary,
    };

    return {
      data,
      items,
      dataStatus: ran ? 'live' : 'not_configured',
      score: ran ? score : null,
    };
  },
};
