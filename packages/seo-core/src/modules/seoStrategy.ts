import type { AuditItem, EngineContext, ModuleDefinition, SchemaSummary, SeoStrategyData } from '../types.js';
import {
  countInternalExternal,
  countWordsInPage,
  extractJsonLd,
  extractVisibleText,
  getCanonical,
  textToHtmlRatio,
} from '../parsers/html.js';

export const seoStrategyModule: ModuleDefinition<SeoStrategyData> = {
  id: 'seoStrategy',
  title: 'SEO Strategy',
  scored: true,
  async run(ctx) {
    const { $, rules, finalUrl } = ctx;
    const cfg = rules.seoStrategy;
    const items: AuditItem[] = [];

    /* ── Schema.org rich results ── */
    const entities = extractJsonLd($);
    const validEntities = entities.filter((e) => e.valid);
    const allTypes = [...new Set(validEntities.flatMap((e) => e.types))];
    const richResultTypes = allTypes.filter((t) => cfg.richResultTypes.includes(t));
    const preferredPresent = cfg.preferredRichResultTypes.filter((t) => allTypes.includes(t));
    const missingPreferred = cfg.preferredRichResultTypes.filter((t) => !allTypes.includes(t));

    const schema: SchemaSummary = {
      total: entities.length,
      valid: validEntities.length,
      invalid: entities.length - validEntities.length,
      types: allTypes,
      richResultTypes,
      missingPreferred,
      entities,
    };

    let schemaStatus: AuditItem['status'] = 'pass';
    let schemaMessage = `Valid structured data found: ${richResultTypes.join(', ')}.`;
    if (entities.length === 0) {
      schemaStatus = 'error';
      schemaMessage = 'No JSON-LD structured data found — rich results are not available for this page.';
    } else if (validEntities.length === 0) {
      schemaStatus = 'error';
      schemaMessage = 'JSON-LD blocks found but none parsed as valid JSON.';
    } else if (richResultTypes.length === 0) {
      schemaStatus = 'warning';
      schemaMessage = `Structured data present (${allTypes.join(', ')}) but none map to a rich-result type.`;
    } else if (missingPreferred.length === cfg.preferredRichResultTypes.length) {
      schemaStatus = 'warning';
      schemaMessage = `No preferred rich-result schema found. Missing: ${missingPreferred.join(', ')}.`;
    }

    items.push({
      id: 'strategy.schema',
      label: 'Schema.org rich results',
      status: schemaStatus,
      weight: cfg.weight,
      message: schemaMessage,
      details: {
        total: schema.total,
        valid: schema.valid,
        invalid: schema.invalid,
        types: allTypes,
        richResultTypes,
        missingPreferred,
      },
      recommendation: 'Implement JSON-LD for Article/BreadcrumbList/FAQPage/Product/WebSite as relevant to the page, and validate with the Rich Results Test.',
    });

    const invalidCount = entities.length - validEntities.length;
    if (invalidCount > 0) {
      items.push({
        id: 'strategy.schema.validity',
        label: 'Structured data validity',
        status: 'error',
        weight: 1,
        message: `${invalidCount} JSON-LD block(s) failed to parse.`,
        details: { invalid: entities.filter((e) => !e.valid).map((e) => ({ index: e.index, error: e.error })) },
        recommendation: 'Fix malformed JSON-LD (trailing commas, unescaped quotes) and re-test in Google’s Rich Results Test.',
      });
    }

    /* ── Internal linking / breadcrumbs ── */
    const { internal, external } = countInternalExternal($, finalUrl);
    const breadcrumbLinks = $('nav[aria-label*="breadcrumb" i] a, .breadcrumb a, [class*="breadcrumb"] a, ol.breadcrumb a').length;
    const hasBreadcrumbNav = breadcrumbLinks > 0 || $('nav[aria-label*="breadcrumb" i], [class*="breadcrumb"]').length > 0;
    const hasBreadcrumbSchema = allTypes.includes('BreadcrumbList');
    const wordCount = countWordsInPage($);
    const linkDensity = wordCount > 0 ? Number(((internal + external) / wordCount).toFixed(4)) : 0;

    let linkingStatus: AuditItem['status'] = 'pass';
    let linkingMessage = `${internal} internal and ${external} external links (density ${(linkDensity * 100).toFixed(1)} links per 100 words).`;
    if (internal < cfg.minInternalLinks) {
      linkingStatus = 'warning';
      linkingMessage = `Only ${internal} internal link(s) found (recommended ≥ ${cfg.minInternalLinks}).`;
    }
    if (linkDensity > 0.15) {
      linkingStatus = 'warning';
      linkingMessage = `High link density (${(linkDensity * 100).toFixed(1)} per 100 words) — may dilute topical focus.`;
    }

    items.push({
      id: 'strategy.internalLinking',
      label: 'Internal linking structure',
      status: linkingStatus,
      weight: 1,
      message: linkingMessage,
      details: { internal, external, linkDensity, breadcrumbLinks, hasBreadcrumbNav, hasBreadcrumbSchema },
      recommendation: 'Link to related content with descriptive anchors and keep link density natural.',
    });

    items.push({
      id: 'strategy.breadcrumb',
      label: 'Breadcrumb navigation',
      status: hasBreadcrumbNav || hasBreadcrumbSchema ? 'pass' : 'warning',
      weight: 1,
      message:
        hasBreadcrumbNav && hasBreadcrumbSchema
          ? 'Breadcrumb navigation and BreadcrumbList schema both present.'
          : hasBreadcrumbNav
            ? 'Breadcrumb navigation present but no BreadcrumbList schema.'
            : hasBreadcrumbSchema
              ? 'BreadcrumbList schema present but no visible breadcrumb navigation.'
              : 'No breadcrumb navigation or BreadcrumbList schema detected.',
      details: { hasBreadcrumbNav, hasBreadcrumbSchema, breadcrumbLinks },
      recommendation: 'Add a visible breadcrumb trail plus BreadcrumbList JSON-LD to earn breadcrumb rich results.',
    });

    /* ── Text-to-HTML ratio ── */
    const visibleText = extractVisibleText($, true);
    const ratio = Number(textToHtmlRatio(visibleText, ctx.html.length).toFixed(4));
    const ratioOk = ratio >= cfg.minTextToHtmlRatio;
    items.push({
      id: 'strategy.textToHtmlRatio',
      label: 'Text-to-HTML ratio',
      status: ratioOk ? 'pass' : 'warning',
      weight: 1,
      message: ratioOk
        ? `Text-to-HTML ratio is ${(ratio * 100).toFixed(1)}% (minimum ${(cfg.minTextToHtmlRatio * 100).toFixed(0)}%).`
        : `Text-to-HTML ratio is low: ${(ratio * 100).toFixed(1)}% (minimum ${(cfg.minTextToHtmlRatio * 100).toFixed(0)}%).`,
      details: { ratio, minRatio: cfg.minTextToHtmlRatio, visibleTextLength: visibleText.length, htmlLength: ctx.html.length },
      recommendation: 'Reduce inline CSS/JS and boilerplate markup, and move assets to external files to improve the text-to-HTML ratio.',
    });

    const data: SeoStrategyData = {
      schema,
      internalLinking: { internalLinks: internal, externalLinks: external, breadcrumbLinks, hasBreadcrumbNav, hasBreadcrumbSchema, linkDensity },
      textToHtmlRatio: ratio,
      contentDepth: {
        wordCount,
        headingCount: $('h1, h2, h3, h4, h5, h6').length,
        paragraphCount: $('p').length,
        mediaCount: $('img, video, iframe').length,
      },
    };
    void getCanonical;

    return { data, items, dataStatus: 'live' };
  },
};
