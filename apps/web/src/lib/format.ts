import type {
  AuditItem,
  AuditPriority,
  AuditReport as CoreAuditReport,
  AxeViolation,
  CwvRating,
  DataStatus,
  ItemStatus,
  MetricValue,
  ModuleCounts,
  ModuleId,
  ModuleResult,
  AccessibilityData,
  DomainAnalyticsData,
  KeywordsRankingsData,
  LinksData,
  LocalSeoData,
  PageSpeedData,
  SeoAnalysisData,
  SeoStrategyData,
  SiteComplianceData,
  SocialData,
  SummaryData,
  TechnologyData,
} from '@seo-audit/core';

export const API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000';

export type {
  AuditItem,
  AuditPriority,
  AxeViolation,
  CwvRating,
  DataStatus,
  ItemStatus,
  MetricValue,
  ModuleCounts,
  ModuleId,
  ModuleResult,
};

/** Module id → payload type, so section components are fully type-safe. */
export interface ModuleDataMap {
  summary: SummaryData;
  domainAnalytics: DomainAnalyticsData;
  seoAnalysis: SeoAnalysisData;
  siteCompliance: SiteComplianceData;
  links: LinksData;
  pageSpeed: PageSpeedData;
  socialResults: SocialData;
  localSeo: LocalSeoData;
  technology: TechnologyData;
  seoStrategy: SeoStrategyData;
  keywordsRankings: KeywordsRankingsData;
  accessibility: AccessibilityData;
}

export type TypedModules = { [K in ModuleId]: ModuleResult<ModuleDataMap[K]> };

export type AuditReport = Omit<CoreAuditReport, 'modules'> & { modules: TypedModules };

export const MODULE_MENU: Array<{ id: ModuleId; label: string; hint: string }> = [
  { id: 'summary', label: 'Summary', hint: 'Overall score & priorities' },
  { id: 'domainAnalytics', label: 'Domain Analytics', hint: 'DNS, SSL, WHOIS, traffic' },
  { id: 'seoAnalysis', label: 'SEO Analysis', hint: 'Title, meta, headings, content' },
  { id: 'siteCompliance', label: 'Site Compliance', hint: 'HTTPS, robots, sitemap, redirects' },
  { id: 'links', label: 'Links', hint: 'Broken links, anchors, rel attributes' },
  { id: 'pageSpeed', label: 'PageSpeed', hint: 'Core Web Vitals (LCP, INP, CLS)' },
  { id: 'socialResults', label: 'Social Results', hint: 'Open Graph & Twitter Cards' },
  { id: 'localSeo', label: 'Local SEO', hint: 'LocalBusiness schema, NAP, hreflang' },
  { id: 'technology', label: 'Technology', hint: 'CMS, framework, CDN, analytics' },
  { id: 'seoStrategy', label: 'SEO Strategy', hint: 'Rich results, breadcrumbs, linking' },
  { id: 'keywordsRankings', label: 'Keywords Rankings', hint: 'SERP / GSC & on-page baseline' },
  { id: 'accessibility', label: 'Accessibility', hint: 'axe-core WCAG violations' },
];

export const MODULE_TITLES: Record<ModuleId, string> = {
  summary: 'Summary',
  domainAnalytics: 'Domain Analytics',
  seoAnalysis: 'SEO Analysis',
  siteCompliance: 'Site Compliance',
  links: 'Links',
  pageSpeed: 'PageSpeed',
  socialResults: 'Social Results',
  localSeo: 'Local SEO',
  technology: 'Technology',
  seoStrategy: 'SEO Strategy',
  keywordsRankings: 'Keywords Rankings',
  accessibility: 'Accessibility',
};

export const DATA_STATUS_LABEL: Record<DataStatus, { label: string; tone: 'ok' | 'info' | 'warn' | 'muted' }> = {
  live: { label: 'Live measurement', tone: 'ok' },
  live_api: { label: 'Live API', tone: 'ok' },
  baseline_fallback: { label: 'Baseline fallback', tone: 'warn' },
  not_configured: { label: 'Not configured', tone: 'muted' },
  error: { label: 'Module error', tone: 'warn' },
};

/**
 * Score → colour. `text`/`bg`/`ring`/`dot` are utility classes; `hex` is the
 * score's ink hex, used for the gauge arc, the module score bars, and the gauge
 * number. All four hexes clear 4.5:1 on white, so the ring and the number can
 * share one colour.
 */
export function scoreColor(score: number | null): { text: string; bg: string; ring: string; dot: string; hex: string } {
  if (score === null) {
    return { text: 'text-ink-3', bg: 'bg-sunken', ring: 'ring-line', dot: 'bg-ink-3', hex: '#5b6b80' };
  }
  if (score >= 70) {
    return { text: 'text-success', bg: 'bg-success-tint', ring: 'ring-success/30', dot: 'bg-success-fill', hex: '#047857' };
  }
  if (score >= 40) {
    return { text: 'text-warn', bg: 'bg-warn-tint', ring: 'ring-warn/30', dot: 'bg-warn-fill', hex: '#b45309' };
  }
  return { text: 'text-danger', bg: 'bg-danger-tint', ring: 'ring-danger/30', dot: 'bg-danger-fill', hex: '#be123c' };
}

export function scoreBandLabel(score: number | null): string {
  if (score === null) return 'Not scored';
  if (score >= 70) return 'Good';
  if (score >= 40) return 'Needs improvement';
  return 'Poor';
}

export const STATUS_STYLE: Record<ItemStatus, { label: string; badge: string; dot: string; icon: string }> = {
  pass: {
    label: 'Pass',
    badge: 'bg-success-tint text-success ring-1 ring-success/30',
    dot: 'bg-success-fill',
    icon: '✓',
  },
  warning: {
    label: 'Warning',
    badge: 'bg-warn-tint text-warn ring-1 ring-warn/30',
    dot: 'bg-warn-fill',
    icon: '!',
  },
  error: {
    label: 'Error',
    badge: 'bg-danger-tint text-danger ring-1 ring-danger/30',
    dot: 'bg-danger-fill',
    icon: '×',
  },
  not_configured: {
    label: 'Not configured',
    badge: 'bg-sunken text-ink-2 ring-1 ring-line',
    dot: 'bg-ink-3',
    icon: '–',
  },
};

export function formatDate(iso: string | null | undefined): string {
  if (!iso) return '—';
  try {
    return new Intl.DateTimeFormat('en-GB', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export function formatDuration(ms: number | null | undefined): string {
  if (ms === null || ms === undefined) return '—';
  if (ms < 1000) return `${ms} ms`;
  return `${(ms / 1000).toFixed(1)} s`;
}

export function formatBytes(bytes: number | null | undefined): string {
  if (bytes === null || bytes === undefined) return '—';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(2)} MB`;
}

export function truncate(s: string | null | undefined, n: number): string {
  if (!s) return '';
  return s.length > n ? `${s.slice(0, n - 1)}…` : s;
}
