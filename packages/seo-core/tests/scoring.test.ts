import { describe, expect, it } from 'vitest';
import {
  aggregateDataStatus,
  buildTopPriorities,
  calculateOverallScore,
  clampScore,
  countItems,
  scoreBand,
  scoreModule,
  scoreToGrade,
  weightedScore,
} from '../src/scoring.js';
import { loadRules, validateRules, RulesValidationError } from '../src/rules.js';
import type { AuditItem, ModuleId, ModuleResult } from '../src/types.js';

const rules = loadRules();
const points = rules.scoring.statusPoints;

function item(status: AuditItem['status'], weight = 1): AuditItem {
  return { id: `test.${Math.random()}`, label: 'Test', status, message: '', weight };
}

describe('countItems', () => {
  it('counts every status bucket', () => {
    const counts = countItems([item('pass'), item('pass'), item('warning'), item('error'), item('not_configured')]);
    expect(counts).toEqual({ passed: 2, warnings: 1, errors: 1, notConfigured: 1 });
  });

  it('returns zeros for an empty list', () => {
    expect(countItems([])).toEqual({ passed: 0, warnings: 0, errors: 0, notConfigured: 0 });
  });
});

describe('scoreModule', () => {
  it('returns 100 when all items pass', () => {
    expect(scoreModule([item('pass'), item('pass')], points)).toBe(100);
  });

  it('returns 0 when all items error', () => {
    expect(scoreModule([item('error'), item('error')], points)).toBe(0);
  });

  it('awards half credit for warnings', () => {
    expect(scoreModule([item('pass'), item('warning')], points)).toBe(75);
  });

  it('applies item weights', () => {
    // pass weight 3 + error weight 1 => 3/4 = 75
    expect(scoreModule([item('pass', 3), item('error', 1)], points)).toBe(75);
  });

  it('excludes not_configured items from the denominator', () => {
    expect(scoreModule([item('pass'), item('not_configured'), item('not_configured')], points)).toBe(100);
  });

  it('returns null when nothing is scorable', () => {
    expect(scoreModule([item('not_configured')], points)).toBeNull();
    expect(scoreModule([], points)).toBeNull();
  });
});

describe('calculateOverallScore', () => {
  const weights = rules.scoring.weights;

  it('computes the weighted average across scored modules', () => {
    const modules: Partial<Record<ModuleId, Pick<ModuleResult, 'id' | 'score' | 'weight' | 'scored' | 'dataStatus'>>> = {
      seoAnalysis: { id: 'seoAnalysis', score: 100, weight: 20, scored: true, dataStatus: 'live' },
      siteCompliance: { id: 'siteCompliance', score: 80, weight: 20, scored: true, dataStatus: 'live' },
      links: { id: 'links', score: 50, weight: 10, scored: true, dataStatus: 'live' },
      accessibility: { id: 'accessibility', score: 90, weight: 10, scored: true, dataStatus: 'live' },
      socialResults: { id: 'socialResults', score: 100, weight: 5, scored: true, dataStatus: 'live' },
      localSeo: { id: 'localSeo', score: 100, weight: 5, scored: true, dataStatus: 'live' },
      technology: { id: 'technology', score: 100, weight: 5, scored: true, dataStatus: 'live' },
      seoStrategy: { id: 'seoStrategy', score: 100, weight: 5, scored: true, dataStatus: 'live' },
    };
    const result = calculateOverallScore(modules, weights);
    // Weights: 20+20+10+10+5+5+5+5 = 80
    // Sum: 2000+1600+500+900+500+500+500+500 = 7000 -> 7000/80 = 87.5 -> 88
    expect(result.score).toBe(88);
    expect(result.effectiveWeights).toEqual({
      seoAnalysis: 20, siteCompliance: 20, links: 10, accessibility: 10,
      socialResults: 5, localSeo: 5, technology: 5, seoStrategy: 5,
    });
  });

  it('renormalises when a weighted module has a null score', () => {
    const modules = {
      seoAnalysis: { id: 'seoAnalysis' as const, score: 100, weight: 20, scored: true, dataStatus: 'live' as const },
      siteCompliance: { id: 'siteCompliance' as const, score: null, weight: 20, scored: false, dataStatus: 'not_configured' as const },
    };
    const result = calculateOverallScore(modules, weights);
    // Only seoAnalysis counted -> 100, siteCompliance excluded
    expect(result.score).toBe(100);
    expect(result.excludedModules).toContain('siteCompliance');
    expect(result.effectiveWeights).toEqual({ seoAnalysis: 20 });
  });

  it('excludes informational modules with zero weight', () => {
    const modules = {
      seoAnalysis: { id: 'seoAnalysis' as const, score: 80, weight: 20, scored: true, dataStatus: 'live' as const },
      domainAnalytics: { id: 'domainAnalytics' as const, score: 10, weight: 0, scored: false, dataStatus: 'not_configured' as const },
    };
    const result = calculateOverallScore(modules, weights);
    expect(result.score).toBe(80);
    expect(result.excludedModules).toContain('domainAnalytics');
  });

  it('returns null when no module has a score', () => {
    const result = calculateOverallScore({}, weights);
    expect(result.score).toBeNull();
  });

  it('matches the documented 20/20/20/10/10/5/5/5/5 weighting', () => {
    expect(weights.seoAnalysis).toBe(20);
    expect(weights.siteCompliance).toBe(20);
    expect(weights.pageSpeed).toBe(20);
    expect(weights.links).toBe(10);
    expect(weights.accessibility).toBe(10);
    expect(weights.socialResults).toBe(5);
    expect(weights.localSeo).toBe(5);
    expect(weights.technology).toBe(5);
    expect(weights.seoStrategy).toBe(5);
    expect(weights.domainAnalytics).toBe(0);
    expect(weights.keywordsRankings).toBe(0);
  });
});

describe('scoreToGrade / scoreBand', () => {
  it('maps scores to letter grades', () => {
    expect(scoreToGrade(95)).toBe('A');
    expect(scoreToGrade(85)).toBe('B');
    expect(scoreToGrade(70)).toBe('C');
    expect(scoreToGrade(55)).toBe('D');
    expect(scoreToGrade(20)).toBe('F');
    expect(scoreToGrade(null)).toBeNull();
  });

  it('maps scores to bands', () => {
    expect(scoreBand(70, rules.scoring.bands)).toBe('good');
    expect(scoreBand(69, rules.scoring.bands)).toBe('needs_improvement');
    expect(scoreBand(40, rules.scoring.bands)).toBe('needs_improvement');
    expect(scoreBand(39, rules.scoring.bands)).toBe('poor');
    expect(scoreBand(null, rules.scoring.bands)).toBe('unknown');
  });
});

describe('buildTopPriorities', () => {
  it('ranks errors above warnings and caps at the limit', () => {
    const modules: Partial<Record<ModuleId, ModuleResult>> = {
      seoAnalysis: {
        id: 'seoAnalysis', title: 'SEO Analysis', score: 50, weight: 20, scored: true, dataStatus: 'live',
        counts: { passed: 0, warnings: 1, errors: 1, notConfigured: 0 }, data: null, durationMs: 0,
        items: [
          { id: 'seo.title', label: 'Title tag', status: 'error', message: 'Missing title', weight: 3, recommendation: 'Add a title' },
          { id: 'seo.desc', label: 'Meta description', status: 'warning', message: 'Too short', weight: 2, recommendation: 'Lengthen it' },
        ],
      },
      siteCompliance: {
        id: 'siteCompliance', title: 'Site Compliance', score: 0, weight: 20, scored: true, dataStatus: 'live',
        counts: { passed: 0, warnings: 0, errors: 1, notConfigured: 0 }, data: null, durationMs: 0,
        items: [
          { id: 'compliance.https', label: 'HTTPS', status: 'error', message: 'No HTTPS', weight: 3, recommendation: 'Enable HTTPS' },
        ],
      },
    };

    const priorities = buildTopPriorities(modules, rules, 5);
    expect(priorities.length).toBe(3);
    expect(priorities[0]!.severity).toBe('error');
    expect(priorities.every((p) => p.recommendation.length > 0)).toBe(true);
    // Errors have impact >= warnings
    const firstWarningIndex = priorities.findIndex((p) => p.severity === 'warning');
    const lastErrorIndex = priorities.map((p) => p.severity).lastIndexOf('error');
    expect(lastErrorIndex).toBeLessThan(firstWarningIndex);
  });

  it('respects the limit', () => {
    const modules: Partial<Record<ModuleId, ModuleResult>> = {
      seoAnalysis: {
        id: 'seoAnalysis', title: 'SEO Analysis', score: 0, weight: 20, scored: true, dataStatus: 'live',
        counts: { passed: 0, warnings: 0, errors: 8, notConfigured: 0 }, data: null, durationMs: 0,
        items: Array.from({ length: 8 }, (_, i) => ({ id: `x${i}`, label: `X${i}`, status: 'error' as const, message: 'bad', weight: 1 })),
      },
    };
    expect(buildTopPriorities(modules, rules, 5)).toHaveLength(5);
  });

  it('assigns impact levels based on severity, module impact and item weight', () => {
    const modules: Partial<Record<ModuleId, ModuleResult>> = {
      technology: {
        id: 'technology', title: 'Technology', score: 0, weight: 5, scored: true, dataStatus: 'live',
        counts: { passed: 0, warnings: 1, errors: 0, notConfigured: 0 }, data: null, durationMs: 0,
        items: [{ id: 'tech.x', label: 'Low impact', status: 'warning', message: 'meh', weight: 1 }],
      },
    };
    const p = buildTopPriorities(modules, rules, 5)[0]!;
    // severity 2 * moduleImpact 0.4 * weight 1 = 0.8 -> low
    expect(p.impact).toBe('low');
  });
});

describe('weightedScore / clampScore / aggregateDataStatus', () => {
  it('computes a weighted score and skips nulls', () => {
    expect(weightedScore([{ score: 100, weight: 1 }, { score: 50, weight: 1 }])).toBe(75);
    expect(weightedScore([{ score: null, weight: 2 }, { score: 80, weight: 1 }])).toBe(80);
    expect(weightedScore([{ score: null, weight: 1 }])).toBeNull();
  });

  it('clamps scores to 0..100', () => {
    expect(clampScore(150)).toBe(100);
    expect(clampScore(-5)).toBe(0);
    expect(clampScore(Number.NaN)).toBe(0);
  });

  it('aggregates data statuses conservatively', () => {
    expect(aggregateDataStatus(['live', 'live'])).toBe('live');
    expect(aggregateDataStatus(['live', 'not_configured'])).toBe('live');
    expect(aggregateDataStatus(['not_configured', 'not_configured'])).toBe('not_configured');
    expect(aggregateDataStatus(['live', 'baseline_fallback'])).toBe('baseline_fallback');
    expect(aggregateDataStatus(['live', 'error'])).toBe('error');
  });
});

describe('validateRules', () => {
  it('accepts the shipped rules file', () => {
    expect(() => validateRules(rules)).not.toThrow();
  });

  it('rejects weights that do not sum to 100', () => {
    const broken = JSON.parse(JSON.stringify(rules));
    broken.scoring.weights.seoAnalysis = 99;
    expect(() => validateRules(broken)).toThrow(RulesValidationError);
  });

  it('rejects missing required sections', () => {
    expect(() => validateRules({})).toThrow(RulesValidationError);
    expect(() => validateRules(null)).toThrow(RulesValidationError);
  });

  it('rejects inverted title length bounds', () => {
    const broken = JSON.parse(JSON.stringify(rules));
    broken.seoAnalysis.title.minLength = 100;
    broken.seoAnalysis.title.maxLength = 10;
    expect(() => validateRules(broken)).toThrow(RulesValidationError);
  });
});
