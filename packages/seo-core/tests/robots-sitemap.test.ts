import { describe, expect, it } from 'vitest';
import {
  getRulesForBot,
  getSitemapsFromRobots,
  isPathAllowed,
  parseRobotsTxt,
} from '../src/parsers/robots.js';
import { isWellFormedXml, parseSitemapXml } from '../src/parsers/sitemap.js';

const ROBOTS = `
# robots.txt for example.com
User-agent: *
Disallow: /admin/
Disallow: /private/
Allow: /admin/public/
Crawl-delay: 2

User-agent: Googlebot
User-agent: Bingbot
Disallow: /tmp/

User-agent: GPTBot
Disallow: /

Sitemap: https://example.com/sitemap.xml
Sitemap: https://example.com/news-sitemap.xml
`;

describe('parseRobotsTxt', () => {
  const parsed = parseRobotsTxt(ROBOTS);

  it('parses groups with multiple user-agents', () => {
    expect(parsed.groups).toHaveLength(3);
    expect(parsed.groups[1]!.userAgents).toEqual(['Googlebot', 'Bingbot']);
  });

  it('collects allow, disallow and crawl-delay per group', () => {
    expect(parsed.groups[0]!.disallow).toEqual(['/admin/', '/private/']);
    expect(parsed.groups[0]!.allow).toEqual(['/admin/public/']);
    expect(parsed.groups[0]!.crawlDelay).toBe('2');
  });

  it('extracts sitemap directives', () => {
    expect(parsed.sitemaps).toEqual([
      'https://example.com/sitemap.xml',
      'https://example.com/news-sitemap.xml',
    ]);
  });

  it('strips comments and ignores blank lines', () => {
    const p = parseRobotsTxt('# comment\nUser-agent: * # inline\nDisallow: /secret # no');
    expect(p.groups[0]!.userAgents).toEqual(['*']);
    expect(p.groups[0]!.disallow).toEqual(['/secret']);
  });

  it('handles empty content', () => {
    const p = parseRobotsTxt('');
    expect(p.groups).toEqual([]);
    expect(p.sitemaps).toEqual([]);
  });

  it('handles CRLF line endings', () => {
    const p = parseRobotsTxt('User-agent: *\r\nDisallow: /a/\r\n');
    expect(p.groups[0]!.disallow).toEqual(['/a/']);
  });
});

describe('getRulesForBot', () => {
  const parsed = parseRobotsTxt(ROBOTS);

  it('finds explicit bot groups case-insensitively', () => {
    expect(getRulesForBot(parsed, 'googlebot')).toMatchObject({ present: true, disallowCount: 1 });
  });

  it('reports missing bot groups', () => {
    expect(getRulesForBot(parsed, 'ClaudeBot')).toMatchObject({ present: false });
  });

  it('detects disallow-all for AI bots', () => {
    expect(getRulesForBot(parsed, 'GPTBot')).toMatchObject({ present: true, disallowAll: true });
  });
});

describe('isPathAllowed', () => {
  const parsed = parseRobotsTxt(ROBOTS);

  it('allows paths not matching any disallow rule', () => {
    expect(isPathAllowed(parsed, 'Googlebot', '/blog/post')).toBe(true);
  });

  it('blocks disallowed paths for wildcard when bot has no group', () => {
    expect(isPathAllowed(parsed, 'SomeBot', '/admin/panel')).toBe(false);
    expect(isPathAllowed(parsed, 'SomeBot', '/private/data')).toBe(false);
  });

  it('uses the most specific (longest) rule', () => {
    expect(isPathAllowed(parsed, 'SomeBot', '/admin/public/page')).toBe(true);
    expect(isPathAllowed(parsed, 'SomeBot', '/admin/secret')).toBe(false);
  });

  it('uses bot-specific group over wildcard', () => {
    // Googlebot group only disallows /tmp/ — /admin/ is allowed for it
    expect(isPathAllowed(parsed, 'Googlebot', '/tmp/x')).toBe(false);
    expect(isPathAllowed(parsed, 'Googlebot', '/admin/')).toBe(true);
  });

  it('supports wildcard patterns', () => {
    const p = parseRobotsTxt('User-agent: *\nDisallow: /*.pdf$\nDisallow: /search*q=');
    expect(isPathAllowed(p, 'x', '/docs/file.pdf')).toBe(false);
    expect(isPathAllowed(p, 'x', '/docs/file.pdf.html')).toBe(true);
    expect(isPathAllowed(p, 'x', '/search?q=seo')).toBe(false);
  });

  it('allows everything when robots.txt has no groups', () => {
    expect(isPathAllowed(parseRobotsTxt(''), 'Googlebot', '/anything')).toBe(true);
  });
});

describe('getSitemapsFromRobots', () => {
  it('resolves relative sitemap URLs', () => {
    const p = parseRobotsTxt('Sitemap: /sitemap.xml');
    expect(getSitemapsFromRobots(p, 'https://example.com')).toEqual(['https://example.com/sitemap.xml']);
  });
});

describe('parseSitemapXml', () => {
  it('parses a urlset with metadata', () => {
    const xml = `<?xml version="1.0" encoding="UTF-8"?>
    <urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
      <url><loc>https://example.com/</loc><lastmod>2026-01-01</lastmod><changefreq>daily</changefreq><priority>1.0</priority></url>
      <url><loc>https://example.com/about</loc></url>
    </urlset>`;
    const parsed = parseSitemapXml(xml);
    expect(parsed.kind).toBe('urlset');
    expect(parsed.invalidXml).toBe(false);
    expect(parsed.urls).toHaveLength(2);
    expect(parsed.urls[0]).toEqual({
      loc: 'https://example.com/',
      lastmod: '2026-01-01',
      changefreq: 'daily',
      priority: '1.0',
    });
  });

  it('decodes XML entities and CDATA', () => {
    const xml = `<urlset><url><loc>https://example.com/?a=1&amp;b=2</loc></url><url><loc><![CDATA[https://example.com/cdata]]></loc></url></urlset>`;
    const parsed = parseSitemapXml(xml);
    expect(parsed.urls.map((u) => u.loc)).toEqual(['https://example.com/?a=1&b=2', 'https://example.com/cdata']);
  });

  it('parses a sitemap index', () => {
    const xml = `<sitemapindex><sitemap><loc>https://example.com/sitemap-1.xml</loc></sitemap><sitemap><loc>https://example.com/sitemap-2.xml</loc></sitemap></sitemapindex>`;
    const parsed = parseSitemapXml(xml);
    expect(parsed.kind).toBe('sitemapindex');
    expect(parsed.childSitemaps).toEqual(['https://example.com/sitemap-1.xml', 'https://example.com/sitemap-2.xml']);
  });

  it('flags HTML responses as invalid', () => {
    const parsed = parseSitemapXml('<!doctype html><html><body>Not found</body></html>');
    expect(parsed.invalidXml).toBe(true);
    expect(parsed.error).toContain('HTML');
  });

  it('flags empty content', () => {
    expect(parseSitemapXml('').invalidXml).toBe(true);
  });

  it('flags unclosed root element', () => {
    const parsed = parseSitemapXml('<urlset><url><loc>https://example.com/</loc></url>');
    expect(parsed.invalidXml).toBe(true);
    expect(parsed.error).toContain('closing');
  });

  it('truncates at maxUrls', () => {
    const urls = Array.from({ length: 10 }, (_, i) => `<url><loc>https://example.com/${i}</loc></url>`).join('');
    const parsed = parseSitemapXml(`<urlset>${urls}</urlset>`, 3);
    expect(parsed.urls).toHaveLength(3);
    expect(parsed.truncated).toBe(true);
    expect(parsed.totalUrls).toBe(10);
  });
});

describe('isWellFormedXml', () => {
  it('validates balanced tags', () => {
    expect(isWellFormedXml('<a><b>text</b></a>')).toBe(true);
    expect(isWellFormedXml('<a><b>text</a>')).toBe(false);
    expect(isWellFormedXml('<a/>')).toBe(true);
  });
});
