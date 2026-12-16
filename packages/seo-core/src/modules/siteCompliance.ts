import type {
  AuditItem,
  EngineContext,
  FetchResult,
  MixedContentItem,
  ModuleDefinition,
  SiteComplianceData,
} from '../types.js';
import { fetchWithRedirects, type FetchOptions } from '../http/fetcher.js';
import { detectMixedContent, extractMetaRobots } from '../parsers/html.js';
import { getRulesForBot, getSitemapsFromRobots, isPathAllowed, parseRobotsTxt, type BotRuleSummary } from '../parsers/robots.js';
import { parseSitemapXml } from '../parsers/sitemap.js';
import { buildSsrfOptionsFromRules } from '../security/url.js';

function buildFetchOptions(ctx: EngineContext, overrides: Partial<FetchOptions> = {}): FetchOptions {
  const c = ctx.rules.crawler;
  return {
    userAgent: c.userAgent,
    acceptLanguage: c.acceptLanguage,
    timeoutMs: c.requestTimeoutMs,
    maxRedirects: c.maxRedirects,
    maxBytes: c.maxHtmlBytes,
    ssrf: buildSsrfOptionsFromRules(ctx.rules, ctx.env),
    ...overrides,
  };
}

async function safeFetch(url: string, options: FetchOptions): Promise<FetchResult> {
  try {
    return await fetchWithRedirects(url, options);
  } catch (err) {
    return {
      url,
      finalUrl: url,
      status: 0,
      ok: false,
      headers: {},
      body: null,
      bytes: 0,
      durationMs: 0,
      redirects: [],
      error: err instanceof Error ? err.message : 'Fetch failed',
      contentType: null,
    };
  }
}

export const siteComplianceModule: ModuleDefinition<SiteComplianceData> = {
  id: 'siteCompliance',
  title: 'Site Compliance',
  scored: true,
  async run(ctx) {
    const { $, rules, finalUrl, origin, fetch: pageFetch } = ctx;
    const cfg = rules.siteCompliance;
    const items: AuditItem[] = [];
    const fetchOpts = buildFetchOptions(ctx);

    /* ── HTTPS ── */
    const isHttps = new URL(finalUrl).protocol === 'https:';
    items.push({
      id: 'compliance.https',
      label: 'HTTPS enabled',
      status: isHttps ? 'pass' : 'error',
      weight: cfg.https.weight,
      message: isHttps ? 'Page is served over HTTPS.' : 'Page is served over plain HTTP — not secure.',
      details: { protocol: new URL(finalUrl).protocol },
      recommendation: 'Serve the site over HTTPS with a valid TLS certificate and 301-redirect all HTTP traffic.',
    });

    /* ── Redirect chain ── */
    const redirects = pageFetch.redirects ?? [];
    const totalHops = redirects.length;
    const chain = [ctx.inputUrl, ...redirects.map((r) => r.location ?? r.url)];
    const redirectStatus: AuditItem['status'] =
      totalHops === 0 ? 'pass' : totalHops <= cfg.redirectChain.maxHops ? 'warning' : 'error';
    items.push({
      id: 'compliance.redirectChain',
      label: 'Redirect chain',
      status: redirectStatus,
      weight: cfg.redirectChain.weight,
      message:
        totalHops === 0
          ? 'No redirects — the URL resolves directly (0 hops).'
          : `${totalHops} redirect hop(s) detected (max ${cfg.redirectChain.maxHops}).`,
      details: {
        totalHops,
        maxHops: cfg.redirectChain.maxHops,
        hops: redirects.map((r) => ({ url: r.url, status: r.status, location: r.location })),
        finalUrl: pageFetch.finalUrl,
      },
      recommendation: 'Link directly to the final destination and collapse multi-hop redirects into a single 301.',
    });

    /* ── robots.txt ── */
    ctx.progress('siteCompliance', 0.15, 'Fetching robots.txt');
    const robotsUrl = new URL('/robots.txt', origin).toString();
    const robotsRes = await safeFetch(robotsUrl, fetchOpts);
    const robotsExists = robotsRes.status === 200 && typeof robotsRes.body === 'string' && robotsRes.body.trim().length > 0;
    const parsedRobots = robotsExists ? parseRobotsTxt(robotsRes.body!) : { groups: [], sitemaps: [], host: null, rawLength: 0, lineCount: 0 };

    const wildcardRules = getRulesForBot(parsedRobots, '*');
    const googlebotRules = getRulesForBot(parsedRobots, 'Googlebot');
    const aiBotRules: Array<{ bot: string; present: boolean; disallowAll: boolean; allowAll: boolean }> = cfg.robotsTxt.aiBots.map((bot) => {
      const summary = getRulesForBot(parsedRobots, bot);
      return { bot, present: summary.present, disallowAll: summary.disallowAll, allowAll: summary.allowAll };
    });

    const robotsRequiredAgents: BotRuleSummary[] = cfg.robotsTxt.requiredUserAgents.map((ua) => getRulesForBot(parsedRobots, ua));
    const missingAgents = robotsRequiredAgents.filter((r) => !r.present).map((r) => r.bot);

    let robotsStatus: AuditItem['status'];
    let robotsMessage: string;
    if (!robotsExists) {
      robotsStatus = robotsRes.status === 404 ? 'error' : 'warning';
      robotsMessage = `robots.txt not available at ${robotsUrl} (HTTP ${robotsRes.status || 'error'}).`;
    } else if (missingAgents.length > 0) {
      robotsStatus = 'warning';
      robotsMessage = `robots.txt found but no explicit group for: ${missingAgents.join(', ')}.`;
    } else {
      robotsStatus = 'pass';
      robotsMessage = `robots.txt accessible (HTTP 200), ${parsedRobots.groups.length} group(s), ${parsedRobots.sitemaps.length} sitemap reference(s).`;
    }
    items.push({
      id: 'compliance.robotsTxt',
      label: 'robots.txt accessible & valid',
      status: robotsStatus,
      weight: cfg.robotsTxt.weight,
      message: robotsMessage,
      details: {
        url: robotsUrl,
        status: robotsRes.status,
        groups: parsedRobots.groups.length,
        sitemaps: parsedRobots.sitemaps,
        requiredAgents: robotsRequiredAgents,
        aiBotRules,
        googlebotPresent: googlebotRules.present,
        wildcardPresent: wildcardRules.present,
        pathAllowedForBot: isPathAllowed(parsedRobots, 'Googlebot', new URL(finalUrl).pathname),
      },
      recommendation: 'Publish /robots.txt with explicit User-agent groups for * and Googlebot, and include a Sitemap: directive.',
    });

    /* ── Sitemap ── */
    ctx.progress('siteCompliance', 0.35, 'Validating sitemap.xml');
    const sitemapCandidates = [
      ...getSitemapsFromRobots(parsedRobots, origin),
      new URL('/sitemap.xml', origin).toString(),
      new URL('/sitemap_index.xml', origin).toString(),
    ].filter((v, i, a) => a.indexOf(v) === i);

    let sitemapUrl = sitemapCandidates[0]!;
    let sitemapRes: FetchResult = await safeFetch(sitemapUrl, fetchOpts);
    let parsedSitemap = sitemapRes.body ? parseSitemapXml(sitemapRes.body, rules.crawler.sitemapMaxUrlsParsed) : null;

    // Walk remaining candidates only until one yields a valid sitemap; keep
    // the first candidate as the reported URL when none succeed.
    for (let i = 1; i < sitemapCandidates.length; i++) {
      if (sitemapRes.status === 200 && parsedSitemap && !parsedSitemap.invalidXml) break;
      const candidate = sitemapCandidates[i]!;
      const res = await safeFetch(candidate, fetchOpts);
      const parsed = res.body ? parseSitemapXml(res.body, rules.crawler.sitemapMaxUrlsParsed) : null;
      if (res.status === 200 && parsed && !parsed.invalidXml) {
        sitemapUrl = candidate;
        sitemapRes = res;
        parsedSitemap = parsed;
        break;
      }
    }

    // If it is a sitemap index, follow up to N child sitemaps to count URLs.
    let childSitemaps: string[] = [];
    let sampleUrls: SiteComplianceData['sitemap']['sample'] = [];
    let totalUrlCount = 0;
    let isIndex = false;

    if (parsedSitemap && !parsedSitemap.invalidXml) {
      if (parsedSitemap.kind === 'sitemapindex') {
        isIndex = true;
        childSitemaps = parsedSitemap.childSitemaps;
        const childrenToFetch = childSitemaps.slice(0, rules.crawler.maxSitemapIndexChildren);
        for (const child of childrenToFetch) {
          const childRes = await safeFetch(child, fetchOpts);
          if (childRes.status === 200 && childRes.body) {
            const childParsed = parseSitemapXml(childRes.body, rules.crawler.sitemapMaxUrlsParsed);
            totalUrlCount += childParsed.urls.length;
            if (sampleUrls.length < rules.crawler.sitemapSampleSize) {
              sampleUrls.push(...childParsed.urls.slice(0, rules.crawler.sitemapSampleSize - sampleUrls.length).map((u) => ({ loc: u.loc, lastmod: u.lastmod })));
            }
          }
        }
      } else {
        totalUrlCount = parsedSitemap.urls.length;
        sampleUrls = parsedSitemap.urls.slice(0, rules.crawler.sitemapSampleSize).map((u) => ({ loc: u.loc, lastmod: u.lastmod }));
      }
    }

    // Sample-check a few sitemap URLs for HTTP status.
    for (const sample of sampleUrls.slice(0, rules.crawler.sitemapSampleSize)) {
      const res = await safeFetch(sample.loc, { ...fetchOpts, method: 'HEAD', acceptBody: false, maxBytes: 0 });
      sample.status = res.status || null;
    }

    const sitemapOk = sitemapRes.status === cfg.sitemap.expectStatus && parsedSitemap !== null && !parsedSitemap.invalidXml && totalUrlCount > 0;
    items.push({
      id: 'compliance.sitemap',
      label: 'XML sitemap valid & accessible',
      status: sitemapOk ? 'pass' : sitemapRes.status === cfg.sitemap.expectStatus ? 'warning' : 'error',
      weight: cfg.sitemap.weight,
      message: sitemapOk
        ? `Sitemap accessible at ${sitemapUrl} with ${totalUrlCount} URL(s)${isIndex ? ` across ${childSitemaps.length} child sitemap(s)` : ''}.`
        : parsedSitemap?.invalidXml
          ? `Sitemap at ${sitemapUrl} is not valid XML: ${parsedSitemap.error}`
          : sitemapRes.status === cfg.sitemap.expectStatus
            ? `Sitemap at ${sitemapUrl} returned HTTP 200 but contains no URLs.`
            : `Sitemap not found (HTTP ${sitemapRes.status || 'error'}) at ${sitemapCandidates.join(', ')}.`,
      details: {
        url: sitemapUrl,
        status: sitemapRes.status,
        isIndex,
        urlCount: totalUrlCount,
        childSitemaps,
        invalidXml: parsedSitemap?.invalidXml ?? false,
        sample: sampleUrls,
      },
      recommendation: 'Publish a valid XML sitemap at /sitemap.xml, reference it in robots.txt, and keep only canonical, indexable URLs.',
    });

    /* ── Meta robots ── */
    const metaRobots = extractMetaRobots($);
    const noindexFound = metaRobots.some((m) => m.noindex);
    const nofollowFound = metaRobots.some((m) => m.nofollow);
    let metaRobotsStatus: AuditItem['status'] = 'pass';
    let metaRobotsMessage = 'No restrictive meta robots directives found — page is indexable.';
    if (noindexFound && cfg.metaRobots.forbidNoindex) {
      metaRobotsStatus = 'error';
      metaRobotsMessage = 'Page is marked noindex — it will be excluded from search results.';
    } else if (nofollowFound && cfg.metaRobots.forbidNofollow) {
      metaRobotsStatus = 'warning';
      metaRobotsMessage = 'Page is marked nofollow — link equity will not flow from this page.';
    }
    const xRobotsTag = pageFetch.headers['x-robots-tag'] ?? null;
    if (xRobotsTag && /noindex/i.test(xRobotsTag) && cfg.metaRobots.forbidNoindex) {
      metaRobotsStatus = 'error';
      metaRobotsMessage = `X-Robots-Tag header contains noindex (${xRobotsTag}).`;
    }
    items.push({
      id: 'compliance.metaRobots',
      label: 'Indexability (meta robots)',
      status: metaRobotsStatus,
      weight: cfg.metaRobots.weight,
      message: metaRobotsMessage,
      details: { metaRobots, xRobotsTag },
      recommendation: 'Remove noindex/nofollow directives from pages that should rank.',
    });

    /* ── 404 handling ── */
    const notFoundUrl = new URL(`/seo-audit-404-check-${Date.now().toString(36)}-nonexistent`, origin).toString();
    const notFoundRes = await safeFetch(notFoundUrl, fetchOpts);
    const isSoft404 =
      notFoundRes.status === 200 &&
      typeof notFoundRes.body === 'string' &&
      /<html|<!doctype html/i.test(notFoundRes.body) &&
      !/404|not found|page not found|halaman tidak ditemukan/i.test(notFoundRes.body.slice(0, 5000));
    const returns404 = notFoundRes.status === 404;
    items.push({
      id: 'compliance.404',
      label: '404 handling',
      status: returns404 ? 'pass' : 'warning',
      weight: cfg.notFoundHandling.weight,
      message: returns404
        ? 'Non-existent URLs correctly return HTTP 404.'
        : isSoft404
          ? 'Non-existent URL returns HTTP 200 (soft 404) — search engines may index the error page.'
          : `Non-existent URL returned HTTP ${notFoundRes.status || 'error'} instead of 404.`,
      details: { testedUrl: notFoundUrl, status: notFoundRes.status, isSoft404 },
      recommendation: 'Return a real HTTP 404 status with a helpful "not found" page for missing content.',
    });

    /* ── Mixed content ── */
    const mixedContent: MixedContentItem[] = isHttps ? detectMixedContent($) : [];
    items.push({
      id: 'compliance.mixedContent',
      label: 'Mixed content',
      status: mixedContent.length === 0 ? 'pass' : 'error',
      weight: cfg.mixedContent.weight,
      message:
        !isHttps
          ? 'Skipped — page is not served over HTTPS.'
          : mixedContent.length === 0
            ? 'No insecure HTTP sub-resources detected on this HTTPS page.'
            : `${mixedContent.length} insecure HTTP resource(s) loaded on an HTTPS page.`,
      details: { items: mixedContent.slice(0, 20), count: mixedContent.length },
      recommendation: 'Load every script, stylesheet, image and iframe over HTTPS (or protocol-relative URLs upgraded to https).',
    });

    const data: SiteComplianceData = {
      https: isHttps,
      redirectChain: {
        hops: redirects,
        totalHops,
        finalUrl: pageFetch.finalUrl,
        finalStatus: pageFetch.status,
        chain,
      },
      robotsTxt: {
        url: robotsUrl,
        status: robotsRes.status || null,
        exists: robotsExists,
        groups: parsedRobots.groups,
        sitemaps: parsedRobots.sitemaps,
        rawLength: parsedRobots.rawLength,
        aiBotRules,
        googlebotPresent: googlebotRules.present,
        wildcardPresent: wildcardRules.present,
        error: robotsRes.error,
      },
      sitemap: {
        url: sitemapUrl,
        status: sitemapRes.status || null,
        exists: sitemapRes.status === 200,
        isIndex,
        urlCount: totalUrlCount,
        childSitemaps,
        sample: sampleUrls,
        invalidXml: parsedSitemap?.invalidXml ?? false,
        error: parsedSitemap?.error ?? sitemapRes.error,
      },
      metaRobots,
      notFoundHandling: {
        testedUrl: notFoundUrl,
        status: notFoundRes.status || null,
        isSoft404,
        returns404,
      },
      mixedContent,
      xRobotsTag,
      securityHeaders: {
        'strict-transport-security': pageFetch.headers['strict-transport-security'] ?? null,
        'content-security-policy': pageFetch.headers['content-security-policy'] ?? null,
        'x-content-type-options': pageFetch.headers['x-content-type-options'] ?? null,
        'x-frame-options': pageFetch.headers['x-frame-options'] ?? null,
        'referrer-policy': pageFetch.headers['referrer-policy'] ?? null,
      },
    };

    return { data, items, dataStatus: 'live' };
  },
};
