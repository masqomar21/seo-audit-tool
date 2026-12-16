import type { AuditItem, EngineContext, MetricValue, ModuleDefinition, PageSpeedData, PageSpeedFallbackData, StrategyMetrics } from '../types.js';
import { fetchWithRedirects, type FetchOptions } from '../http/fetcher.js';
import { buildSsrfOptionsFromRules } from '../security/url.js';
import { emptyStrategy, fetchPsiStrategy } from '../providers/pagespeed.js';
import { clampScore } from '../scoring.js';

function metricStatus(m: MetricValue): AuditItem['status'] {
  if (m.rating === 'unknown') return 'not_configured';
  return m.rating === 'good' ? 'pass' : 'warning';
}

function metricMessage(name: string, m: MetricValue, good: string, needs: string): string {
  if (m.rating === 'unknown') return `${name}: no data available.`;
  const sourceLabel = m.source === 'crux' ? 'CrUX field data (p75)' : 'Lighthouse lab data';
  const ratingLabel = m.rating === 'good' ? 'Good' : m.rating === 'needs-improvement' ? 'Needs Improvement' : 'Poor';
  return `${name} ${m.display ?? '—'} — ${ratingLabel} (threshold ≤ ${good}, needs improvement ≤ ${needs}; ${sourceLabel}).`;
}

/** Transparent fallback: HTTP header + asset size heuristics when PSI is unavailable. */
async function runFallback(ctx: EngineContext): Promise<PageSpeedFallbackData> {
  const { $, rules, finalUrl } = ctx;
  const cfg = rules.pageSpeed.fallback;
  const headers = ctx.fetch.headers;
  const contentEncoding = headers['content-encoding'] ?? null;
  const cacheControl = headers['cache-control'] ?? null;
  const htmlBytes = Buffer.byteLength(ctx.html, 'utf8');

  const assetUrls = new Set<string>();
  $('script[src], link[rel="stylesheet" i][href], img[src]').each((_, el) => {
    const $el = $(el);
    const raw = $el.attr('src') ?? $el.attr('href');
    if (!raw) return;
    try {
      assetUrls.add(new URL(raw, finalUrl).toString());
    } catch { /* ignore */ }
  });

  const fetchOpts: FetchOptions = {
    userAgent: rules.crawler.userAgent,
    acceptLanguage: rules.crawler.acceptLanguage,
    timeoutMs: Math.min(rules.crawler.requestTimeoutMs, 8000),
    maxRedirects: 2,
    maxBytes: 0,
    ssrf: buildSsrfOptionsFromRules(rules, ctx.env),
  };

  const assets = [...assetUrls].slice(0, 15);
  const largeAssets: PageSpeedFallbackData['largeAssets'] = [];
  let totalAssetBytes = 0;
  let cacheHeadersOnAssets = 0;
  let assetRequestsChecked = 0;

  for (const assetUrl of assets) {
    const res = await fetchWithRedirects(assetUrl, { ...fetchOpts, method: 'HEAD', acceptBody: false });
    assetRequestsChecked++;
    if (res.status >= 200 && res.status < 400) {
      const len = Number(res.headers['content-length'] ?? 0);
      const type = res.headers['content-type'] ?? 'unknown';
      if (Number.isFinite(len) && len > 0) {
        totalAssetBytes += len;
        if (len > cfg.largeAssetThresholdBytes) largeAssets.push({ url: assetUrl, bytes: len, type });
      }
      if (/max-age|immutable|public/i.test(res.headers['cache-control'] ?? '')) cacheHeadersOnAssets++;
    }
  }

  return {
    contentEncoding,
    cacheControl,
    compressionEnabled: contentEncoding !== null && /gzip|br|deflate/i.test(contentEncoding),
    htmlBytes,
    totalAssetBytes: assetRequestsChecked > 0 ? totalAssetBytes : null,
    largeAssets: largeAssets.sort((a, b) => b.bytes - a.bytes),
    assetCount: assetUrls.size,
    httpVersion: null,
    serverResponseMs: ctx.fetch.durationMs,
    tls: new URL(finalUrl).protocol === 'https:',
    cacheHeadersOnAssets,
    assetRequestsChecked,
  };
}

export const pageSpeedModule: ModuleDefinition<PageSpeedData> = {
  id: 'pageSpeed',
  title: 'PageSpeed',
  scored: true,
  async run(ctx) {
    const { rules, env, finalUrl } = ctx;
    const cfg = rules.pageSpeed;
    const apiKey = env[cfg.apiKeyEnv] || env.PAGESPEED_API_KEY || '';
    const customProvider = Boolean(ctx.deps.pageSpeed);
    const apiConfigured = customProvider || Boolean(apiKey);
    const items: AuditItem[] = [];

    const fallback = await runFallback(ctx);
    const strategies: Record<'mobile' | 'desktop', StrategyMetrics> = {
      mobile: emptyStrategy('mobile', rules),
      desktop: emptyStrategy('desktop', rules),
    };

    let apiError: string | null = null;
    if (apiConfigured) {
      ctx.progress('pageSpeed', 0.2, 'Calling PageSpeed Insights API (mobile & desktop)');
      if (ctx.deps.pageSpeed) {
        try {
          const provided = await ctx.deps.pageSpeed(finalUrl, rules, env);
          strategies.mobile = provided.strategies.mobile;
          strategies.desktop = provided.strategies.desktop;
          apiError = provided.strategies.mobile.error ?? provided.strategies.desktop.error ?? null;
        } catch (err) {
          apiError = err instanceof Error ? err.message : 'PageSpeed provider failed';
          strategies.mobile = emptyStrategy('mobile', rules, apiError);
          strategies.desktop = emptyStrategy('desktop', rules, apiError);
        }
      } else {
        const [mobile, desktop] = await Promise.all([
          fetchPsiStrategy(finalUrl, 'mobile', rules, env),
          fetchPsiStrategy(finalUrl, 'desktop', rules, env),
        ]);
        strategies.mobile = mobile;
        strategies.desktop = desktop;
        apiError = mobile.error ?? desktop.error ?? null;
      }
    }

    const hasApiData = strategies.mobile.performanceScore !== null || strategies.desktop.performanceScore !== null
      || strategies.mobile.metrics.lcp.value !== null || strategies.desktop.metrics.lcp.value !== null;

    const activeSource: PageSpeedData['activeSource'] = !apiConfigured
      ? 'not_configured'
      : hasApiData
        ? 'live_api'
        : 'baseline_fallback';

    /* ── Build audit items ── */
    if (activeSource === 'live_api') {
      for (const strategy of cfg.strategies) {
        const s = strategies[strategy];
        const label = strategy === 'mobile' ? 'Mobile' : 'Desktop';

        items.push({
          id: `pagespeed.${strategy}.performance`,
          label: `${label} performance score`,
          status: s.performanceScore === null ? 'not_configured' : s.performanceScore >= 90 ? 'pass' : s.performanceScore >= 50 ? 'warning' : 'error',
          weight: 2,
          message: s.performanceScore === null
            ? `${label} Lighthouse performance score unavailable.`
            : `${label} Lighthouse performance score: ${s.performanceScore}/100.`,
          details: { score: s.performanceScore },
          recommendation: 'Optimise render-blocking resources, image delivery, and JavaScript execution to raise the performance score.',
        });

        items.push({
          id: `pagespeed.${strategy}.lcp`,
          label: `${label} LCP`,
          status: metricStatus(s.metrics.lcp),
          weight: 2,
          message: metricMessage(`${label} LCP`, s.metrics.lcp, '2.5 s', '4.0 s'),
          details: s.metrics.lcp as unknown as Record<string, unknown>,
          recommendation: 'Improve LCP by optimising the hero image (preload, modern format, CDN), reducing TTFB and removing render-blocking CSS.',
        });

        items.push({
          id: `pagespeed.${strategy}.inp`,
          label: `${label} INP`,
          status: metricStatus(s.metrics.inp),
          weight: 2,
          message: metricMessage(`${label} INP`, s.metrics.inp, '200 ms', '500 ms'),
          details: s.metrics.inp as unknown as Record<string, unknown>,
          recommendation: 'Reduce main-thread work: break up long tasks, defer non-critical JS, and avoid heavy event handlers.',
        });

        items.push({
          id: `pagespeed.${strategy}.cls`,
          label: `${label} CLS`,
          status: metricStatus(s.metrics.cls),
          weight: 2,
          message: metricMessage(`${label} CLS`, s.metrics.cls, '0.1', '0.25'),
          details: s.metrics.cls as unknown as Record<string, unknown>,
          recommendation: 'Set explicit width/height on images and embeds, reserve space for ads, and avoid injecting content above existing content.',
        });
      }
    } else {
      // No API key / API unavailable: report honestly and score only the
      // transparent HTTP-level heuristics.
      for (const strategy of cfg.strategies) {
        const s = strategies[strategy];
        const label = strategy === 'mobile' ? 'Mobile' : 'Desktop';
        for (const metricKey of ['lcp', 'inp', 'cls'] as const) {
          items.push({
            id: `pagespeed.${strategy}.${metricKey}`,
            label: `${label} ${metricKey.toUpperCase()}`,
            status: 'not_configured',
            weight: 1,
            message: apiKey
              ? `PageSpeed API did not return ${label} ${metricKey.toUpperCase()} data${apiError ? ` (${apiError})` : ''}.`
              : `Core Web Vitals (${metricKey.toUpperCase()}) require a PageSpeed Insights API key — not configured.`,
            details: { source: 'none' },
            recommendation: `Set PAGESPEED_API_KEY to measure real CrUX/Lab ${metricKey.toUpperCase()} values for ${label}.`,
          });
        }
        void s;
      }

      items.push({
        id: 'pagespeed.fallback.compression',
        label: 'Text compression (HTTP fallback)',
        status: fallback.compressionEnabled ? 'pass' : 'warning',
        weight: cfg.fallback.weight,
        message: fallback.compressionEnabled
          ? `Content-Encoding: ${fallback.contentEncoding}.`
          : 'No gzip/brotli compression detected on the HTML response.',
        details: { contentEncoding: fallback.contentEncoding, htmlBytes: fallback.htmlBytes },
        recommendation: 'Enable gzip or brotli compression for HTML, CSS and JavaScript responses.',
      });
      items.push({
        id: 'pagespeed.fallback.cache',
        label: 'Cache headers (HTTP fallback)',
        status: /max-age|public|immutable/i.test(fallback.cacheControl ?? '') ? 'pass' : 'warning',
        weight: cfg.fallback.weight,
        message: fallback.cacheControl
          ? `Cache-Control: ${fallback.cacheControl}.`
          : 'No Cache-Control header detected on the HTML response.',
        details: { cacheControl: fallback.cacheControl },
        recommendation: 'Send sensible Cache-Control headers (e.g. public, max-age=0, s-maxage=3600 for HTML; immutable for hashed assets).',
      });
      items.push({
        id: 'pagespeed.fallback.assets',
        label: 'Static asset weight (HTTP fallback)',
        status: fallback.largeAssets.length === 0 ? 'pass' : 'warning',
        weight: cfg.fallback.weight,
        message:
          fallback.assetRequestsChecked === 0
            ? 'No static assets could be measured.'
            : fallback.largeAssets.length === 0
              ? `${fallback.assetRequestsChecked} asset(s) checked — none above ${Math.round(cfg.fallback.largeAssetThresholdBytes / 1000)} KB.`
              : `${fallback.largeAssets.length} asset(s) exceed ${Math.round(cfg.fallback.largeAssetThresholdBytes / 1000)} KB.`,
        details: { largeAssets: fallback.largeAssets.slice(0, 10), totalAssetBytes: fallback.totalAssetBytes },
        recommendation: 'Compress images to WebP/AVIF, minify JS/CSS, and defer non-critical resources.',
      });
    }

    const data: PageSpeedData = {
      apiConfigured,
      apiKeyPresent: Boolean(apiKey) || customProvider,
      strategies,
      fallback,
      activeSource,
      thresholds: cfg.thresholds,
      message:
        activeSource === 'live_api'
          ? 'Core Web Vitals measured via Google PageSpeed Insights API v5 (CrUX + Lighthouse).'
          : activeSource === 'baseline_fallback'
            ? `PageSpeed API request failed${apiError ? `: ${apiError}` : ''}. Showing transparent HTTP-header fallback instead.`
            : 'PageSpeed Insights API key not configured. Core Web Vitals are reported as not_configured; a transparent HTTP-header fallback is shown.',
    };

    // Honest scoring: Core Web Vitals cannot be measured without PSI, so the
    // module is excluded from the weighted overall score when the API is not
    // configured / unavailable. Fallback items remain visible as diagnostics.
    const explicitScore = activeSource === 'live_api' ? undefined : null;

    return { data, items, dataStatus: activeSource, score: explicitScore };
  },
};
