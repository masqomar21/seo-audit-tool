import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { ModuleId } from './types.js';

export interface SeoRules {
  version: string;
  updatedAt: string;
  description: string;
  crawler: {
    userAgent: string;
    userAgentToken: string;
    requestTimeoutMs: number;
    maxRedirects: number;
    maxHtmlBytes: number;
    maxLinkChecks: number;
    linkCheckConcurrency: number;
    sitemapSampleSize: number;
    sitemapMaxUrlsParsed: number;
    maxSitemapIndexChildren: number;
    minRequestDelayMs: number;
    acceptLanguage: string;
  };
  security: {
    allowInternalTargetsEnv: string;
    blockedHostnames: string[];
    blockedHostnameSuffixes: string[];
    blockedCidrs: string[];
    blockedPorts: number[];
  };
  scoring: {
    weights: Record<ModuleId, number>;
    statusPoints: Record<'pass' | 'warning' | 'error' | 'not_configured', number | null>;
    bands: { good: number; needsImprovement: number };
    topPrioritiesLimit: number;
  };
  seoAnalysis: {
    title: { required: boolean; minLength: number; maxLength: number; warningBelow: number; warningAbove: number; weight: number };
    metaDescription: { required: boolean; minLength: number; maxLength: number; weight: number };
    canonical: { required: boolean; mustBeAbsolute: boolean; mustMatchOrigin: boolean; weight: number };
    htmlLang: { required: boolean; weight: number };
    viewport: { required: boolean; weight: number };
    headings: { exactlyOneH1: boolean; minH1: number; maxH1: number; maxDepth: number; allowSkippedLevels: boolean; weight: number };
    thinContent: { minWords: number; weight: number };
    keywordConsistency: { enabled: boolean; minOccurrences: number; minWordLength: number; stopWords: string[]; weight: number };
    imageAlt: { required: boolean; weight: number };
  };
  siteCompliance: {
    https: { required: boolean; weight: number };
    redirectChain: { maxHops: number; weight: number };
    robotsTxt: { required: boolean; expectStatus: number; requiredUserAgents: string[]; aiBots: string[]; weight: number };
    sitemap: { required: boolean; expectStatus: number; requireUrlset: boolean; weight: number };
    metaRobots: { forbidNoindex: boolean; forbidNofollow: boolean; weight: number };
    notFoundHandling: { enabled: boolean; weight: number };
    mixedContent: { forbid: boolean; weight: number };
  };
  links: {
    checkBroken: boolean;
    weight: number;
    ratio: { minInternalRatio: number; weight: number };
    anchorText: { weight: number; genericPatterns: string[] };
    relAttributes: { trackNofollow: boolean; trackSponsored: boolean; trackUgc: boolean; warnOnExternalWithoutRel: boolean; weight: number };
  };
  pageSpeed: {
    apiEndpoint: string;
    strategies: Array<'mobile' | 'desktop'>;
    apiKeyEnv: string;
    timeoutMs: number;
    thresholds: Record<'lcp' | 'inp' | 'cls' | 'fcp' | 'ttfb', { good: number; needsImprovement: number; unit: string }>;
    fallback: { enabled: boolean; compressionThresholdBytes: number; largeAssetThresholdBytes: number; weight: number };
    weight: number;
  };
  socialResults: {
    openGraph: { required: string[]; optional: string[]; weight: number };
    twitterCard: { required: string[]; optional: string[]; weight: number };
    imageCheck: { enabled: boolean; maxBytes: number; minWidth: number; minHeight: number; weight: number };
  };
  localSeo: {
    schemaTypes: string[];
    requiredFields: string[];
    recommendedFields: string[];
    phoneRegex: string;
    addressKeywords: string[];
    hreflang: { enabled: boolean; requireXDefault: boolean; weight: number };
    weight: number;
  };
  technology: {
    detect: { cms: boolean; frameworks: boolean; servers: boolean; cdn: boolean; analytics: boolean; tagManagers: boolean };
    weight: number;
  };
  seoStrategy: {
    richResultTypes: string[];
    preferredRichResultTypes: string[];
    minTextToHtmlRatio: number;
    minInternalLinks: number;
    weight: number;
  };
  keywordsRankings: {
    onPageDensity: { topN: number; minWordLength: number; stopWords: string[]; tfidfTopN: number };
    serpApi: { envKey: string; endpoint: string };
    gsc: { accessTokenEnv: string; siteUrlEnv: string; endpoint: string };
    weight: number;
  };
  accessibility: {
    strategies: Array<'mobile' | 'desktop'>;
    axeTags: string[];
    impactWeights: Record<'critical' | 'serious' | 'moderate' | 'minor', number>;
    maxIssuesReported: number;
    weight: number;
  };
  images: {
    modernFormats: string[];
    legacyFormats: string[];
    largeImageBytes: number;
    weight: number;
  };
  domainAnalytics: {
    dnsRecordTypes: string[];
    sslWarnDays: number;
    sslErrorDays: number;
    whois: { envKey: string; endpointEnv: string };
    domainAuthority: { envKey: string; endpointEnv: string };
    traffic: { envKey: string; endpointEnv: string };
    weight: number;
  };
  priorities: {
    severityRank: Record<string, number>;
    moduleImpact: Record<string, number>;
  };
}

const REQUIRED_WEIGHT_KEYS: ModuleId[] = [
  'seoAnalysis',
  'siteCompliance',
  'pageSpeed',
  'links',
  'accessibility',
  'socialResults',
  'localSeo',
  'technology',
  'seoStrategy',
];

export class RulesValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'RulesValidationError';
  }
}

/** Structural validation so a bad edit fails fast with a clear message. */
export function validateRules(raw: unknown): SeoRules {
  if (!raw || typeof raw !== 'object') throw new RulesValidationError('Rules config must be an object');
  const r = raw as Partial<SeoRules>;

  if (!r.scoring?.weights) throw new RulesValidationError('Missing scoring.weights');
  if (!r.scoring.statusPoints) throw new RulesValidationError('Missing scoring.statusPoints');

  let total = 0;
  for (const key of REQUIRED_WEIGHT_KEYS) {
    const w = r.scoring.weights[key];
    if (typeof w !== 'number' || Number.isNaN(w) || w < 0) {
      throw new RulesValidationError(`scoring.weights.${key} must be a non-negative number`);
    }
    total += w;
  }
  if (Math.abs(total - 100) > 0.001) {
    throw new RulesValidationError(
      `Scored module weights must sum to 100 (got ${total}). Check scoring.weights.`,
    );
  }

  if (r.seoAnalysis && r.seoAnalysis.title.minLength > r.seoAnalysis.title.maxLength) {
    throw new RulesValidationError('seoAnalysis.title.minLength must be <= maxLength');
  }
  if (r.seoAnalysis && r.seoAnalysis.metaDescription.minLength > r.seoAnalysis.metaDescription.maxLength) {
    throw new RulesValidationError('seoAnalysis.metaDescription.minLength must be <= maxLength');
  }
  if (!r.crawler?.userAgent) throw new RulesValidationError('Missing crawler.userAgent');
  if (!r.security?.blockedCidrs) throw new RulesValidationError('Missing security.blockedCidrs');

  return raw as SeoRules;
}

let cached: SeoRules | null = null;

/** Loads rules from SEO_RULES_PATH or the repo-root seo-rules.config.json. */
export function loadRules(explicitPath?: string): SeoRules {
  if (cached && !explicitPath) return cached;
  const candidates = [
    explicitPath,
    process.env.SEO_RULES_PATH,
    resolve(process.cwd(), 'seo-rules.config.json'),
    resolve(process.cwd(), '../../seo-rules.config.json'),
    resolve(process.cwd(), '../seo-rules.config.json'),
  ].filter((p): p is string => Boolean(p));

  let lastError: unknown;
  for (const candidate of candidates) {
    try {
      const parsed = JSON.parse(readFileSync(candidate, 'utf8'));
      const rules = validateRules(parsed);
      if (!explicitPath) cached = rules;
      return rules;
    } catch (err) {
      if (err instanceof RulesValidationError) throw err;
      lastError = err;
    }
  }
  throw new RulesValidationError(
    `Unable to load seo-rules.config.json (searched: ${candidates.join(', ')}): ${String(lastError)}`,
  );
}

export function resetRulesCache(): void {
  cached = null;
}
