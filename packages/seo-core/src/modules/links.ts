import type { AuditItem, EngineContext, LinksData, ModuleDefinition } from '../types.js';
import { checkUrlStatus, mapWithConcurrency, type FetchOptions } from '../http/fetcher.js';
import { extractLinks, normalizeHost } from '../parsers/html.js';
import { buildSsrfOptionsFromRules } from '../security/url.js';

function buildFetchOptions(ctx: EngineContext): FetchOptions {
  const c = ctx.rules.crawler;
  return {
    userAgent: c.userAgent,
    acceptLanguage: c.acceptLanguage,
    timeoutMs: c.requestTimeoutMs,
    maxRedirects: c.maxRedirects,
    maxBytes: 0,
    ssrf: buildSsrfOptionsFromRules(ctx.rules, ctx.env),
  };
}

export const linksModule: ModuleDefinition<LinksData> = {
  id: 'links',
  title: 'Links',
  scored: true,
  async run(ctx) {
    const { $, rules, finalUrl } = ctx;
    const cfg = rules.links;
    const items: AuditItem[] = [];

    const links = extractLinks($, finalUrl, cfg.anchorText.genericPatterns);
    const internal = links.filter((l) => l.classification === 'internal');
    const external = links.filter((l) => l.classification === 'external');
    const nofollow = links.filter((l) => l.nofollow);
    const sponsored = links.filter((l) => l.sponsored);
    const ugc = links.filter((l) => l.ugc);
    const checkable = links.filter((l) => (l.classification === 'internal' || l.classification === 'external') && l.resolvedUrl);

    // Deduplicate by resolved URL before HTTP checks to save requests.
    const uniqueUrls = [...new Set(checkable.map((l) => l.resolvedUrl!))];
    const toCheck = uniqueUrls.slice(0, rules.crawler.maxLinkChecks);
    const truncated = uniqueUrls.length > toCheck.length;

    ctx.progress('links', 0.1, `Checking ${toCheck.length} link(s)`);
    const fetchOpts = buildFetchOptions(ctx);
    let timeouts = 0;

    const statusByUrl = new Map<string, { status: number | null; error?: string }>();
    if (cfg.checkBroken && toCheck.length > 0) {
      const results = await mapWithConcurrency(toCheck, rules.crawler.linkCheckConcurrency, async (url) => {
        const res = await checkUrlStatus(url, fetchOpts);
        return { url, ...res };
      });
      for (const r of results) {
        statusByUrl.set(r.url, { status: r.status, error: r.error });
        if (r.error && /timed? ?out/i.test(r.error)) timeouts++;
      }
    }
    ctx.progress('links', 0.9, 'Summarising link profile');

    for (const link of links) {
      if (!link.resolvedUrl) continue;
      const res = statusByUrl.get(link.resolvedUrl);
      if (!res) continue;
      link.status = res.status;
      link.error = res.error;
      link.broken = res.status !== null && res.status >= 400;
    }

    const brokenLinks = links.filter((l) => l.broken);
    const broken404 = brokenLinks.filter((l) => (l.status ?? 0) >= 400 && (l.status ?? 0) < 500);
    const broken5xx = brokenLinks.filter((l) => (l.status ?? 0) >= 500);

    /* ── Broken links ── */
    let brokenStatus: AuditItem['status'] = 'pass';
    let brokenMessage = 'No broken links detected.';
    if (!cfg.checkBroken) {
      brokenStatus = 'not_configured';
      brokenMessage = 'Broken link checking is disabled in configuration.';
    } else if (brokenLinks.length > 0) {
      brokenStatus = 'error';
      brokenMessage = `${brokenLinks.length} broken link(s) detected (${broken404.length} × 4xx, ${broken5xx.length} × 5xx).`;
    } else if (timeouts > 0) {
      brokenStatus = 'warning';
      brokenMessage = `No confirmed 4xx/5xx links, but ${timeouts} URL(s) timed out.`;
    } else {
      brokenMessage = `Checked ${toCheck.length} unique link target(s) — all reachable.`;
    }
    items.push({
      id: 'links.broken',
      label: 'Broken links',
      status: brokenStatus,
      weight: cfg.weight,
      message: brokenMessage,
      details: {
        checked: toCheck.length,
        broken: brokenLinks.length,
        broken4xx: broken404.length,
        broken5xx: broken5xx.length,
        timeouts,
        truncated,
        samples: brokenLinks.slice(0, 15).map((l) => ({ href: l.href, status: l.status, error: l.error, text: l.text })),
      },
      recommendation: 'Fix or remove links returning 4xx/5xx, and update links that redirect to avoid wasted crawl budget.',
    });

    /* ── Internal / external ratio ── */
    const totalClassified = internal.length + external.length;
    const internalRatio = totalClassified > 0 ? internal.length / totalClassified : 0;
    const externalRatio = totalClassified > 0 ? external.length / totalClassified : 0;
    let ratioStatus: AuditItem['status'] = 'pass';
    let ratioMessage = `Internal links ${internal.length} (${(internalRatio * 100).toFixed(0)}%), external ${external.length} (${(externalRatio * 100).toFixed(0)}%).`;
    if (totalClassified === 0) {
      ratioStatus = 'warning';
      ratioMessage = 'No internal or external links found on the page.';
    } else if (internalRatio < cfg.ratio.minInternalRatio) {
      ratioStatus = 'warning';
      ratioMessage = `Internal link share is low: ${(internalRatio * 100).toFixed(0)}% (minimum recommended ${(cfg.ratio.minInternalRatio * 100).toFixed(0)}%).`;
    }
    items.push({
      id: 'links.internalExternalRatio',
      label: 'Internal vs external link ratio',
      status: ratioStatus,
      weight: cfg.ratio.weight,
      message: ratioMessage,
      details: { internal: internal.length, external: external.length, internalRatio: Number(internalRatio.toFixed(3)), externalRatio: Number(externalRatio.toFixed(3)) },
      recommendation: 'Add contextual internal links to related pages so link equity flows through your own site.',
    });

    /* ── Generic anchor text ── */
    const genericAnchors = links.filter((l) => l.isGenericAnchor).map((l) => ({ text: l.text, href: l.href }));
    items.push({
      id: 'links.anchorText',
      label: 'Descriptive anchor text',
      status: genericAnchors.length === 0 ? 'pass' : 'warning',
      weight: cfg.anchorText.weight,
      message:
        genericAnchors.length === 0
          ? 'All link anchors are descriptive.'
          : `${genericAnchors.length} link(s) use generic anchor text (e.g. "click here", "read more").`,
      details: { count: genericAnchors.length, samples: genericAnchors.slice(0, 15) },
      recommendation: 'Replace generic anchors with text that describes the destination page (e.g. "SEO audit checklist").',
    });

    /* ── rel attributes on external links ── */
    const externalWithoutRel = external
      .filter((l) => !l.nofollow && !l.sponsored && !l.ugc)
      .map((l) => ({ href: l.href, text: l.text }));
    const paidOrUgcUnmarked = external.filter((l) => l.sponsored || l.ugc).length;
    let relStatus: AuditItem['status'] = 'pass';
    let relMessage = `${nofollow.length} nofollow, ${sponsored.length} sponsored, ${ugc.length} ugc attribute(s) found.`;
    if (cfg.relAttributes.warnOnExternalWithoutRel && external.length > 0 && externalWithoutRel.length === external.length && external.length > 5) {
      relStatus = 'warning';
      relMessage = `${external.length} external links found with no rel attributes — confirm none are paid or user-generated.`;
    }
    items.push({
      id: 'links.relAttributes',
      label: 'rel="nofollow|sponsored|ugc" attributes',
      status: relStatus,
      weight: cfg.relAttributes.weight,
      message: relMessage,
      details: {
        nofollow: nofollow.length,
        sponsored: sponsored.length,
        ugc: ugc.length,
        externalWithoutRel: externalWithoutRel.length,
        paidOrUgcUnmarked,
        samples: externalWithoutRel.slice(0, 10),
      },
      recommendation: 'Mark paid links rel="sponsored", user-generated links rel="ugc", and untrusted links rel="nofollow".',
    });

    /* ── External domains ── */
    const domainCounts = new Map<string, number>();
    for (const l of external) {
      if (!l.resolvedUrl) continue;
      try {
        const host = normalizeHost(new URL(l.resolvedUrl).hostname);
        domainCounts.set(host, (domainCounts.get(host) ?? 0) + 1);
      } catch { /* ignore */ }
    }
    const externalDomains = [...domainCounts.entries()]
      .map(([domain, count]) => ({ domain, count }))
      .sort((a, b) => b.count - a.count);

    const data: LinksData = {
      total: links.length,
      internal: internal.length,
      external: external.length,
      nofollow: nofollow.length,
      sponsored: sponsored.length,
      ugc: ugc.length,
      internalRatio: Number(internalRatio.toFixed(3)),
      externalRatio: Number(externalRatio.toFixed(3)),
      genericAnchors,
      brokenLinks,
      externalWithoutRel,
      check: {
        checked: toCheck.length,
        broken: brokenLinks.length,
        timeouts,
        truncated,
      },
      links: links.slice(0, 500),
      externalDomains,
    };

    return { data, items, dataStatus: 'live' };
  },
};
