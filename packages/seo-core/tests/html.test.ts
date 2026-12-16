import { describe, expect, it } from 'vitest';
import {
  buildSerpPreview,
  classifyHref,
  detectImageFormat,
  detectMixedContent,
  extractHeadings,
  extractImages,
  extractJsonLd,
  extractLinks,
  extractMetaRobots,
  extractSocial,
  extractTypes,
  getCanonical,
  getHtmlLang,
  getMetaByName,
  getTitle,
  getViewport,
  parseHtml,
  textToHtmlRatio,
} from '../src/parsers/html.js';

const SAMPLE_HTML = `<!doctype html>
<html lang="en">
<head>
  <title>  Complete SEO Audit Guide for Modern Websites  </title>
  <meta name="description" content="Learn how to run a complete SEO audit covering technical SEO, Core Web Vitals, links and accessibility.">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="robots" content="index, follow">
  <meta name="generator" content="WordPress 6.5">
  <link rel="canonical" href="https://example.com/seo-audit">
  <link rel="icon" href="/favicon.ico">
  <meta property="og:title" content="SEO Audit Guide">
  <meta property="og:description" content="Complete guide">
  <meta property="og:image" content="/images/og.png">
  <meta property="og:url" content="https://example.com/seo-audit">
  <meta property="og:type" content="article">
  <meta name="twitter:card" content="summary_large_image">
  <meta name="twitter:title" content="SEO Audit Guide">
  <meta name="twitter:image" content="https://example.com/images/tw.png">
  <script type="application/ld+json">
  {
    "@context": "https://schema.org",
    "@type": "Article",
    "headline": "SEO Audit Guide",
    "author": { "@type": "Person", "name": "Jane" }
  }
  </script>
  <script type="application/ld+json">{ invalid json }</script>
</head>
<body>
  <h1>SEO Audit Guide</h1>
  <h2>Technical SEO</h2>
  <h3>Crawlability</h3>
  <h2>Core Web Vitals</h2>
  <p>Some content here about SEO audits.</p>
  <img src="/img/hero.webp" alt="SEO dashboard screenshot" width="1200" height="630">
  <img src="/img/logo.png">
  <img src="/img/decor.svg" alt="">
  <a href="/about">About us</a>
  <a href="https://external.com/page" rel="nofollow noopener">External resource</a>
  <a href="https://sponsored.com" rel="sponsored">Partner</a>
  <a href="https://forum.com" rel="ugc">Forum post</a>
  <a href="/contact" title="Contact">click here</a>
  <a href="#top">Back to top</a>
  <a href="mailto:hello@example.com">Email us</a>
  <a href="tel:+628123456789">Call us</a>
  <script src="http://insecure.example.com/app.js"></script>
  <img src="http://insecure.example.com/pic.jpg" alt="insecure">
  <iframe src="https://www.youtube.com/embed/xyz"></iframe>
</body>
</html>`;

const $ = parseHtml(SAMPLE_HTML);
const BASE = 'https://example.com/seo-audit';

describe('meta helpers', () => {
  it('reads and trims the title', () => {
    expect(getTitle($)).toBe('Complete SEO Audit Guide for Modern Websites');
  });

  it('returns null when title is missing', () => {
    expect(getTitle(parseHtml('<html><head></head><body></body></html>'))).toBeNull();
  });

  it('reads meta description and viewport', () => {
    expect(getMetaByName($, 'description')).toContain('complete SEO audit');
    expect(getViewport($)).toBe('width=device-width, initial-scale=1');
  });

  it('reads html lang', () => {
    expect(getHtmlLang($)).toBe('en');
    expect(getHtmlLang(parseHtml('<html><body></body></html>'))).toBeNull();
  });

  it('resolves and validates canonical', () => {
    const c = getCanonical($, BASE);
    expect(c.href).toBe('https://example.com/seo-audit');
    expect(c.valid).toBe(true);
  });

  it('flags missing or invalid canonical', () => {
    expect(getCanonical(parseHtml('<html></html>'), BASE).valid).toBe(false);
    const invalid = parseHtml('<link rel="canonical" href="javascript:alert(1)">');
    expect(getCanonical(invalid, BASE).valid).toBe(false);
  });
});

describe('extractHeadings', () => {
  it('collects heading counts and outline', () => {
    const h = extractHeadings($);
    expect(h.counts.h1).toBe(1);
    expect(h.counts.h2).toBe(2);
    expect(h.counts.h3).toBe(1);
    expect(h.h1).toEqual(['SEO Audit Guide']);
    expect(h.outline.map((n) => n.level)).toEqual([1, 2, 3, 2]);
  });

  it('reports no hierarchy issues for a logical outline', () => {
    expect(extractHeadings($).hierarchyIssues).toEqual([]);
  });

  it('detects skipped heading levels', () => {
    const skipped = parseHtml('<h1>Title</h1><h3>Sub</h3>');
    const issues = extractHeadings(skipped).hierarchyIssues;
    expect(issues.length).toBe(1);
    expect(issues[0]).toContain('skipped');
  });

  it('detects a page that starts with h2', () => {
    const noH1 = parseHtml('<h2>Section</h2>');
    const h = extractHeadings(noH1);
    expect(h.counts.h1).toBe(0);
    expect(h.hierarchyIssues[0]).toContain('expected <h1>');
  });
});

describe('extractImages', () => {
  it('classifies alt attributes, decorative images and formats', () => {
    const images = extractImages($, BASE);
    expect(images).toHaveLength(4);
    expect(images[0]).toMatchObject({ hasAlt: true, isEmptyAlt: false, format: 'webp', isModern: true });
    expect(images[1]).toMatchObject({ hasAlt: false, format: 'png', isModern: false });
    expect(images[2]).toMatchObject({ hasAlt: true, isEmptyAlt: true, isDecorative: true, format: 'svg', isModern: true });
  });

  it('resolves relative image src to absolute URLs', () => {
    const images = extractImages($, BASE);
    expect(images[0]!.src).toBe('https://example.com/img/hero.webp');
  });
});

describe('detectImageFormat', () => {
  it('detects formats from extensions and query strings', () => {
    expect(detectImageFormat('https://x.com/a.avif?w=100')).toBe('avif');
    expect(detectImageFormat('https://x.com/a.JPEG')).toBe('jpg');
    expect(detectImageFormat('data:image/png;base64,xxx')).toBe('png');
    expect(detectImageFormat('https://x.com/image')).toBeNull();
  });

  it('falls back to srcset when src has no extension', () => {
    expect(detectImageFormat('https://x.com/image', 'https://x.com/a.webp 1x')).toBe('webp');
  });
});

describe('classifyHref', () => {
  it('classifies internal, external and special schemes', () => {
    expect(classifyHref('/about', BASE).classification).toBe('internal');
    expect(classifyHref('https://example.com/x', BASE).classification).toBe('internal');
    expect(classifyHref('https://www.example.com/x', BASE).classification).toBe('internal');
    expect(classifyHref('https://other.com/x', BASE).classification).toBe('external');
    expect(classifyHref('#top', BASE).classification).toBe('fragment');
    expect(classifyHref('mailto:a@b.com', BASE).classification).toBe('mailto');
    expect(classifyHref('tel:+123', BASE).classification).toBe('tel');
    expect(classifyHref('javascript:void(0)', BASE).classification).toBe('other');
  });
});

describe('extractLinks', () => {
  it('extracts and classifies all links with rel attributes', () => {
    const links = extractLinks($, BASE, ['click here', 'read more']);
    expect(links.length).toBe(8);

    const internal = links.filter((l) => l.classification === 'internal');
    expect(internal.length).toBe(2);

    const external = links.filter((l) => l.classification === 'external');
    expect(external.length).toBe(3);

    const nofollow = links.find((l) => l.href.includes('external.com'));
    expect(nofollow).toMatchObject({ nofollow: true, sponsored: false, ugc: false });
    expect(nofollow!.rel).toContain('noopener');

    const sponsored = links.find((l) => l.href.includes('sponsored.com'));
    expect(sponsored!.sponsored).toBe(true);

    const ugc = links.find((l) => l.href.includes('forum.com'));
    expect(ugc!.ugc).toBe(true);
  });

  it('flags generic anchor text', () => {
    const links = extractLinks($, BASE, ['click here', 'read more']);
    const generic = links.filter((l) => l.isGenericAnchor);
    expect(generic.map((g) => g.text)).toEqual(['click here']);
  });

  it('uses aria-label/title when text is empty', () => {
    const html = parseHtml('<a href="/x" aria-label="Go to X"></a>');
    const links = extractLinks(html, BASE, []);
    expect(links[0]!.text).toBe('Go to X');
  });
});

describe('detectMixedContent', () => {
  it('finds HTTP resources on an HTTPS page', () => {
    const mixed = detectMixedContent($);
    expect(mixed).toHaveLength(2);
    expect(mixed.map((m) => m.type).sort()).toEqual(['image', 'script']);
  });

  it('returns nothing for an HTTPS-only page', () => {
    const clean = parseHtml('<script src="https://cdn.com/a.js"></script><img src="https://cdn.com/a.png">');
    expect(detectMixedContent(clean)).toEqual([]);
  });
});

describe('extractMetaRobots', () => {
  it('parses noindex/nofollow directives', () => {
    const robots = extractMetaRobots(parseHtml('<meta name="robots" content="noindex, nofollow">'));
    expect(robots[0]).toMatchObject({ noindex: true, nofollow: true });
  });

  it('treats "none" as noindex+nofollow', () => {
    const robots = extractMetaRobots(parseHtml('<meta name="robots" content="none">'));
    expect(robots[0]).toMatchObject({ noindex: true, nofollow: true });
  });

  it('returns empty when no robots meta exists', () => {
    expect(extractMetaRobots(parseHtml('<html><head></head></html>'))).toEqual([]);
  });
});

describe('extractSocial', () => {
  it('collects Open Graph and Twitter tags', () => {
    const social = extractSocial($, BASE);
    expect(social.openGraph['og:title']).toBe('SEO Audit Guide');
    expect(social.openGraph['og:type']).toBe('article');
    expect(social.twitter['twitter:card']).toBe('summary_large_image');
    expect(social.ogImageCheck.url).toBe('https://example.com/images/og.png');
    expect(social.cardPreview.title).toBe('SEO Audit Guide');
  });
});

describe('extractJsonLd', () => {
  it('parses valid JSON-LD and flags invalid blocks', () => {
    const entities = extractJsonLd($);
    expect(entities).toHaveLength(2);
    expect(entities[0]).toMatchObject({ valid: true, types: ['Article'] });
    expect(entities[1]).toMatchObject({ valid: false, types: [] });
    expect(entities[1]!.error).toBeTruthy();
  });

  it('flattens @graph arrays', () => {
    const html = parseHtml(`<script type="application/ld+json">
      {"@context":"https://schema.org","@graph":[
        {"@type":"Organization","name":"Acme"},
        {"@type":"WebSite","name":"Acme Site"}
      ]}
    </script>`);
    const entities = extractJsonLd(html);
    expect(entities.map((e) => e.types[0])).toEqual(['Organization', 'WebSite']);
  });

  it('strips schema.org URL prefixes from @type', () => {
    expect(extractTypes({ '@type': 'https://schema.org/Product' })).toEqual(['Product']);
  });
});

describe('buildSerpPreview', () => {
  it('builds a display URL and truncation flags', () => {
    const preview = buildSerpPreview($, BASE);
    expect(preview.displayUrl).toBe('example.com/seo-audit');
    expect(preview.titleLength).toBe(44);
    expect(preview.titleTruncated).toBe(false);
    expect(preview.descriptionTruncated).toBe(false);
  });
});

describe('textToHtmlRatio', () => {
  it('returns visible text length divided by html length', () => {
    expect(textToHtmlRatio('abcd', 100)).toBeCloseTo(0.04);
    expect(textToHtmlRatio('abcd', 0)).toBe(0);
  });
});
