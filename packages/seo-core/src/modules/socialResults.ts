import type { AuditItem, EngineContext, ModuleDefinition, SocialData } from '../types.js';
import { fetchWithRedirects, type FetchOptions } from '../http/fetcher.js';
import { extractSocial } from '../parsers/html.js';
import { buildSsrfOptionsFromRules } from '../security/url.js';

function fetchOptions(ctx: EngineContext): FetchOptions {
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

export const socialResultsModule: ModuleDefinition<SocialData> = {
  id: 'socialResults',
  title: 'Social Results',
  scored: true,
  async run(ctx) {
    const { $, rules, finalUrl } = ctx;
    const cfg = rules.socialResults;
    const items: AuditItem[] = [];
    const social = extractSocial($, finalUrl);

    /* ── Open Graph ── */
    const ogMissing = cfg.openGraph.required.filter((tag) => !social.openGraph[tag]);
    const ogOptionalMissing = cfg.openGraph.optional.filter((tag) => !social.openGraph[tag]);
    let ogStatus: AuditItem['status'] = 'pass';
    if (ogMissing.length > 0) ogStatus = ogMissing.length >= 3 ? 'error' : 'warning';
    items.push({
      id: 'social.openGraph',
      label: 'Open Graph tags',
      status: ogStatus,
      weight: cfg.openGraph.weight,
      message:
        ogMissing.length === 0
          ? `All required Open Graph tags present${ogOptionalMissing.length ? ` (optional missing: ${ogOptionalMissing.join(', ')})` : ''}.`
          : `Missing Open Graph tag(s): ${ogMissing.join(', ')}.`,
      details: { present: social.openGraph, missing: ogMissing, optionalMissing: ogOptionalMissing },
      recommendation: 'Add og:title, og:description, og:image, og:url and og:type so shared links render rich previews.',
    });

    /* ── Twitter Cards ── */
    const twMissing = cfg.twitterCard.required.filter((tag) => !social.twitter[tag]);
    let twStatus: AuditItem['status'] = 'pass';
    if (twMissing.length > 0) twStatus = twMissing.length >= 2 ? 'warning' : 'warning';
    items.push({
      id: 'social.twitterCard',
      label: 'Twitter Card tags',
      status: twStatus,
      weight: cfg.twitterCard.weight,
      message:
        twMissing.length === 0
          ? `Twitter Card configured (${social.twitter['twitter:card']}).`
          : `Missing Twitter Card tag(s): ${twMissing.join(', ')}.`,
      details: { present: social.twitter, missing: twMissing },
      recommendation: 'Add twitter:card (summary_large_image), twitter:title and twitter:image for X/Twitter previews.',
    });

    /* ── og:image accessibility ── */
    let imageStatus: AuditItem['status'] = 'pass';
    let imageMessage = 'No og:image declared.';
    const imageUrl = social.ogImageCheck.url;
    if (imageUrl) {
      const res = await fetchWithRedirects(imageUrl, { ...fetchOptions(ctx), method: 'HEAD', acceptBody: false });
      let status = res.status;
      let contentType = res.headers['content-type'] ?? null;
      let bytes = Number(res.headers['content-length'] ?? 0) || null;
      let error = res.error;

      // Some CDNs reject HEAD — retry with a tiny ranged GET.
      if (status === 405 || status === 403 || status === 0) {
        const getRes = await fetchWithRedirects(imageUrl, {
          ...fetchOptions(ctx),
          method: 'GET',
          maxBytes: 2048,
          headers: { Range: 'bytes=0-2047' },
        });
        status = getRes.status || status;
        contentType = getRes.headers['content-type'] ?? contentType;
        if (!bytes) {
          const range = getRes.headers['content-range']?.match(/\/(\d+)$/);
          bytes = range ? Number(range[1]) : getRes.bytes || null;
        }
        error = getRes.error ?? error;
      }

      social.ogImageCheck = {
        url: imageUrl,
        status: status || null,
        contentType,
        bytes,
        accessible: status >= 200 && status < 300 && (contentType === null || contentType.startsWith('image/')),
        error,
      };

      if (!social.ogImageCheck.accessible) {
        imageStatus = 'error';
        imageMessage = `og:image is not accessible (HTTP ${status || 'error'}${error ? `: ${error}` : ''}).`;
      } else if (contentType && !contentType.startsWith('image/')) {
        imageStatus = 'warning';
        imageMessage = `og:image returned ${contentType} instead of an image.`;
      } else if (bytes !== null && bytes > cfg.imageCheck.maxBytes) {
        imageStatus = 'warning';
        imageMessage = `og:image is ${(bytes / 1024 / 1024).toFixed(1)} MB (max ${(cfg.imageCheck.maxBytes / 1024 / 1024).toFixed(0)} MB).`;
      } else {
        imageStatus = 'pass';
        imageMessage = `og:image accessible (HTTP ${status}, ${contentType ?? 'image'}, ${bytes ? `${Math.round(bytes / 1024)} KB` : 'size unknown'}).`;
      }
    } else {
      imageStatus = 'error';
      imageMessage = 'No og:image or twitter:image declared — shared links will have no preview image.';
    }
    items.push({
      id: 'social.image',
      label: 'Social preview image',
      status: imageStatus,
      weight: cfg.imageCheck.weight,
      message: imageMessage,
      details: social.ogImageCheck as unknown as Record<string, unknown>,
      recommendation: 'Host a 1200×630 image over HTTPS and reference it in og:image (and twitter:image).',
    });

    return { data: social, items, dataStatus: 'live' };
  },
};
