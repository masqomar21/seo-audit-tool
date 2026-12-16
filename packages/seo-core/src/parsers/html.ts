import * as cheerio from 'cheerio';
import type {
  HeadingNode,
  KeywordDensityEntry,
  LinkEntry,
  MixedContentItem,
  SerpPreviewData,
  SocialData,
  JsonLdEntity,
} from '../types.js';
import { countWords, extractKeywords, isGenericAnchorText, tokenize } from './text.js';

export type CheerioRoot = cheerio.CheerioAPI;

/* ────────────────────────── Basic meta helpers ────────────────────────── */

export function parseHtml(html: string): CheerioRoot {
  return cheerio.load(html);
}

export function getTitle($: CheerioRoot): string | null {
  const raw = $('head title').first().text() ?? $('title').first().text();
  const trimmed = raw.replace(/\s+/g, ' ').trim();
  return trimmed.length > 0 ? trimmed : null;
}

export function getMetaContent($: CheerioRoot, selector: string): string | null {
  const el = $(selector).first();
  if (el.length === 0) return null;
  const content = el.attr('content');
  if (content === undefined) return null;
  const trimmed = content.replace(/\s+/g, ' ').trim();
  return trimmed.length > 0 ? trimmed : null;
}

export function getMetaByName($: CheerioRoot, name: string): string | null {
  return getMetaContent($, `meta[name="${name}" i]`);
}

export function getMetaByProperty($: CheerioRoot, property: string): string | null {
  return getMetaContent($, `meta[property="${property}" i]`);
}

export function getAllMeta($: CheerioRoot): Array<{ name: string | null; property: string | null; content: string | null; httpEquiv: string | null }> {
  const metas: Array<{ name: string | null; property: string | null; content: string | null; httpEquiv: string | null }> = [];
  $('meta').each((_, el) => {
    const $el = $(el);
    metas.push({
      name: $el.attr('name')?.toLowerCase() ?? null,
      property: $el.attr('property')?.toLowerCase() ?? null,
      content: $el.attr('content') ?? null,
      httpEquiv: $el.attr('http-equiv')?.toLowerCase() ?? null,
    });
  });
  return metas;
}

export function getCanonical($: CheerioRoot, baseUrl?: string): { href: string | null; resolved: string | null; valid: boolean } {
  const el = $('link[rel="canonical" i]').first();
  if (el.length === 0) return { href: null, resolved: null, valid: false };
  const href = el.attr('href')?.trim() ?? null;
  if (!href) return { href: null, resolved: null, valid: false };
  let resolved: string | null = null;
  let valid = false;
  try {
    const u = new URL(href, baseUrl);
    resolved = u.toString();
    valid = u.protocol === 'http:' || u.protocol === 'https:';
  } catch {
    valid = false;
  }
  return { href, resolved, valid };
}

export function getHtmlLang($: CheerioRoot): string | null {
  const lang = $('html').attr('lang')?.trim();
  return lang && lang.length > 0 ? lang : null;
}

export function getViewport($: CheerioRoot): string | null {
  return getMetaByName($, 'viewport');
}

/* ────────────────────────── Headings ────────────────────────── */

export function extractHeadings($: CheerioRoot): {
  h1: string[];
  counts: Record<string, number>;
  outline: HeadingNode[];
  hierarchyIssues: string[];
  maxDepth: number;
} {
  const outline: HeadingNode[] = [];
  const counts: Record<string, number> = { h1: 0, h2: 0, h3: 0, h4: 0, h5: 0, h6: 0 };
  const h1: string[] = [];

  $('h1, h2, h3, h4, h5, h6').each((_, el) => {
    const tag = (el as unknown as { tagName?: string }).tagName?.toLowerCase() ?? 'h1';
    const level = Number(tag.replace('h', '')) || 1;
    const text = $(el).text().replace(/\s+/g, ' ').trim();
    counts[`h${level}`] = (counts[`h${level}`] ?? 0) + 1;
    outline.push({ level, text });
    if (level === 1) h1.push(text);
  });

  // Hierarchy validation: a heading may not jump more than one level deeper
  // than the previous heading (e.g. h1 -> h3 is a skipped level).
  const hierarchyIssues: string[] = [];
  let previous = 0;
  for (let i = 0; i < outline.length; i++) {
    const node = outline[i]!;
    if (previous === 0) {
      if (node.level > 1) {
        hierarchyIssues.push(`First heading is <h${node.level}> ("${truncate(node.text, 50)}"); expected <h1>.`);
      }
    } else if (node.level > previous + 1) {
      hierarchyIssues.push(
        `Heading level skipped: <h${previous}> → <h${node.level}> at "${truncate(node.text, 50)}".`,
      );
    }
    previous = node.level;
  }

  const maxDepth = outline.reduce((m, n) => Math.max(m, n.level), 0);
  return { h1, counts, outline, hierarchyIssues, maxDepth };
}

function truncate(s: string, n: number): string {
  return s.length > n ? `${s.slice(0, n - 1)}…` : s;
}

/* ────────────────────────── Visible text ────────────────────────── */

const NON_CONTENT_SELECTORS = 'script, style, noscript, template, svg, iframe, canvas, nav, footer, header';

/** Visible text extracted from <body>, excluding non-content elements. */
export function extractVisibleText($: CheerioRoot, includeChrome = false): string {
  const body = $('body').clone();
  body.find(NON_CONTENT_SELECTORS).remove();
  if (includeChrome) {
    // Re-extract without removing nav/footer/header
    const full = $('body').clone();
    full.find('script, style, noscript, template, svg, iframe, canvas').remove();
    return full.text().replace(/\s+/g, ' ').trim();
  }
  return body.text().replace(/\s+/g, ' ').trim();
}

export function textToHtmlRatio(visibleText: string, htmlLength: number): number {
  if (htmlLength <= 0) return 0;
  return visibleText.length / htmlLength;
}

/* ────────────────────────── Keywords ────────────────────────── */

export function extractKeywordConsistency(
  $: CheerioRoot,
  options: {
    minOccurrences?: number;
    minWordLength?: number;
    stopWords?: string[];
    topN?: number;
  } = {},
): KeywordDensityEntry[] {
  const text = extractVisibleText($, true);
  const title = (getTitle($) ?? '').toLowerCase();
  const description = (getMetaByName($, 'description') ?? '').toLowerCase();
  const headingText = $('h1, h2, h3').text().toLowerCase();

  const results = extractKeywords(text, {
    minWordLength: options.minWordLength ?? 3,
    stopWords: options.stopWords ?? [],
    maxNgram: 3,
    topN: Math.max((options.topN ?? 10) * 4, 40),
  }).filter((k) => k.count >= (options.minOccurrences ?? 2));

  return results.slice(0, options.topN ?? 10).map((k) => ({
    keyword: k.keyword,
    count: k.count,
    density: k.density,
    inTitle: title.includes(k.keyword),
    inDescription: description.includes(k.keyword),
    inHeadings: headingText.includes(k.keyword),
  }));
}

/* ────────────────────────── Images ────────────────────────── */

export interface ImageInfo {
  src: string | null;
  alt: string | null;
  hasAlt: boolean;
  isEmptyAlt: boolean;
  width: string | null;
  height: string | null;
  loading: string | null;
  format: string | null;
  isModern: boolean;
  inPicture: boolean;
  isDecorative: boolean;
  inLink: boolean;
}

export function extractImages($: CheerioRoot, baseUrl?: string, modernFormats: string[] = ['webp', 'avif', 'svg']): ImageInfo[] {
  const modern = new Set(modernFormats.map((f) => f.toLowerCase()));
  const images: ImageInfo[] = [];

  $('img').each((_, el) => {
    const $el = $(el);
    const rawSrc = $el.attr('src') ?? $el.attr('data-src') ?? $el.attr('data-lazy-src') ?? null;
    let src = rawSrc;
    if (rawSrc && baseUrl) {
      try {
        src = new URL(rawSrc, baseUrl).toString();
      } catch {
        src = rawSrc;
      }
    }
    const alt = $el.attr('alt');
    const hasAlt = alt !== undefined;
    const isEmptyAlt = hasAlt && alt!.trim() === '';
    const inPicture = $el.parent().is('picture') || $el.closest('picture').length > 0;
    const inLink = $el.closest('a').length > 0;
    const srcset = $el.attr('srcset') ?? $el.parent('picture').find('source').attr('srcset') ?? '';
    const format = detectImageFormat(src, srcset);
    const isModern = format !== null && modern.has(format);
    // Decorative: alt="" (explicit) or inside an aria-hidden container.
    const ariaHidden = $el.attr('aria-hidden') === 'true' || $el.closest('[aria-hidden="true"]').length > 0;
    images.push({
      src,
      alt: alt ?? null,
      hasAlt,
      isEmptyAlt,
      width: $el.attr('width') ?? null,
      height: $el.attr('height') ?? null,
      loading: $el.attr('loading') ?? null,
      format,
      isModern,
      inPicture,
      isDecorative: isEmptyAlt || ariaHidden,
      inLink,
    });
  });
  return images;
}

export function detectImageFormat(src: string | null, srcset = ''): string | null {
  const candidates = [src ?? '', ...srcset.split(',').map((s) => s.trim().split(' ')[0] ?? '')];
  for (const c of candidates) {
    if (!c) continue;
    const clean = c.split('?')[0]!.split('#')[0]!.toLowerCase();
    const ext = clean.match(/\.([a-z0-9]{2,5})$/)?.[1];
    if (ext && ['jpg', 'jpeg', 'png', 'gif', 'bmp', 'tiff', 'webp', 'avif', 'svg'].includes(ext)) {
      return ext === 'jpeg' ? 'jpg' : ext;
    }
    if (clean.startsWith('data:image/')) {
      const mime = clean.match(/^data:image\/([a-z0-9+.-]+)/)?.[1];
      if (mime) return mime === 'svg+xml' ? 'svg' : mime;
    }
  }
  return null;
}

/* ────────────────────────── SERP snippet preview ────────────────────────── */

export function buildSerpPreview(
  $: CheerioRoot,
  pageUrl: string,
  truncateAt: { title: number; description: number } = { title: 60, description: 160 },
): SerpPreviewData {
  const title = getTitle($);
  const description = getMetaByName($, 'description');
  let displayUrl = pageUrl;
  try {
    const u = new URL(pageUrl);
    const path = u.pathname === '/' ? '' : u.pathname;
    displayUrl = `${u.hostname}${path}`.replace(/\/$/, '');
  } catch {
    /* keep raw */
  }
  return {
    title,
    titleLength: title?.length ?? 0,
    description,
    descriptionLength: description?.length ?? 0,
    url: pageUrl,
    displayUrl,
    titleTruncated: (title?.length ?? 0) > truncateAt.title,
    descriptionTruncated: (description?.length ?? 0) > truncateAt.description,
  };
}

/* ────────────────────────── Links ────────────────────────── */

const SKIP_SCHEMES = ['mailto:', 'tel:', 'javascript:', 'data:', 'sms:', 'whatsapp:', 'blob:'];

export function classifyHref(
  href: string,
  baseUrl: string,
): { classification: LinkEntry['classification']; resolvedUrl: string | null } {
  const trimmed = href.trim();
  if (!trimmed) return { classification: 'other', resolvedUrl: null };
  if (trimmed.startsWith('#')) return { classification: 'fragment', resolvedUrl: null };
  const lower = trimmed.toLowerCase();
  if (lower.startsWith('mailto:')) return { classification: 'mailto', resolvedUrl: trimmed };
  if (lower.startsWith('tel:')) return { classification: 'tel', resolvedUrl: trimmed };
  if (SKIP_SCHEMES.some((s) => lower.startsWith(s))) return { classification: 'other', resolvedUrl: null };

  try {
    const base = new URL(baseUrl);
    const resolved = new URL(trimmed, base);
    if (resolved.protocol !== 'http:' && resolved.protocol !== 'https:') {
      return { classification: 'other', resolvedUrl: resolved.toString() };
    }
    const sameHost = normalizeHost(resolved.hostname) === normalizeHost(base.hostname);
    return {
      classification: sameHost ? 'internal' : 'external',
      resolvedUrl: resolved.toString(),
    };
  } catch {
    return { classification: 'other', resolvedUrl: null };
  }
}

export function normalizeHost(host: string): string {
  return host.toLowerCase().replace(/^www\./, '');
}

export function extractLinks(
  $: CheerioRoot,
  baseUrl: string,
  genericPatterns: string[],
): LinkEntry[] {
  const links: LinkEntry[] = [];
  $('a[href]').each((_, el) => {
    const $el = $(el);
    const href = $el.attr('href');
    if (href === undefined) return;
    const { classification, resolvedUrl } = classifyHref(href, baseUrl);
    const relRaw = ($el.attr('rel') ?? '').toLowerCase().trim();
    const rel = relRaw.length > 0 ? relRaw.split(/\s+/) : [];
    const text = $el.text().replace(/\s+/g, ' ').trim() || $el.attr('aria-label')?.trim() || $el.attr('title')?.trim() || '';
    const nofollow = rel.includes('nofollow');
    const sponsored = rel.includes('sponsored');
    const ugc = rel.includes('ugc');
    links.push({
      href: href.trim(),
      resolvedUrl,
      text,
      classification,
      rel,
      nofollow,
      sponsored,
      ugc,
      target: $el.attr('target') ?? null,
      status: null,
      broken: false,
      isGenericAnchor:
        (classification === 'internal' || classification === 'external') &&
        isGenericAnchorText(text, genericPatterns),
    });
  });
  return links;
}

/* ────────────────────────── Social meta ────────────────────────── */

export function extractSocial($: CheerioRoot, pageUrl: string): SocialData {
  const openGraph: Record<string, string> = {};
  $('meta[property^="og:" i]').each((_, el) => {
    const $el = $(el);
    const key = $el.attr('property')?.toLowerCase().trim();
    const content = $el.attr('content')?.trim();
    if (key && content) openGraph[key] = content;
  });

  const twitter: Record<string, string> = {};
  $('meta[name^="twitter:" i], meta[property^="twitter:" i]').each((_, el) => {
    const $el = $(el);
    const key = ($el.attr('name') ?? $el.attr('property'))?.toLowerCase().trim();
    const content = $el.attr('content')?.trim();
    if (key && content) twitter[key] = content;
  });

  const rawImage = openGraph['og:image'] ?? twitter['twitter:image'] ?? null;
  let imageUrl: string | null = rawImage;
  if (rawImage) {
    try {
      imageUrl = new URL(rawImage, pageUrl).toString();
    } catch {
      imageUrl = rawImage;
    }
  }

  return {
    openGraph,
    twitter,
    ogImageCheck: { url: imageUrl, status: null, contentType: null, bytes: null, accessible: false },
    cardPreview: {
      title: openGraph['og:title'] ?? twitter['twitter:title'] ?? getTitle($),
      description: openGraph['og:description'] ?? twitter['twitter:description'] ?? getMetaByName($, 'description'),
      image: imageUrl,
      url: openGraph['og:url'] ?? pageUrl,
      siteName: openGraph['og:site_name'] ?? null,
      type: openGraph['og:type'] ?? null,
      twitterCard: twitter['twitter:card'] ?? null,
      twitterSite: twitter['twitter:site'] ?? null,
    },
  };
}

/* ────────────────────────── JSON-LD ────────────────────────── */

export function extractJsonLd($: CheerioRoot): JsonLdEntity[] {
  const entities: JsonLdEntity[] = [];
  let index = 0;

  $('script[type="application/ld+json" i]').each((_, el) => {
    const rawText = $(el).contents().text().trim() || $(el).html()?.trim() || '';
    if (!rawText) {
      entities.push({ types: [], raw: {}, valid: false, error: 'Empty JSON-LD block', index: index++ });
      return;
    }
    try {
      const parsed: unknown = JSON.parse(rawText);
      for (const item of flattenJsonLd(parsed)) {
        if (item && typeof item === 'object') {
          entities.push({
            types: extractTypes(item as Record<string, unknown>),
            raw: item as Record<string, unknown>,
            valid: true,
            index: index++,
          });
        }
      }
    } catch (err) {
      entities.push({
        types: [],
        raw: {},
        valid: false,
        error: err instanceof Error ? err.message : 'Invalid JSON',
        index: index++,
      });
    }
  });

  return entities;
}

function flattenJsonLd(input: unknown): unknown[] {
  if (Array.isArray(input)) return input.flatMap((i) => flattenJsonLd(i));
  if (input && typeof input === 'object') {
    const obj = input as Record<string, unknown>;
    if (Array.isArray(obj['@graph'])) return obj['@graph'].flatMap((i) => flattenJsonLd(i));
    return [obj];
  }
  return [];
}

export function extractTypes(obj: Record<string, unknown>): string[] {
  const raw = obj['@type'];
  const types: string[] = [];
  const push = (v: unknown) => {
    if (typeof v === 'string') {
      // Strip schema.org prefix if present
      types.push(v.replace(/^https?:\/\/schema\.org\//i, ''));
    } else if (Array.isArray(v)) {
      for (const item of v) push(item);
    }
  };
  push(raw);
  return types;
}

/* ────────────────────────── Mixed content ────────────────────────── */

export function detectMixedContent($: CheerioRoot): MixedContentItem[] {
  const found: MixedContentItem[] = [];
  const add = (type: MixedContentItem['type'], url: string | undefined, tag: string) => {
    if (!url) return;
    const trimmed = url.trim();
    if (trimmed.toLowerCase().startsWith('http://')) {
      found.push({ type, url: trimmed, tag });
    }
  };

  $('script[src]').each((_, el) => add('script', $(el).attr('src'), 'script'));
  $('link[rel="stylesheet" i][href]').each((_, el) => add('stylesheet', $(el).attr('href'), 'link'));
  $('link[rel="icon" i][href], link[rel="shortcut icon" i][href], link[rel="apple-touch-icon" i][href]').each((_, el) =>
    add('link', $(el).attr('href'), 'link')),
  $('img[src]').each((_, el) => add('image', $(el).attr('src'), 'img'));
  $('img[srcset]').each((_, el) => {
    const srcset = $(el).attr('srcset') ?? '';
    for (const part of srcset.split(',')) add('image', part.trim().split(' ')[0], 'img[srcset]');
  });
  $('source[srcset]').each((_, el) => {
    const srcset = $(el).attr('srcset') ?? '';
    for (const part of srcset.split(',')) add('image', part.trim().split(' ')[0], 'source[srcset]');
  });
  $('iframe[src]').each((_, el) => add('iframe', $(el).attr('src'), 'iframe'));
  $('video[src], audio[src], source[src]').each((_, el) => add('media', $(el).attr('src'), el.tagName ?? 'media'));
  $('video[poster]').each((_, el) => add('media', $(el).attr('poster'), 'video[poster]'));
  $('form[action]').each((_, el) => add('form', $(el).attr('action'), 'form'));
  $('object[data]').each((_, el) => add('other', $(el).attr('data'), 'object'));
  $('embed[src]').each((_, el) => add('other', $(el).attr('src'), 'embed'));

  // Deduplicate by type+url
  const seen = new Set<string>();
  return found.filter((f) => {
    const key = `${f.type}|${f.url}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/* ────────────────────────── Meta robots ────────────────────────── */

export function extractMetaRobots($: CheerioRoot): Array<{
  name: string;
  content: string;
  noindex: boolean;
  nofollow: boolean;
  noarchive: boolean;
  nosnippet: boolean;
}> {
  const results: Array<{
    name: string;
    content: string;
    noindex: boolean;
    nofollow: boolean;
    noarchive: boolean;
    nosnippet: boolean;
  }> = [];

  $('meta[name="robots" i], meta[name="googlebot" i], meta[name="bingbot" i]').each((_, el) => {
    const $el = $(el);
    const name = ($el.attr('name') ?? 'robots').toLowerCase();
    const content = ($el.attr('content') ?? '').toLowerCase();
    results.push({
      name,
      content,
      noindex: /\bnoindex\b/.test(content) || /\bnone\b/.test(content),
      nofollow: /\bnofollow\b/.test(content) || /\bnone\b/.test(content),
      noarchive: /\bnoarchive\b/.test(content),
      nosnippet: /\bnosnippet\b/.test(content),
    });
  });
  return results;
}

/* ────────────────────────── Misc helpers ────────────────────────── */

export function getFavicon($: CheerioRoot, baseUrl: string): string | null {
  const el = $('link[rel~="icon" i]').first();
  const href = el.attr('href');
  if (href) {
    try {
      return new URL(href, baseUrl).toString();
    } catch {
      return href;
    }
  }
  return null;
}

export function getMetaGenerator($: CheerioRoot): string | null {
  return getMetaByName($, 'generator');
}

export function countInternalExternal($: CheerioRoot, baseUrl: string): { internal: number; external: number } {
  let internal = 0;
  let external = 0;
  $('a[href]').each((_, el) => {
    const href = $(el).attr('href') ?? '';
    const { classification } = classifyHref(href, baseUrl);
    if (classification === 'internal') internal++;
    else if (classification === 'external') external++;
  });
  return { internal, external };
}

export function extractHreflang($: CheerioRoot, baseUrl: string): Array<{ hreflang: string; href: string }> {
  const tags: Array<{ hreflang: string; href: string }> = [];
  $('link[rel="alternate" i][hreflang]').each((_, el) => {
    const $el = $(el);
    const hreflang = $el.attr('hreflang')?.trim();
    const href = $el.attr('href')?.trim();
    if (!hreflang || !href) return;
    let resolved = href;
    try {
      resolved = new URL(href, baseUrl).toString();
    } catch {
      /* keep raw */
    }
    tags.push({ hreflang, href: resolved });
  });
  return tags;
}

export function extractContactLinks($: CheerioRoot): { mailto: string[]; tel: string[] } {
  const mailto = new Set<string>();
  const tel = new Set<string>();
  $('a[href]').each((_, el) => {
    const href = $(el).attr('href')?.trim() ?? '';
    const lower = href.toLowerCase();
    if (lower.startsWith('mailto:')) mailto.add(href.slice(7).split('?')[0] ?? '');
    if (lower.startsWith('tel:')) tel.add(href.slice(4).trim());
  });
  return { mailto: [...mailto], tel: [...tel] };
}

export function countWordsInPage($: CheerioRoot): number {
  return countWords(extractVisibleText($, true));
}

export function uniqueWordCount($: CheerioRoot): number {
  return new Set(tokenize(extractVisibleText($, true))).size;
}

export function getDocumentSize(html: string): number {
  return Buffer.byteLength(html, 'utf8');
}

export { truncate };
