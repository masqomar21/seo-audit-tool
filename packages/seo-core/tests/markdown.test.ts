import { describe, expect, it } from 'vitest';
import { markdownFileName, renderAuditMarkdown } from '../src/markdown.js';
import { MODULE_TITLES } from '../src/scoring.js';
import { MODULE_ORDER, type AuditItem, type AuditPriority, type AuditReport, type ModuleId, type ModuleResult } from '../src/types.js';

function item(over: Partial<AuditItem> & { id: string; label: string; status: AuditItem['status'] }): AuditItem {
  return { message: '', ...over };
}

function mod(id: ModuleId, over: Partial<ModuleResult> = {}): ModuleResult {
  return {
    id,
    title: id,
    score: 80,
    weight: 10,
    scored: true,
    dataStatus: 'live',
    items: [],
    counts: { passed: 0, warnings: 0, errors: 0, notConfigured: 0 },
    data: {},
    durationMs: 100,
    ...over,
  };
}

function priority(over: Partial<AuditPriority> & { module: ModuleId; itemId: string }): AuditPriority {
  return {
    id: `${over.module}:${over.itemId}`,
    moduleTitle: over.module,
    severity: 'warning',
    title: 'Check title',
    message: 'Check message',
    impact: 'high',
    impactScore: 2.5,
    recommendation: 'Do the thing',
    ...over,
  };
}

const REPORT: AuditReport = {
  id: 'ae89e483-cc08-4457-b68d-ae4d7973f6ac',
  url: 'https://masqomar.com',
  finalUrl: 'https://masqomar.com/',
  domain: 'masqomar.com',
  status: 'completed',
  score: 84,
  grade: 'B',
  createdAt: '2026-12-16T14:00:00.000Z',
  completedAt: '2026-12-16T14:00:53.000Z',
  durationMs: 53307,
  modules: {
    summary: mod('summary', {
      weight: 0,
      scored: false,
      data: { totals: { passed: 30, warnings: 14, errors: 1, notConfigured: 2 } },
      items: [],
    }),
    links: mod('links', {
      score: 33,
      weight: 10,
      counts: { passed: 1, warnings: 2, errors: 1, notConfigured: 0 },
      items: [
        item({
          id: 'links.broken',
          label: 'Broken links',
          status: 'error',
          message: '6 broken link(s) detected (4 × 4xx, 2 × 5xx).',
          recommendation: 'Fix or remove links returning 4xx/5xx.',
          details: {
            broken: 6,
            checked: 21,
            samples: [
              { href: 'https://linkedin.com/in/masqomar21/', text: 'LinkedIn', status: 999 },
              { href: 'https://www.instagram.com/masqomar.21/', text: 'Instagram', status: 429 },
            ],
          },
        }),
        item({ id: 'links.ok', label: 'Link count', status: 'pass', message: '21 links found.' }),
      ],
    }),
    seoAnalysis: mod('seoAnalysis', {
      score: 84,
      weight: 20,
      counts: { passed: 10, warnings: 1, errors: 0, notConfigured: 0 },
      items: [
        item({
          id: 'seo.metaDescription',
          label: 'Meta description',
          status: 'warning',
          message: 'Meta description is too short (115 chars). Ideal 120–160.',
          recommendation: 'Write a compelling meta description of 120–160 characters.',
        }),
      ],
    }),
    keywordsRankings: mod('keywordsRankings', {
      score: null,
      weight: 0,
      scored: false,
      dataStatus: 'baseline_fallback',
      items: [
        item({
          id: 'keywords.serp',
          label: 'SERP rankings',
          status: 'not_configured',
          message: 'SERPAPI_KEY is not set.',
        }),
      ],
    }),
  } as unknown as Record<ModuleId, ModuleResult>,
  topPriorities: [
    priority({
      module: 'links',
      itemId: 'links.broken',
      severity: 'error',
      title: 'Broken links',
      message: '6 broken link(s) detected (4 × 4xx, 2 × 5xx).',
      recommendation: 'Fix or remove links returning 4xx/5xx.',
      impactScore: 3,
    }),
    priority({
      module: 'seoAnalysis',
      itemId: 'seo.metaDescription',
      title: 'Meta description',
      message: 'Meta description is too short (115 chars).',
      recommendation: 'Write a compelling meta description of 120–160 characters.',
      impactScore: 2.5,
    }),
  ],
  scoring: {
    formula: 'overall = round(Σ(moduleScore × weight) / Σ(weights))',
    weights: { links: 10, seoAnalysis: 20 },
    moduleScores: { links: 33, seoAnalysis: 84 },
    excludedModules: ['summary', 'keywordsRankings'],
    dataSources: { links: 'live', seoAnalysis: 'live' },
  },
  meta: {
    userAgent: 'SEOAuditBot/1.0',
    rulesVersion: '1.0.0',
    targetOrigin: 'https://masqomar.com',
    allowInternalTargets: false,
    engineVersion: '1.0.0',
  },
};

describe('renderAuditMarkdown', () => {
  const md = renderAuditMarkdown(REPORT);
  it('renders a header with score, url and audit id', () => {
    expect(md).toContain('# SEO Audit — masqomar.com');
    expect(md).toContain('**84/100**');
    expect(md).toContain('Grade B');
    expect(md).toContain('https://masqomar.com/');
    expect(md).toContain('`ae89e483-cc08-4457-b68d-ae4d7973f6ac`');
    expect(md).toContain('53.3 s');
  });

  it('summarises pass / warning / error / not-configured totals', () => {
    expect(md).toContain('**1 error(s)**');
    expect(md).toContain('**14 warning(s)**');
    expect(md).toContain('**30 check(s) passed**');
    expect(md).toContain('**2 check(s) not configured**');
  });

  it('renders a module score table with every module', () => {
    expect(md).toContain('| Module | Score | Weight | Data source |');
    expect(md).toContain('| Links | 33 | 10% | `live` | 1 | 2 | 1 | 0 |');
    expect(md).toContain('| Keywords Rankings | — | info | `baseline_fallback` |');
  });

  it('lists every priority under "Need to fix" in order', () => {
    const fixSection = md.slice(md.indexOf('## Need to fix'), md.indexOf('## Checklist'));
    expect(fixSection).toContain('### 1. 🔴 Broken links');
    expect(fixSection).toContain('### 2. 🟠 Meta description');
    expect(fixSection.indexOf('Broken links')).toBeLessThan(fixSection.indexOf('Meta description'));
    expect(fixSection).toContain('- **Severity:** `error`');
    expect(fixSection).toContain('- **Fix:** Fix or remove links returning 4xx/5xx.');
  });

  it('inlines structured evidence from the matching check', () => {
    expect(md).toContain('<summary>Evidence</summary>');
    expect(md).toContain('href: https://linkedin.com/in/masqomar21/');
    expect(md).toContain('status: 999');
    expect(md).toContain('- **broken:** 6');
  });

  it('renders a checklist of non-passing checks only, as tickable boxes', () => {
    const checklist = md.slice(md.indexOf('## Checklist'), md.indexOf('## Setup gaps'));
    expect(checklist).toContain('- [ ] 🔴 **Broken links**');
    expect(checklist).toContain('- [ ] 🟠 **Meta description**');
    expect(checklist).toContain('  - _Fix:_ Write a compelling meta description');
    // passing checks are omitted by default
    expect(checklist).not.toContain('Link count');
  });

  it('separates not_configured checks into a Setup gaps section', () => {
    const gaps = md.slice(md.indexOf('## Setup gaps'));
    expect(gaps).toContain('⚪ **SERP rankings**');
    expect(gaps).toContain('These checks need an API key or integration');
    expect(md.slice(0, md.indexOf('## Setup gaps'))).not.toContain('⚪ **SERP rankings**');
  });

  it('includes passing checks when includePassed is set', () => {
    const withPassed = renderAuditMarkdown(REPORT, { includePassed: true });
    expect(withPassed).toContain('- [x] ✅ **Link count**');
  });

  it('escapes pipes inside table cells so the table never splits', () => {
    const tricky: AuditReport = { ...REPORT, finalUrl: 'https://masqomar.com/a|b' };
    const out = renderAuditMarkdown(tricky);
    expect(out).toContain('| **URL** | https://masqomar.com/a\\|b |');
  });

  it('omits the checklist section when asked', () => {
    const out = renderAuditMarkdown(REPORT, { includeChecklist: false });
    expect(out).not.toContain('## Checklist');
    expect(out).toContain('## Need to fix');
  });

  it('handles a report with no priorities', () => {
    const out = renderAuditMarkdown({ ...REPORT, topPriorities: [] });
    expect(out).toContain('No actionable issues were found');
  });

  it('appends the report URL when provided', () => {
    const out = renderAuditMarkdown(REPORT, { reportUrl: 'https://seo-tools.masqomar.com/report/abc' });
    expect(out).toContain('Report: https://seo-tools.masqomar.com/report/abc');
  });

  it('builds a stable, safe filename', () => {
    expect(markdownFileName(REPORT)).toBe('seo-audit-masqomar.com-ae89e483.md');
    expect(markdownFileName({ domain: 'weird/domain x', id: '1234567890' })).toBe(
      'seo-audit-weird-domain-x-12345678.md',
    );
  });
});

describe('module metadata mirrors', () => {
  it('renders modules in the canonical MODULE_ORDER', () => {
    const out = renderAuditMarkdown(REPORT);
    const order = MODULE_ORDER.filter((id) => id !== 'summary' && REPORT.modules[id]);
    const positions = order.map((id) => out.indexOf(`| ${MODULE_TITLES[id]} |`));
    expect(positions.every((p) => p >= 0)).toBe(true);
    expect([...positions].sort((a, b) => a - b)).toEqual(positions);
  });

  it('keeps local title mirrors in sync with MODULE_TITLES', () => {
    for (const id of MODULE_ORDER) {
      const out = renderAuditMarkdown(
        { ...REPORT, topPriorities: [], modules: { ...REPORT.modules, [id]: mod(id) } as AuditReport['modules'] },
        { includeChecklist: false },
      );
      expect(out).toContain(`| ${MODULE_TITLES[id]} |`);
    }
  });
});
