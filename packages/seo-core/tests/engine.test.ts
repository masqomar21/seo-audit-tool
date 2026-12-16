import { createServer, type Server } from 'node:http';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { runAudit, AuditInputError } from '../src/engine.js';
import { loadRules } from '../src/rules.js';
import type { AuditDependencies, AxeStrategyResult, DomainAnalyticsData, PageSpeedData } from '../src/types.js';

const rules = loadRules();
const env = { ALLOW_INTERNAL_TARGETS: 'true' };

let server: Server;
let baseUrl: string;

const PAGE_HTML = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <title>Technical SEO Audit Checklist for Modern Websites</title>
  <meta name="description" content="A practical technical SEO audit checklist covering crawlability, Core Web Vitals, internal linking, structured data and accessibility for modern websites.">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <link rel="canonical" href="__BASE__/">
  <meta property="og:title" content="Technical SEO Audit Checklist">
  <meta property="og:description" content="Practical checklist">
  <meta property="og:image" content="__BASE__/og.png">
  <meta property="og:url" content="__BASE__/">
  <meta property="og:type" content="website">
  <meta name="twitter:card" content="summary_large_image">
  <meta name="twitter:title" content="Technical SEO Audit Checklist">
  <meta name="twitter:image" content="__BASE__/og.png">
  <script type="application/ld+json">
  {"@context":"https://schema.org","@type":"Organization","name":"Example Co","url":"__BASE__/",
   "telephone":"+1-555-0100","address":{"@type":"PostalAddress","streetAddress":"1 Main St","addressLocality":"Springfield"}}
  </script>
  <script type="application/ld+json">
  {"@context":"https://schema.org","@type":"WebSite","name":"Example Co","url":"__BASE__/"}
  </script>
</head>
<body>
  <header><nav><a href="/">Home</a> <a href="/about">About our company</a></nav></header>
  <main>
    <h1>Technical SEO Audit Checklist</h1>
    <h2>Crawlability</h2>
    <p>${'Search engines crawl and index pages by following links. '.repeat(45)}</p>
    <h2>Core Web Vitals</h2>
    <p>${'Core Web Vitals measure real user experience on the web. '.repeat(30)}</p>
    <img src="/hero.webp" alt="SEO audit dashboard" width="1200" height="630">
    <a href="/guide">Read our full technical SEO guide</a>
    <a href="https://external.example.org/resource" rel="noopener">External SEO resource</a>
  </main>
  <footer><p>Contact: +1 555 0100, 1 Main St, Springfield</p><a href="mailto:hi@example.com">Email</a></footer>
</body>
</html>`;

const ROBOTS = `User-agent: *
Disallow: /admin/
Allow: /
Sitemap: __BASE__/sitemap.xml

User-agent: Googlebot
Disallow: /tmp/

User-agent: GPTBot
Disallow: /
`;

const SITEMAP = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url><loc>__BASE__/</loc></url>
  <url><loc>__BASE__/about</loc></url>
</urlset>`;

const PNG_1X1 = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
  'base64',
);

beforeAll(async () => {
  server = createServer((req, res) => {
    const url = new URL(req.url ?? '/', 'http://127.0.0.1');
    const b = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
    const html = PAGE_HTML.replaceAll('__BASE__', b);
    if (url.pathname === '/') {
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'content-encoding': 'identity', 'cache-control': 'public, max-age=600', server: 'nginx/1.25.0', 'x-powered-by': 'Next.js' });
      res.end(req.method === 'HEAD' ? undefined : html);
      return;
    }
    if (url.pathname === '/robots.txt') {
      res.writeHead(200, { 'content-type': 'text/plain' });
      res.end(ROBOTS.replaceAll('__BASE__', b));
      return;
    }
    if (url.pathname === '/sitemap.xml') {
      res.writeHead(200, { 'content-type': 'application/xml' });
      res.end(SITEMAP.replaceAll('__BASE__', b));
      return;
    }
    if (url.pathname === '/og.png' || url.pathname === '/hero.webp') {
      res.writeHead(200, { 'content-type': url.pathname.endsWith('.png') ? 'image/png' : 'image/webp', 'content-length': String(PNG_1X1.length) });
      res.end(req.method === 'HEAD' ? undefined : PNG_1X1);
      return;
    }
    if (url.pathname === '/about' || url.pathname === '/guide') {
      res.writeHead(200, { 'content-type': 'text/html' });
      res.end('<html><body>ok</body></html>');
      return;
    }
    if (url.pathname === '/admin/') {
      res.writeHead(403, { 'content-type': 'text/plain' });
      res.end('forbidden');
      return;
    }
    res.writeHead(404, { 'content-type': 'text/html' });
    res.end('<html><body><h1>404 Not Found</h1></body></html>');
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  baseUrl = `http://127.0.0.1:${(server.address() as { port: number }).port}/`;
});

afterAll(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
});

function stubDeps(): AuditDependencies {
  const pageSpeed: PageSpeedData = {
    apiConfigured: true,
    apiKeyPresent: true,
    activeSource: 'live_api',
    message: 'stub',
    thresholds: rules.pageSpeed.thresholds,
    fallback: {
      contentEncoding: 'identity', cacheControl: 'public', compressionEnabled: false, htmlBytes: 1000,
      totalAssetBytes: 0, largeAssets: [], assetCount: 0, httpVersion: null, serverResponseMs: 5, tls: false,
      cacheHeadersOnAssets: 0, assetRequestsChecked: 0,
    },
    strategies: {
      mobile: {
        strategy: 'mobile', performanceScore: 92, source: 'live_api',
        metrics: {
          lcp: { value: 2100, unit: 'ms', rating: 'good', display: '2.10 s', source: 'crux' },
          inp: { value: 150, unit: 'ms', rating: 'good', display: '150 ms', source: 'crux' },
          cls: { value: 0.05, unit: 'score', rating: 'good', display: '0.05', source: 'crux' },
          fcp: { value: 1500, unit: 'ms', rating: 'good', display: '1.50 s', source: 'lab' },
          ttfb: { value: 500, unit: 'ms', rating: 'good', display: '500 ms', source: 'lab' },
        },
      },
      desktop: {
        strategy: 'desktop', performanceScore: 99, source: 'live_api',
        metrics: {
          lcp: { value: 1200, unit: 'ms', rating: 'good', display: '1.20 s', source: 'crux' },
          inp: { value: 80, unit: 'ms', rating: 'good', display: '80 ms', source: 'crux' },
          cls: { value: 0.01, unit: 'score', rating: 'good', display: '0.01', source: 'crux' },
          fcp: { value: 800, unit: 'ms', rating: 'good', display: '800 ms', source: 'lab' },
          ttfb: { value: 200, unit: 'ms', rating: 'good', display: '200 ms', source: 'lab' },
        },
      },
    },
  };

  const axeResult = (strategy: 'mobile' | 'desktop'): AxeStrategyResult => ({
    strategy,
    engine: 'axe-core',
    violations: [
      {
        id: 'color-contrast', impact: 'serious', help: 'Elements must meet minimum colour contrast',
        description: 'contrast', helpUrl: 'https://dequeuniversity.com/rules/axe/4.9/color-contrast',
        tags: ['wcag2aa'], nodes: [{ html: '<p>low contrast</p>', target: ['p'] }],
      },
    ],
    counts: { critical: 0, serious: 1, moderate: 0, minor: 0 },
    passes: 20,
    incomplete: 0,
  });

  return {
    pageSpeed: async () => pageSpeed,
    axe: async () => ({ mobile: axeResult('mobile'), desktop: axeResult('desktop') }),
    dns: async () => ({ records: [{ type: 'A', value: '93.184.216.34' }], resolved: true }),
    ssl: async () => ({
      valid: true, issuer: 'Test CA', subject: '127.0.0.1',
      validFrom: new Date(Date.now() - 86400000).toISOString(),
      validTo: new Date(Date.now() + 90 * 86400000).toISOString(),
      daysRemaining: 90, protocol: 'TLSv1.3',
    }),
  };
}

describe('runAudit (integration, local server)', () => {
  it('completes all 12 modules and produces a coherent report', async () => {
    const { report } = await runAudit({
      auditId: 'test-audit-1',
      url: baseUrl,
      rules,
      env,
      deps: stubDeps(),
    });

    expect(report.status).toBe('completed');
    expect(report.score).not.toBeNull();
    expect(report.score!).toBeGreaterThanOrEqual(0);
    expect(report.score!).toBeLessThanOrEqual(100);
    expect(Object.keys(report.modules)).toHaveLength(12);

    for (const id of Object.keys(report.modules)) {
      const m = report.modules[id as keyof typeof report.modules];
      expect(m.error).toBeUndefined();
      expect(Array.isArray(m.items)).toBe(true);
    }

    // SEO module should be healthy for the fixture
    const seo = report.modules.seoAnalysis;
    expect(seo.score).toBe(100);
    expect(seo.items.find((i) => i.id === 'seo.title')!.status).toBe('pass');
    expect(seo.items.find((i) => i.id === 'seo.headings.h1')!.status).toBe('pass');
    expect(seo.items.find((i) => i.id === 'seo.images.alt')!.status).toBe('pass');

    // Compliance: robots + sitemap + 404 should pass
    const compliance = report.modules.siteCompliance;
    expect(compliance.items.find((i) => i.id === 'compliance.robotsTxt')!.status).toBe('pass');
    expect(compliance.items.find((i) => i.id === 'compliance.sitemap')!.status).toBe('pass');
    expect(compliance.items.find((i) => i.id === 'compliance.404')!.status).toBe('pass');

    // PageSpeed uses live_api stub
    expect(report.modules.pageSpeed.dataStatus).toBe('live_api');
    expect(report.modules.pageSpeed.score).toBe(100);

    // Accessibility live via stub, one serious violation
    expect(report.modules.accessibility.dataStatus).toBe('live');
    expect(report.modules.accessibility.items.find((i) => i.id === 'a11y.serious')!.status).toBe('warning');

    // Informational modules
    expect(report.modules.keywordsRankings.score).toBeNull();
    expect(report.modules.keywordsRankings.dataStatus).toBe('baseline_fallback');
    expect(report.modules.domainAnalytics.score).toBeNull();
    // DNS + TLS were measured live against the target, so the module reports
    // `live`; the unconfigured third-party adapters stay `not_configured`
    // individually so nothing masquerades as a live API response.
    expect(report.modules.domainAnalytics.dataStatus).toBe('live');
    const domainData = report.modules.domainAnalytics.data as DomainAnalyticsData;
    expect(domainData.external.whois.status).toBe('not_configured');
    expect(domainData.external.domainAuthority.status).toBe('not_configured');
    expect(domainData.external.traffic.status).toBe('not_configured');
    expect((report.modules.technology.data as { detections: unknown[] }).detections.length).toBeGreaterThan(0);

    // Priorities are capped and actionable
    expect(report.topPriorities.length).toBeLessThanOrEqual(5);
    for (const p of report.topPriorities) {
      expect(p.recommendation.length).toBeGreaterThan(0);
    }

    // Scoring transparency
    expect(report.scoring.excludedModules).toContain('domainAnalytics');
    expect(report.scoring.excludedModules).toContain('keywordsRankings');
    expect(report.scoring.dataSources.pageSpeed).toBe('live_api');
    expect(report.meta.allowInternalTargets).toBe(true);
  });

  it('emits progress events that end at 100', async () => {
    const events: Array<{ progress: number; status: string }> = [];
    await runAudit({
      auditId: 'test-audit-2',
      url: baseUrl,
      rules,
      env,
      deps: stubDeps(),
      onProgress: (e) => events.push({ progress: e.progress, status: e.status }),
    });
    expect(events.length).toBeGreaterThan(10);
    expect(events[events.length - 1]).toMatchObject({ progress: 100, status: 'completed' });
    // Progress must be monotonic
    for (let i = 1; i < events.length; i++) {
      expect(events[i]!.progress).toBeGreaterThanOrEqual(events[i - 1]!.progress);
    }
  });

  it('isolates module failures without aborting the audit', async () => {
    const deps = stubDeps();
    deps.axe = async () => { throw new Error('browser crashed'); };
    const { report } = await runAudit({ auditId: 'test-audit-3', url: baseUrl, rules, env, deps });
    expect(report.status).toBe('completed');
    // Accessibility module should report not_configured, not crash
    expect(report.modules.accessibility.items.some((i) => i.status === 'not_configured')).toBe(true);
    // Other modules still scored
    expect(report.modules.seoAnalysis.score).toBe(100);
    expect(report.score).not.toBeNull();
  });

  it('blocks internal targets when ALLOW_INTERNAL_TARGETS is not set', async () => {
    await expect(
      runAudit({ auditId: 'test-audit-4', url: baseUrl, rules, env: {}, deps: stubDeps() }),
    ).rejects.toThrow(AuditInputError);
  });

  it('rejects invalid input URLs', async () => {
    await expect(
      runAudit({ auditId: 'test-audit-5', url: 'ftp://example.com', rules, env, deps: stubDeps() }),
    ).rejects.toThrow(AuditInputError);
  });
});
