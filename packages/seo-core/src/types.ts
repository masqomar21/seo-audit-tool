/**
 * Shared contracts between the audit engine, API, worker and dashboard.
 * Every module emits the same item shape so the UI can render any module
 * generically and the scorer can stay completely rule-agnostic.
 */

export type ItemStatus = 'pass' | 'warning' | 'error' | 'not_configured';

export type ModuleId =
  | 'summary'
  | 'domainAnalytics'
  | 'seoAnalysis'
  | 'siteCompliance'
  | 'links'
  | 'pageSpeed'
  | 'socialResults'
  | 'localSeo'
  | 'technology'
  | 'seoStrategy'
  | 'keywordsRankings'
  | 'accessibility';

export const MODULE_ORDER: ModuleId[] = [
  'summary',
  'domainAnalytics',
  'seoAnalysis',
  'siteCompliance',
  'links',
  'pageSpeed',
  'socialResults',
  'localSeo',
  'technology',
  'seoStrategy',
  'keywordsRankings',
  'accessibility',
];

/**
 * Provenance of the data behind a module. Shown transparently in the UI so
 * fallback / missing integrations never masquerade as live measurements.
 */
export type DataStatus =
  | 'live' // measured directly against the target site
  | 'live_api' // third-party API responded
  | 'baseline_fallback' // derived locally because external API is unavailable
  | 'not_configured' // external API key / integration missing
  | 'error'; // module failed, isolated from the rest of the audit

export interface AuditItem {
  /** Stable machine id, e.g. `seo.title.length` */
  id: string;
  /** Human label rendered in tables */
  label: string;
  status: ItemStatus;
  /** Short explanation of the finding */
  message: string;
  /** Extra evidence: raw values, counts, matched strings */
  details?: Record<string, unknown>;
  /** Relative importance inside the module (defaults to 1) */
  weight?: number;
  /** Actionable fix shown in expanded priority cards */
  recommendation?: string;
  /** Optional link to the affected element */
  evidence?: string;
}

export interface ModuleCounts {
  passed: number;
  warnings: number;
  errors: number;
  notConfigured: number;
}

export interface ModuleResult<TData = unknown> {
  id: ModuleId;
  title: string;
  /** 0–100, or null when the module carries no weight (informational) */
  score: number | null;
  /** Percentage weight in the overall score (from seo-rules.config.json) */
  weight: number;
  /** True when the module contributes to the overall score */
  scored: boolean;
  dataStatus: DataStatus;
  items: AuditItem[];
  counts: ModuleCounts;
  data: TData;
  durationMs: number;
  /** Populated only when the module crashed; the audit still completes */
  error?: string;
}

export interface AuditPriority {
  id: string;
  module: ModuleId;
  moduleTitle: string;
  itemId: string;
  severity: 'error' | 'warning';
  title: string;
  message: string;
  impact: 'high' | 'medium' | 'low';
  impactScore: number;
  recommendation: string;
}

export type AuditStatus = 'queued' | 'running' | 'completed' | 'failed';

export interface AuditReport {
  id: string;
  url: string;
  finalUrl: string;
  domain: string;
  status: AuditStatus;
  /** Overall weighted score 0–100 (null until completed) */
  score: number | null;
  grade: 'A' | 'B' | 'C' | 'D' | 'F' | null;
  createdAt: string;
  completedAt: string | null;
  durationMs: number | null;
  modules: Record<ModuleId, ModuleResult>;
  topPriorities: AuditPriority[];
  /** Honest accounting of what was scored vs. informational */
  scoring: {
    formula: string;
    weights: Record<string, number>;
    moduleScores: Record<string, number | null>;
    excludedModules: string[];
    dataSources: Record<string, DataStatus>;
  };
  meta: {
    userAgent: string;
    rulesVersion: string;
    targetOrigin: string;
    allowInternalTargets: boolean;
    engineVersion: string;
  };
  error?: string;
}

export interface AuditProgressEvent {
  auditId: string;
  status: AuditStatus;
  progress: number; // 0–100
  currentModule: ModuleId | null;
  completedModules: ModuleId[];
  message: string;
  timestamp: string;
}

/* ────────────────────────── Module payload shapes ────────────────────────── */

export interface SummaryData {
  overallScore: number | null;
  grade: string | null;
  totals: { passed: number; warnings: number; errors: number; notConfigured: number };
  moduleScores: Array<{
    id: ModuleId;
    title: string;
    score: number | null;
    weight: number;
    scored: boolean;
    dataStatus: DataStatus;
    counts: ModuleCounts;
  }>;
}

export interface DnsRecord {
  type: string;
  value: string;
  ttl?: number;
}

export interface SslInfo {
  valid: boolean;
  issuer: string | null;
  subject: string | null;
  validFrom: string | null;
  validTo: string | null;
  daysRemaining: number | null;
  protocol: string | null;
  error?: string;
}

export interface DomainAnalyticsData {
  domain: string;
  registrableDomain: string | null;
  subdomain: string | null;
  isSubdomain: boolean;
  dns: { records: DnsRecord[]; resolved: boolean; error?: string };
  ssl: SslInfo;
  external: {
    whois: { status: DataStatus; data: Record<string, unknown> | null; message: string };
    domainAuthority: { status: DataStatus; data: Record<string, unknown> | null; message: string };
    traffic: { status: DataStatus; data: Record<string, unknown> | null; message: string };
  };
}

export interface SerpPreviewData {
  title: string | null;
  titleLength: number;
  description: string | null;
  descriptionLength: number;
  url: string;
  displayUrl: string;
  titleTruncated: boolean;
  descriptionTruncated: boolean;
}

export interface HeadingNode {
  level: number;
  text: string;
}

export interface KeywordDensityEntry {
  keyword: string;
  count: number;
  density: number; // percentage of total words
  inTitle: boolean;
  inDescription: boolean;
  inHeadings: boolean;
}

export interface SeoAnalysisData {
  title: string | null;
  titleLength: number;
  metaDescription: string | null;
  metaDescriptionLength: number;
  canonical: string | null;
  canonicalValid: boolean;
  htmlLang: string | null;
  viewport: string | null;
  headings: {
    h1: string[];
    counts: Record<string, number>;
    outline: HeadingNode[];
    hierarchyIssues: string[];
  };
  wordCount: number;
  textToHtmlRatio: number;
  keywordConsistency: KeywordDensityEntry[];
  images: {
    total: number;
    withAlt: number;
    missingAlt: number;
    emptyAlt: number;
    missingAltSamples: string[];
    modernFormatCount: number;
    legacyFormatCount: number;
    largeImages: Array<{ src: string; bytes?: number }>;
    nonDescriptiveAlt: string[];
  };
  serpPreview: SerpPreviewData;
  metaRobots: string | null;
  metaGenerator: string | null;
  favicon: string | null;
}

export interface RobotsGroup {
  userAgents: string[];
  allow: string[];
  disallow: string[];
  crawlDelay: string | null;
}

export interface RobotsTxtData {
  url: string;
  status: number | null;
  exists: boolean;
  groups: RobotsGroup[];
  sitemaps: string[];
  rawLength: number;
  aiBotRules: Array<{ bot: string; present: boolean; disallowAll: boolean; allowAll: boolean }>;
  googlebotPresent: boolean;
  wildcardPresent: boolean;
  error?: string;
}

export interface SitemapUrlSample {
  loc: string;
  lastmod?: string | null;
  status?: number | null;
}

export interface SitemapData {
  url: string;
  status: number | null;
  exists: boolean;
  isIndex: boolean;
  urlCount: number;
  childSitemaps: string[];
  sample: SitemapUrlSample[];
  invalidXml: boolean;
  error?: string;
}

export interface RedirectHop {
  url: string;
  status: number;
  location: string | null;
  durationMs: number;
}

export interface RedirectChainData {
  hops: RedirectHop[];
  totalHops: number;
  finalUrl: string;
  finalStatus: number | null;
  chain: string[];
}

export interface ComplianceMetaData {
  name: string;
  content: string;
  noindex: boolean;
  nofollow: boolean;
  noarchive: boolean;
  nosnippet: boolean;
}

export interface MixedContentItem {
  type: 'script' | 'stylesheet' | 'image' | 'iframe' | 'media' | 'form' | 'link' | 'other';
  url: string;
  tag: string;
}

export interface SiteComplianceData {
  https: boolean;
  redirectChain: RedirectChainData;
  robotsTxt: RobotsTxtData;
  sitemap: SitemapData;
  metaRobots: ComplianceMetaData[];
  notFoundHandling: {
    testedUrl: string;
    status: number | null;
    isSoft404: boolean;
    returns404: boolean;
  };
  mixedContent: MixedContentItem[];
  xRobotsTag: string | null;
  securityHeaders: Record<string, string | null>;
}

export interface LinkEntry {
  href: string;
  resolvedUrl: string | null;
  text: string;
  classification: 'internal' | 'external' | 'fragment' | 'mailto' | 'tel' | 'other';
  rel: string[];
  nofollow: boolean;
  sponsored: boolean;
  ugc: boolean;
  target: string | null;
  status: number | null;
  broken: boolean;
  error?: string;
  isGenericAnchor: boolean;
}

export interface LinkCheckSummary {
  checked: number;
  broken: number;
  timeouts: number;
  truncated: boolean;
}

export interface LinksData {
  total: number;
  internal: number;
  external: number;
  nofollow: number;
  sponsored: number;
  ugc: number;
  internalRatio: number;
  externalRatio: number;
  genericAnchors: Array<{ text: string; href: string }>;
  brokenLinks: LinkEntry[];
  externalWithoutRel: Array<{ href: string; text: string }>;
  check: LinkCheckSummary;
  links: LinkEntry[];
  externalDomains: Array<{ domain: string; count: number }>;
}

export type CwvRating = 'good' | 'needs-improvement' | 'poor' | 'unknown';

export interface MetricValue {
  value: number | null;
  unit: 'ms' | 'score' | 'unitless';
  rating: CwvRating;
  display: string | null;
  source: 'crux' | 'lab' | 'fallback' | 'none';
}

export interface StrategyMetrics {
  strategy: 'mobile' | 'desktop';
  performanceScore: number | null;
  metrics: {
    lcp: MetricValue;
    inp: MetricValue;
    cls: MetricValue;
    fcp: MetricValue;
    ttfb: MetricValue;
  };
  source: DataStatus;
  originSummary?: Record<string, unknown> | null;
  error?: string;
}

export interface PageSpeedFallbackData {
  contentEncoding: string | null;
  cacheControl: string | null;
  compressionEnabled: boolean;
  htmlBytes: number;
  totalAssetBytes: number | null;
  largeAssets: Array<{ url: string; bytes: number; type: string }>;
  assetCount: number;
  httpVersion: string | null;
  serverResponseMs: number | null;
  tls: boolean;
  cacheHeadersOnAssets: number;
  assetRequestsChecked: number;
}

export interface PageSpeedData {
  apiConfigured: boolean;
  apiKeyPresent: boolean;
  strategies: Record<'mobile' | 'desktop', StrategyMetrics>;
  fallback: PageSpeedFallbackData;
  activeSource: DataStatus;
  thresholds: Record<string, { good: number; needsImprovement: number; unit: string }>;
  message: string;
}

export interface SocialData {
  openGraph: Record<string, string>;
  twitter: Record<string, string>;
  ogImageCheck: {
    url: string | null;
    status: number | null;
    contentType: string | null;
    bytes: number | null;
    accessible: boolean;
    error?: string;
  };
  cardPreview: {
    title: string | null;
    description: string | null;
    image: string | null;
    url: string | null;
    siteName: string | null;
    type: string | null;
    twitterCard: string | null;
    twitterSite: string | null;
  };
}

export interface JsonLdEntity {
  types: string[];
  raw: Record<string, unknown>;
  valid: boolean;
  error?: string;
  index: number;
}

export interface NapInfo {
  name: string | null;
  telephone: string | null;
  address: string | null;
  geo: { latitude: number | null; longitude: number | null } | null;
  openingHours: string[] | null;
  url: string | null;
}

export interface LocalSeoData {
  jsonLd: JsonLdEntity[];
  businessEntities: Array<{ type: string; nap: NapInfo; completeness: number; missingFields: string[] }>;
  napFoundInPage: {
    phone: string[];
    addressHints: string[];
    hasPhone: boolean;
    hasAddress: boolean;
  };
  hreflang: {
    tags: Array<{ hreflang: string; href: string }>;
    hasXDefault: boolean;
    count: number;
  };
  contactLinks: { mailto: string[]; tel: string[] };
}

export interface TechDetection {
  name: string;
  category: 'cms' | 'framework' | 'server' | 'cdn' | 'analytics' | 'tagManager' | 'language' | 'library' | 'ecommerce' | 'hosting' | 'other';
  confidence: 'high' | 'medium' | 'low';
  evidence: string;
}

export interface TechnologyData {
  detections: TechDetection[];
  grouped: Record<string, string[]>;
  headers: Record<string, string | null>;
  cookies: string[];
  generator: string | null;
  poweredBy: string | null;
}

export interface SchemaSummary {
  total: number;
  valid: number;
  invalid: number;
  types: string[];
  richResultTypes: string[];
  missingPreferred: string[];
  entities: JsonLdEntity[];
}

export interface SeoStrategyData {
  schema: SchemaSummary;
  internalLinking: {
    internalLinks: number;
    externalLinks: number;
    breadcrumbLinks: number;
    hasBreadcrumbNav: boolean;
    hasBreadcrumbSchema: boolean;
    linkDensity: number;
  };
  textToHtmlRatio: number;
  contentDepth: {
    wordCount: number;
    headingCount: number;
    paragraphCount: number;
    mediaCount: number;
  };
}

export interface KeywordEntry {
  keyword: string;
  count: number;
  density: number;
  tfidf: number;
  inTitle: boolean;
  inDescription: boolean;
  inHeadings: boolean;
  inUrl: boolean;
}

export interface KeywordsRankingsData {
  source: DataStatus;
  message: string;
  serp: {
    configured: boolean;
    results: Array<{ position: number; title: string; url: string; domain: string }>;
    error?: string;
  };
  gsc: {
    configured: boolean;
    queries: Array<{ query: string; clicks: number; impressions: number; ctr: number; position: number }>;
    error?: string;
  };
  onPage: {
    topKeywords: KeywordEntry[];
    totalWords: number;
    uniqueWords: number;
    language: string | null;
  };
}

export interface AxeViolation {
  id: string;
  impact: 'critical' | 'serious' | 'moderate' | 'minor' | null;
  help: string;
  description: string;
  helpUrl: string;
  tags: string[];
  nodes: Array<{ html: string; target: string[]; failureSummary?: string }>;
}

export interface AxeStrategyResult {
  strategy: 'mobile' | 'desktop';
  engine: 'axe-core' | 'none';
  violations: AxeViolation[];
  counts: { critical: number; serious: number; moderate: number; minor: number };
  passes: number;
  incomplete: number;
  error?: string;
}

export interface AccessibilityData {
  strategies: Record<'mobile' | 'desktop', AxeStrategyResult>;
  grouped: Record<'critical' | 'serious' | 'moderate' | 'minor', AxeViolation[]>;
  totalViolations: number;
  distinctRules: number;
  summary: {
    contrast: number;
    formLabels: number;
    aria: number;
    tapTargets: number;
    landmarks: number;
    other: number;
  };
}

/* ────────────────────────── Engine context ────────────────────────── */

export interface FetchResult {
  url: string;
  finalUrl: string;
  status: number;
  ok: boolean;
  headers: Record<string, string>;
  body: string | null;
  bytes: number;
  durationMs: number;
  redirects: RedirectHop[];
  error?: string;
  contentType: string | null;
}

export interface RenderedPage {
  finalUrl: string;
  html: string;
  title: string | null;
  status: number | null;
  durationMs: number;
  error?: string;
}

export interface PageSpeedProvider {
  (url: string, rules: import('./rules.js').SeoRules, env: Record<string, string | undefined>): Promise<PageSpeedData>;
}

export interface AxeProvider {
  (url: string, rules: import('./rules.js').SeoRules, env: Record<string, string | undefined>): Promise<Record<'mobile' | 'desktop', AxeStrategyResult>>;
}

export interface DnsProvider {
  (hostname: string, recordTypes: string[]): Promise<{ records: DnsRecord[]; resolved: boolean; error?: string }>;
}

export interface SslProvider {
  (hostname: string, port?: number): Promise<SslInfo>;
}

export interface ExternalAdapterResult {
  status: DataStatus;
  data: Record<string, unknown> | null;
  message: string;
}

export interface ExternalAdapter {
  (domain: string, env: Record<string, string | undefined>): Promise<ExternalAdapterResult>;
}

export interface SerpProvider {
  (query: string, domain: string, env: Record<string, string | undefined>): Promise<KeywordsRankingsData['serp']>;
}

export interface GscProvider {
  (siteUrl: string, env: Record<string, string | undefined>): Promise<KeywordsRankingsData['gsc']>;
}

export interface AuditDependencies {
  pageSpeed?: PageSpeedProvider;
  axe?: AxeProvider;
  dns?: DnsProvider;
  ssl?: SslProvider;
  whois?: ExternalAdapter;
  domainAuthority?: ExternalAdapter;
  traffic?: ExternalAdapter;
  serp?: SerpProvider;
  gsc?: GscProvider;
}

export interface EngineContext {
  auditId: string;
  inputUrl: string;
  url: URL;
  finalUrl: string;
  origin: string;
  domain: string;
  html: string;
  fetch: FetchResult;
  rendered: RenderedPage | null;
  $: import('cheerio').CheerioAPI;
  rules: import('./rules.js').SeoRules;
  env: Record<string, string | undefined>;
  deps: AuditDependencies;
  logger: (message: string) => void;
  progress: (moduleId: ModuleId, fraction: number, message: string) => void;
}

export interface ModuleRunResult<TData = unknown> {
  data: TData;
  items: AuditItem[];
  dataStatus: DataStatus;
  /**
   * Optional explicit score. Use `null` to mark the module as informational
   * for this run (excluded from the weighted overall score). Omit to let the
   * engine derive the score from item statuses.
   */
  score?: number | null;
}

export interface ModuleDefinition<TData = unknown> {
  id: ModuleId;
  title: string;
  /** Informational modules return null score */
  scored: boolean;
  run(ctx: EngineContext): Promise<ModuleRunResult<TData>>;
}
