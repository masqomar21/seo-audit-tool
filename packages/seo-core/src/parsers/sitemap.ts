/**
 * Sitemap parser: supports <urlset> and <sitemapindex> (including nested
 * sitemap indexes up to a depth limit). Uses lightweight regex/string parsing
 * rather than a full XML DOM so malformed sitemaps are detected explicitly
 * instead of silently returning zero URLs.
 */

export interface SitemapEntry {
  loc: string;
  lastmod: string | null;
  changefreq: string | null;
  priority: string | null;
}

export interface ParsedSitemap {
  kind: 'urlset' | 'sitemapindex' | 'unknown';
  urls: SitemapEntry[];
  childSitemaps: string[];
  totalUrls: number;
  truncated: boolean;
  invalidXml: boolean;
  error?: string;
}

function decodeXmlEntities(s: string): string {
  return s
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCharCode(parseInt(n, 16)));
}

function tagValue(block: string, tag: string): string | null {
  const re = new RegExp(`<${tag}[^>]*>([\\s\\S]*?)<\\/${tag}>`, 'i');
  const m = block.match(re);
  if (!m) return null;
  const value = m[1]!.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').trim();
  return value.length > 0 ? decodeXmlEntities(value) : null;
}

export function parseSitemapXml(xml: string, maxUrls = 5000): ParsedSitemap {
  const trimmed = xml.trim();
  if (!trimmed) {
    return { kind: 'unknown', urls: [], childSitemaps: [], totalUrls: 0, truncated: false, invalidXml: true, error: 'Empty response' };
  }

  // Strip BOM and XML declaration for tag detection
  const body = trimmed.replace(/^\uFEFF/, '');
  const isIndex = /<sitemapindex[\s>]/i.test(body);
  const isUrlset = /<urlset[\s>]/i.test(body);

  if (!isIndex && !isUrlset) {
    // Could be an HTML error page or arbitrary text
    const looksLikeHtml = /<html[\s>]|<!doctype html/i.test(body);
    return {
      kind: 'unknown',
      urls: [],
      childSitemaps: [],
      totalUrls: 0,
      truncated: false,
      invalidXml: true,
      error: looksLikeHtml ? 'Response is HTML, not XML sitemap' : 'Missing <urlset> or <sitemapindex> root element',
    };
  }

  // Basic well-formedness: root closing tag must exist
  const rootClose = isIndex ? /<\/sitemapindex>/i : /<\/urlset>/i;
  if (!rootClose.test(body)) {
    return {
      kind: isIndex ? 'sitemapindex' : 'urlset',
      urls: [],
      childSitemaps: [],
      totalUrls: 0,
      truncated: false,
      invalidXml: true,
      error: `Missing closing ${isIndex ? '</sitemapindex>' : '</urlset>'} tag`,
    };
  }

  if (isIndex) {
    const children: string[] = [];
    const blocks = body.match(/<sitemap[\s>][\s\S]*?<\/sitemap>/gi) ?? [];
    for (const block of blocks) {
      const loc = tagValue(block, 'loc');
      if (loc) children.push(loc);
    }
    return {
      kind: 'sitemapindex',
      urls: [],
      childSitemaps: children,
      totalUrls: children.length,
      truncated: children.length > maxUrls,
      invalidXml: false,
    };
  }

  const blocks = body.match(/<url[\s>][\s\S]*?<\/url>/gi) ?? [];
  const urls: SitemapEntry[] = [];
  for (const block of blocks) {
    if (urls.length >= maxUrls) break;
    const loc = tagValue(block, 'loc');
    if (!loc) continue;
    urls.push({
      loc,
      lastmod: tagValue(block, 'lastmod'),
      changefreq: tagValue(block, 'changefreq'),
      priority: tagValue(block, 'priority'),
    });
  }

  return {
    kind: 'urlset',
    urls,
    childSitemaps: [],
    totalUrls: blocks.length,
    truncated: blocks.length > maxUrls,
    invalidXml: false,
  };
}

/** Basic XML well-formedness check via tag balance (used by tests & validation). */
export function isWellFormedXml(xml: string): boolean {
  const body = xml.trim();
  if (!body.startsWith('<')) return false;
  const stack: string[] = [];
  const tagRe = /<\/?([a-zA-Z_][\w:.-]*)(?:\s[^>]*?)?(\/?)>/g;
  let m: RegExpExecArray | null;
  while ((m = tagRe.exec(body)) !== null) {
    const full = m[0];
    const name = m[1]!;
    const selfClosing = m[2] === '/';
    if (full.startsWith('<?') || full.startsWith('<!')) continue;
    if (full.startsWith('</')) {
      if (stack.pop() !== name) return false;
    } else if (!selfClosing) {
      stack.push(name);
    }
  }
  return stack.length === 0;
}
