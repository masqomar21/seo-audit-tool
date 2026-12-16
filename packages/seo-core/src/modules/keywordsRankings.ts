import type {
  AuditItem,
  EngineContext,
  KeywordEntry,
  KeywordsRankingsData,
  ModuleDefinition,
} from '../types.js';
import {
  extractVisibleText,
  getHtmlLang,
  getMetaByName,
  getTitle,
} from '../parsers/html.js';
import { countWords, extractKeywords, tokenize } from '../parsers/text.js';
import { discoverGscSiteUrl, resolveGscAuth } from '../providers/gsc.js';

/** Optional SERP API adapter (SerpApi-compatible). */
export async function fetchSerpResults(
  query: string,
  domain: string,
  rules: EngineContext['rules'],
  env: Record<string, string | undefined>,
): Promise<KeywordsRankingsData['serp']> {
  const key = env[rules.keywordsRankings.serpApi.envKey] || env.SERPAPI_KEY;
  if (!key) {
    return { configured: false, results: [] };
  }
  try {
    const params = new URLSearchParams({ engine: 'google', q: query, api_key: key, num: '20' });
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15000);
    const res = await fetch(`${rules.keywordsRankings.serpApi.endpoint}?${params.toString()}`, { signal: controller.signal });
    clearTimeout(timer);
    if (!res.ok) return { configured: true, results: [], error: `SERP API returned HTTP ${res.status}` };
    const json = (await res.json()) as { organic_results?: Array<{ position?: number; title?: string; link?: string }>; error?: string };
    if (json.error) return { configured: true, results: [], error: json.error };
    const results = (json.organic_results ?? []).slice(0, 20).map((r) => {
      let resultDomain = '';
      try {
        resultDomain = new URL(r.link ?? '').hostname.replace(/^www\./, '');
      } catch { /* ignore */ }
      return {
        position: r.position ?? 0,
        title: r.title ?? '',
        url: r.link ?? '',
        domain: resultDomain,
      };
    });
    void domain;
    return { configured: true, results };
  } catch (err) {
    return { configured: true, results: [], error: err instanceof Error ? err.message : 'SERP request failed' };
  }
}

/** Optional Google Search Console adapter (Search Analytics API). */
export async function fetchGscQueries(
  siteUrl: string,
  rules: EngineContext['rules'],
  env: Record<string, string | undefined>,
  domainHint = '',
): Promise<KeywordsRankingsData['gsc']> {
  const { auth, error: authError } = await resolveGscAuth(env);
  if (!auth) {
    return { configured: false, queries: [], ...(authError ? { error: authError } : {}) };
  }

  let token: string;
  try {
    token = await auth.getToken();
  } catch (err) {
    return {
      configured: true,
      queries: [],
      error: err instanceof Error ? err.message : 'GSC token request failed',
    };
  }

  // Explicit site wins; otherwise ask Search Console which properties the
  // service account can actually see and pick the matching one.
  let site = (siteUrl || env[rules.keywordsRankings.gsc.siteUrlEnv] || '').trim();
  if (!site) {
    const domain = domainHint || siteUrl;
    const discovered = await discoverGscSiteUrl(domain, token);
    if (!discovered.siteUrl) {
      return { configured: true, queries: [], error: discovered.error ?? 'GSC_SITE_URL not configured' };
    }
    site = discovered.siteUrl;
  }

  try {
    const end = new Date();
    const start = new Date(end.getTime() - 28 * 86400000);
    const url = `https://www.googleapis.com/webmasters/v3/sites/${encodeURIComponent(site)}/searchAnalytics/query`;
    const res = await fetch(url, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        startDate: start.toISOString().slice(0, 10),
        endDate: end.toISOString().slice(0, 10),
        dimensions: ['query'],
        rowLimit: 25,
      }),
    });
    if (!res.ok) return { configured: true, queries: [], error: `GSC API returned HTTP ${res.status}` };
    const json = (await res.json()) as { rows?: Array<{ keys?: string[]; clicks?: number; impressions?: number; ctr?: number; position?: number }> };
    const queries = (json.rows ?? []).map((row) => ({
      query: row.keys?.[0] ?? '',
      clicks: row.clicks ?? 0,
      impressions: row.impressions ?? 0,
      ctr: Number(((row.ctr ?? 0) * 100).toFixed(2)),
      position: Number((row.position ?? 0).toFixed(1)),
    }));
    return { configured: true, queries };
  } catch (err) {
    return { configured: true, queries: [], error: err instanceof Error ? err.message : 'GSC request failed' };
  }
}

export const keywordsRankingsModule: ModuleDefinition<KeywordsRankingsData> = {
  id: 'keywordsRankings',
  title: 'Keywords Rankings',
  scored: false,
  async run(ctx) {
    const { $, rules, finalUrl, env } = ctx;
    const cfg = rules.keywordsRankings;
    const items: AuditItem[] = [];

    const text = extractVisibleText($, true);
    const title = getTitle($) ?? '';
    const description = getMetaByName($, 'description') ?? '';
    const headingText = $('h1, h2, h3').text();
    const pathText = (() => {
      try {
        return decodeURIComponent(new URL(finalUrl).pathname).replace(/[/-]/g, ' ');
      } catch {
        return '';
      }
    })();

    const rawKeywords = extractKeywords(text, {
      minWordLength: cfg.onPageDensity.minWordLength,
      stopWords: cfg.onPageDensity.stopWords,
      maxNgram: 3,
      topN: Math.max(cfg.onPageDensity.topN * 2, 30),
    });

    const topKeywords: KeywordEntry[] = rawKeywords.slice(0, cfg.onPageDensity.topN).map((k) => ({
      keyword: k.keyword,
      count: k.count,
      density: k.density,
      tfidf: k.tfidf,
      inTitle: title.toLowerCase().includes(k.keyword),
      inDescription: description.toLowerCase().includes(k.keyword),
      inHeadings: headingText.toLowerCase().includes(k.keyword),
      inUrl: pathText.toLowerCase().includes(k.keyword),
    }));

    const tokens = tokenize(text);
    const onPage = {
      topKeywords,
      totalWords: countWords(text),
      uniqueWords: new Set(tokens).size,
      language: getHtmlLang($),
    };

    const serp = ctx.deps.serp
      ? await ctx.deps.serp(title || ctx.domain, ctx.domain, env)
      : await fetchSerpResults(title || ctx.domain, ctx.domain, rules, env);
    const gsc = ctx.deps.gsc
      ? await ctx.deps.gsc(env.GSC_SITE_URL ?? ctx.origin, env)
      : await fetchGscQueries(env.GSC_SITE_URL ?? '', rules, env, ctx.domain);

    let source: KeywordsRankingsData['source'];
    let message: string;
    if (serp.configured || gsc.configured) {
      source = 'live_api';
      message = [
        serp.configured ? `SERP API: ${serp.results.length} result(s)` : 'SERP API not configured',
        gsc.configured ? `GSC: ${gsc.queries.length} query row(s)` : 'GSC not configured',
      ].join(' · ');
    } else {
      source = 'baseline_fallback';
      message = 'No SERP API or Search Console credentials configured. Showing on-page keyword density & TF-IDF baseline only — no ranking positions are guessed.';
    }

    items.push({
      id: 'keywords.onPageBaseline',
      label: 'On-page keyword density & TF-IDF',
      status: topKeywords.length > 0 ? 'pass' : 'warning',
      weight: 1,
      message: topKeywords.length > 0
        ? `Top phrase "${topKeywords[0]!.keyword}" (${topKeywords[0]!.count}×, ${topKeywords[0]!.density}% density).`
        : 'No meaningful keyword phrases could be extracted from the page content.',
      details: { topKeywords: topKeywords.slice(0, 10), totalWords: onPage.totalWords, uniqueWords: onPage.uniqueWords },
      recommendation: 'Ensure the primary keyword appears naturally in the title, H1, URL and body copy without keyword stuffing.',
    });

    items.push({
      id: 'keywords.rankings',
      label: 'Live keyword rankings',
      status: serp.configured || gsc.configured ? (serp.error || gsc.error ? 'warning' : 'pass') : 'not_configured',
      weight: 1,
      message:
        serp.configured || gsc.configured
          ? `Live data: ${serp.results.length} SERP result(s), ${gsc.queries.length} GSC query row(s).`
          : 'SERP API and Google Search Console are not configured — rankings are not estimated.',
      details: { serp, gsc },
      recommendation: 'Configure SERPAPI_KEY, or GSC_SERVICE_ACCOUNT_JSON / GSC_OAUTH_REFRESH_TOKEN, to enable live ranking data.',
    });

    const data: KeywordsRankingsData = { source, message, serp, gsc, onPage };

    // Informational module: never contributes to the overall score.
    return { data, items, dataStatus: source, score: null };
  },
};
