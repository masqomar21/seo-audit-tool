import type { AuditItem, EngineContext, ModuleDefinition, TechDetection, TechnologyData } from '../types.js';
import { getAllMeta, getMetaGenerator } from '../parsers/html.js';

interface Signature {
  name: string;
  category: TechDetection['category'];
  confidence: TechDetection['confidence'];
  /** Regexes tested against the evidence corpus. */
  patterns: RegExp[];
  /** Where to look: header name (lowercase) or 'html' or 'cookies' or 'all'. */
  source?: 'headers' | 'html' | 'cookies' | 'urls' | 'all';
}

const SIGNATURES: Signature[] = [
  // ── CMS ──
  { name: 'WordPress', category: 'cms', confidence: 'high', patterns: [/wp-content|wp-includes|wp-json/i], source: 'html' },
  { name: 'WordPress', category: 'cms', confidence: 'medium', patterns: [/wordpress/i], source: 'headers' },
  { name: 'Drupal', category: 'cms', confidence: 'high', patterns: [/drupal/i], source: 'all' },
  { name: 'Joomla', category: 'cms', confidence: 'high', patterns: [/joomla/i], source: 'all' },
  { name: 'Shopify', category: 'ecommerce', confidence: 'high', patterns: [/cdn\.shopify\.com|shopify/i], source: 'all' },
  { name: 'WooCommerce', category: 'ecommerce', confidence: 'high', patterns: [/woocommerce/i], source: 'html' },
  { name: 'Magento', category: 'ecommerce', confidence: 'high', patterns: [/magento|mage\/cookies/i], source: 'all' },
  { name: 'Ghost', category: 'cms', confidence: 'medium', patterns: [/ghost/i], source: 'headers' },
  { name: 'Webflow', category: 'cms', confidence: 'high', patterns: [/webflow/i], source: 'all' },
  { name: 'Wix', category: 'cms', confidence: 'medium', patterns: [/wix\.com|wixstatic/i], source: 'all' },
  { name: 'Squarespace', category: 'cms', confidence: 'high', patterns: [/squarespace/i], source: 'all' },
  { name: 'Contentful', category: 'cms', confidence: 'medium', patterns: [/contentful/i], source: 'all' },

  // ── Frameworks / SSR ──
  { name: 'Next.js', category: 'framework', confidence: 'high', patterns: [/__next_data__|\/_next\/|x-nextjs/i], source: 'all' },
  { name: 'Next.js', category: 'framework', confidence: 'medium', patterns: [/next\.js/i], source: 'headers' },
  { name: 'Nuxt.js', category: 'framework', confidence: 'high', patterns: [/__nuxt|\/_nuxt\//i], source: 'all' },
  { name: 'Gatsby', category: 'framework', confidence: 'high', patterns: [/___gatsby|gatsby-/i], source: 'all' },
  { name: 'React', category: 'framework', confidence: 'medium', patterns: [/react(?:\.production|\.development)?(?:\.min)?\.js|data-reactroot|__react/i], source: 'html' },
  { name: 'Vue.js', category: 'framework', confidence: 'medium', patterns: [/vue(?:\.runtime)?(?:\.min)?\.js|__vue__|data-v-/i], source: 'html' },
  { name: 'Angular', category: 'framework', confidence: 'medium', patterns: [/ng-version|angular(?:\.min)?\.js/i], source: 'html' },
  { name: 'Svelte', category: 'framework', confidence: 'medium', patterns: [/svelte/i], source: 'all' },
  { name: 'Astro', category: 'framework', confidence: 'medium', patterns: [/astro-|astro\.is/i], source: 'all' },
  { name: 'Remix', category: 'framework', confidence: 'medium', patterns: [/__remixContext|remix/i], source: 'html' },
  { name: 'jQuery', category: 'library', confidence: 'high', patterns: [/jquery(?:-[\d.]+)?(?:\.min)?\.js/i], source: 'html' },
  { name: 'Bootstrap', category: 'library', confidence: 'medium', patterns: [/bootstrap(?:\.min)?\.(?:css|js)/i], source: 'html' },
  { name: 'Tailwind CSS', category: 'library', confidence: 'low', patterns: [/tailwind/i], source: 'all' },

  // ── Servers ──
  { name: 'Nginx', category: 'server', confidence: 'high', patterns: [/nginx/i], source: 'headers' },
  { name: 'Apache', category: 'server', confidence: 'high', patterns: [/apache/i], source: 'headers' },
  { name: 'LiteSpeed', category: 'server', confidence: 'high', patterns: [/litespeed/i], source: 'headers' },
  { name: 'Microsoft IIS', category: 'server', confidence: 'high', patterns: [/microsoft-iis/i], source: 'headers' },
  { name: 'Caddy', category: 'server', confidence: 'medium', patterns: [/caddy/i], source: 'headers' },
  { name: 'Vercel', category: 'hosting', confidence: 'high', patterns: [/vercel/i], source: 'headers' },
  { name: 'Netlify', category: 'hosting', confidence: 'high', patterns: [/netlify/i], source: 'headers' },
  { name: 'GitHub Pages', category: 'hosting', confidence: 'medium', patterns: [/github\.io|github\.com/i], source: 'headers' },
  { name: 'Cloudflare', category: 'cdn', confidence: 'high', patterns: [/cloudflare/i], source: 'headers' },
  { name: 'Amazon CloudFront', category: 'cdn', confidence: 'high', patterns: [/cloudfront/i], source: 'headers' },
  { name: 'Fastly', category: 'cdn', confidence: 'high', patterns: [/fastly/i], source: 'headers' },
  { name: 'Akamai', category: 'cdn', confidence: 'high', patterns: [/akamai/i], source: 'headers' },
  { name: 'KeyCDN', category: 'cdn', confidence: 'medium', patterns: [/keycdn/i], source: 'headers' },

  // ── Analytics / Tag managers ──
  { name: 'Google Analytics 4', category: 'analytics', confidence: 'high', patterns: [/gtag\(|googletagmanager\.com\/gtag\/js\?id=G-|G-[A-Z0-9]{8,}/i], source: 'html' },
  { name: 'Google Analytics (Universal)', category: 'analytics', confidence: 'high', patterns: [/google-analytics\.com\/analytics\.js|UA-\d+-\d+/i], source: 'html' },
  { name: 'Google Tag Manager', category: 'tagManager', confidence: 'high', patterns: [/googletagmanager\.com\/gtm\.js|GTM-[A-Z0-9]+/i], source: 'all' },
  { name: 'Facebook Pixel', category: 'analytics', confidence: 'high', patterns: [/connect\.facebook\.net\/.*fbevents|fbq\(/i], source: 'html' },
  { name: 'Hotjar', category: 'analytics', confidence: 'high', patterns: [/static\.hotjar\.com|hj\(/i], source: 'html' },
  { name: 'Microsoft Clarity', category: 'analytics', confidence: 'high', patterns: [/clarity\.ms/i], source: 'html' },
  { name: 'Matomo', category: 'analytics', confidence: 'medium', patterns: [/matomo|piwik/i], source: 'all' },
  { name: 'Plausible', category: 'analytics', confidence: 'high', patterns: [/plausible\.io/i], source: 'html' },
  { name: 'Segment', category: 'analytics', confidence: 'medium', patterns: [/segment\.(?:com|io)/i], source: 'html' },
  { name: 'Mixpanel', category: 'analytics', confidence: 'medium', patterns: [/mixpanel/i], source: 'html' },
  { name: 'New Relic', category: 'analytics', confidence: 'medium', patterns: [/newrelic/i], source: 'headers' },
  { name: 'Sentry', category: 'analytics', confidence: 'medium', patterns: [/sentry/i], source: 'html' },
  { name: 'Intercom', category: 'other', confidence: 'medium', patterns: [/intercom/i], source: 'html' },
  { name: 'Stripe', category: 'other', confidence: 'medium', patterns: [/stripe\.com|js\.stripe\.com/i], source: 'html' },
  { name: 'Cloudflare Turnstile', category: 'other', confidence: 'medium', patterns: [/challenges\.cloudflare\.com\/turnstile/i], source: 'html' },
];

function collectCorpus(ctx: EngineContext): Record<NonNullable<Signature['source']>, string> {
  const headersText = Object.entries(ctx.fetch.headers)
    .map(([k, v]) => `${k}: ${v}`)
    .join('\n');
  const cookieNames = (ctx.fetch.headers['set-cookie'] ?? '')
    .split(/,(?=\s*[^;=]+=)/)
    .map((c) => c.split('=')[0]?.trim() ?? '')
    .filter(Boolean)
    .join('; ');
  const metaGenerator = getMetaGenerator(ctx.$) ?? '';
  const metaTags = getAllMeta(ctx.$)
    .map((m) => `${m.name ?? ''}${m.property ?? ''}=${m.content ?? ''}`)
    .join('\n');
  // Cap the HTML corpus to keep regex work fast on huge pages.
  const html = ctx.html.slice(0, 400_000);
  const urls = ctx.$('script[src], link[href], img[src]')
    .map((_, el) => ctx.$(el).attr('src') ?? ctx.$(el).attr('href') ?? '')
    .get()
    .join('\n')
    .slice(0, 200_000);

  return {
    headers: `${headersText}\n${cookieNames}`,
    html: `${metaGenerator}\n${metaTags}\n${html}`,
    cookies: cookieNames,
    urls,
    all: `${headersText}\n${cookieNames}\n${metaGenerator}\n${metaTags}\n${html}\n${urls}`,
  };
}

export const technologyModule: ModuleDefinition<TechnologyData> = {
  id: 'technology',
  title: 'Technology',
  scored: true,
  async run(ctx) {
    const { $, rules, fetch: pageFetch } = ctx;
    const items: AuditItem[] = [];
    const corpus = collectCorpus(ctx);
    const detections: TechDetection[] = [];
    const seen = new Set<string>();

    for (const sig of SIGNATURES) {
      const source = sig.source ?? 'all';
      const text = corpus[source];
      for (const pattern of sig.patterns) {
        const match = text.match(pattern);
        if (match) {
          const key = `${sig.name}|${sig.category}`;
          if (seen.has(key)) break;
          seen.add(key);
          detections.push({
            name: sig.name,
            category: sig.category,
            confidence: sig.confidence,
            evidence: `Matched "${truncateEvidence(match[0])}" in ${source}`,
          });
          break;
        }
      }
    }

    const grouped: Record<string, string[]> = {};
    for (const d of detections) {
      (grouped[d.category] ??= []).push(d.name);
    }

    const cookieNames = (pageFetch.headers['set-cookie'] ?? '')
      .split(/,(?=\s*[^;=]+=)/)
      .map((c) => c.split('=')[0]?.trim() ?? '')
      .filter(Boolean);

    const data: TechnologyData = {
      detections,
      grouped,
      headers: {
        server: pageFetch.headers['server'] ?? null,
        'x-powered-by': pageFetch.headers['x-powered-by'] ?? null,
        'x-generator': pageFetch.headers['x-generator'] ?? null,
        via: pageFetch.headers['via'] ?? null,
        'cf-ray': pageFetch.headers['cf-ray'] ?? null,
        'x-vercel-id': pageFetch.headers['x-vercel-id'] ?? null,
        'x-nextjs-cache': pageFetch.headers['x-nextjs-cache'] ?? null,
        'content-type': pageFetch.headers['content-type'] ?? null,
        'content-encoding': pageFetch.headers['content-encoding'] ?? null,
        'strict-transport-security': pageFetch.headers['strict-transport-security'] ?? null,
      },
      cookies: cookieNames,
      generator: getMetaGenerator($),
      poweredBy: pageFetch.headers['x-powered-by'] ?? null,
    };

    const summary = detections.length > 0
      ? detections.map((d) => d.name).join(', ')
      : 'No technology signatures detected.';
    items.push({
      id: 'tech.detections',
      label: 'Detected technology stack',
      status: detections.length > 0 ? 'pass' : 'warning',
      weight: rules.technology.weight,
      message: summary,
      details: { grouped, count: detections.length },
      recommendation: 'Document your stack and keep CMS/framework versions patched — outdated versions are a common SEO and security risk.',
    });

    const hasAnalytics = detections.some((d) => d.category === 'analytics' || d.category === 'tagManager');
    items.push({
      id: 'tech.analytics',
      label: 'Analytics / tag manager',
      status: hasAnalytics ? 'pass' : 'warning',
      weight: 1,
      message: hasAnalytics
        ? `Analytics detected: ${detections.filter((d) => d.category === 'analytics' || d.category === 'tagManager').map((d) => d.name).join(', ')}.`
        : 'No analytics or tag manager detected in the HTML or headers.',
      details: { hasAnalytics },
      recommendation: 'Install Google Tag Manager or GA4 to measure traffic and behaviour (and verify consent handling).',
    });

    return { data, items, dataStatus: 'live' };
  },
};

function truncateEvidence(s: string): string {
  const cleaned = s.replace(/\s+/g, ' ').trim();
  return cleaned.length > 80 ? `${cleaned.slice(0, 79)}…` : cleaned;
}
