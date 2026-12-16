import type { AuditItem, EngineContext, ModuleDefinition, SeoAnalysisData } from '../types.js';
import {
  buildSerpPreview,
  extractHeadings,
  extractImages,
  extractKeywordConsistency,
  extractVisibleText,
  getCanonical,
  getFavicon,
  getHtmlLang,
  getMetaByName,
  getMetaGenerator,
  extractMetaRobots,
  getTitle,
  getViewport,
  textToHtmlRatio,
} from '../parsers/html.js';
import { countWords, tokenize } from '../parsers/text.js';

export const seoAnalysisModule: ModuleDefinition<SeoAnalysisData> = {
  id: 'seoAnalysis',
  title: 'SEO Analysis',
  scored: true,
  async run(ctx) {
    const { $, rules, finalUrl } = ctx;
    const cfg = rules.seoAnalysis;
    const items: AuditItem[] = [];

    /* ── Title ── */
    const title = getTitle($);
    const titleLength = title?.length ?? 0;
    const titleStatus = (() => {
      if (!title) return 'error' as const;
      if (titleLength < cfg.title.minLength) return 'warning' as const;
      if (titleLength > cfg.title.maxLength) return 'warning' as const;
      return 'pass' as const;
    })();
    items.push({
      id: 'seo.title',
      label: 'Title tag',
      status: titleStatus,
      weight: cfg.title.weight,
      message: !title
        ? 'Title tag is missing or empty.'
        : titleStatus === 'pass'
          ? `Title tag found (${titleLength} chars, ideal ${cfg.title.minLength}–${cfg.title.maxLength}).`
          : titleLength < cfg.title.minLength
            ? `Title is too short (${titleLength} chars). Ideal ${cfg.title.minLength}–${cfg.title.maxLength}.`
            : `Title is too long (${titleLength} chars) and may be truncated in SERPs. Ideal ${cfg.title.minLength}–${cfg.title.maxLength}.`,
      details: { title, length: titleLength, idealMin: cfg.title.minLength, idealMax: cfg.title.maxLength },
      recommendation: !title
        ? 'Add a unique, descriptive <title> inside <head> that summarises the page in 30–60 characters.'
        : 'Rewrite the title to be 30–60 characters and lead with the primary keyword.',
      evidence: title ? `<title>${title}</title>` : undefined,
    });

    /* ── Meta description ── */
    const description = getMetaByName($, 'description');
    const descLength = description?.length ?? 0;
    const descStatus = (() => {
      if (!description) return 'error' as const;
      if (descLength < cfg.metaDescription.minLength) return 'warning' as const;
      if (descLength > cfg.metaDescription.maxLength) return 'warning' as const;
      return 'pass' as const;
    })();
    items.push({
      id: 'seo.metaDescription',
      label: 'Meta description',
      status: descStatus,
      weight: cfg.metaDescription.weight,
      message: !description
        ? 'Meta description is missing.'
        : descStatus === 'pass'
          ? `Meta description found (${descLength} chars, ideal ${cfg.metaDescription.minLength}–${cfg.metaDescription.maxLength}).`
          : descLength < cfg.metaDescription.minLength
            ? `Meta description is too short (${descLength} chars). Ideal ${cfg.metaDescription.minLength}–${cfg.metaDescription.maxLength}.`
            : `Meta description is too long (${descLength} chars) and will be truncated. Ideal ${cfg.metaDescription.minLength}–${cfg.metaDescription.maxLength}.`,
      details: { description, length: descLength, idealMin: cfg.metaDescription.minLength, idealMax: cfg.metaDescription.maxLength },
      recommendation: 'Write a compelling meta description of 120–160 characters that includes the target keyword and a call to action.',
    });

    /* ── Canonical ── */
    const canonical = getCanonical($, finalUrl);
    let canonicalStatus: AuditItem['status'] = 'error';
    let canonicalMessage = 'No canonical link element found.';
    if (canonical.href) {
      if (!canonical.valid) {
        canonicalStatus = 'error';
        canonicalMessage = `Canonical href "${canonical.href}" is not a valid absolute HTTP(S) URL.`;
      } else {
        const canonicalUrl = new URL(canonical.resolved!);
        const pageUrl = new URL(finalUrl);
        const sameHost = canonicalUrl.hostname.replace(/^www\./, '') === pageUrl.hostname.replace(/^www\./, '');
        if (cfg.canonical.mustMatchOrigin && canonicalUrl.origin !== pageUrl.origin) {
          canonicalStatus = 'warning';
          canonicalMessage = `Canonical points to a different origin (${canonicalUrl.origin}).`;
        } else if (canonicalUrl.pathname !== pageUrl.pathname) {
          canonicalStatus = 'warning';
          canonicalMessage = `Canonical URL differs from the audited page (${canonical.resolved}). Confirm this is intentional.`;
        } else {
          canonicalStatus = 'pass';
          canonicalMessage = `Canonical link is valid and self-referencing (${canonical.resolved}).`;
        }
        void sameHost;
      }
    }
    items.push({
      id: 'seo.canonical',
      label: 'Canonical URL',
      status: canonicalStatus,
      weight: cfg.canonical.weight,
      message: canonicalMessage,
      details: { href: canonical.href, resolved: canonical.resolved, valid: canonical.valid },
      recommendation: 'Add <link rel="canonical" href="https://…"> with an absolute URL pointing to the preferred version of the page.',
    });

    /* ── html lang ── */
    const lang = getHtmlLang($);
    items.push({
      id: 'seo.htmlLang',
      label: 'HTML lang attribute',
      status: lang ? 'pass' : 'warning',
      weight: cfg.htmlLang.weight,
      message: lang ? `Language declared as "${lang}".` : 'The <html> element is missing a lang attribute.',
      details: { lang },
      recommendation: 'Set <html lang="en"> (or the appropriate BCP-47 code) to help search engines and screen readers.',
    });

    /* ── viewport ── */
    const viewport = getViewport($);
    const viewportOk = viewport !== null && /width\s*=\s*device-width/i.test(viewport);
    items.push({
      id: 'seo.viewport',
      label: 'Viewport meta',
      status: viewportOk ? 'pass' : viewport ? 'warning' : 'error',
      weight: cfg.viewport.weight,
      message: viewportOk
        ? `Viewport configured for responsive rendering (${viewport}).`
        : viewport
          ? `Viewport meta found but missing width=device-width (${viewport}).`
          : 'Viewport meta tag is missing — mobile rendering will be affected.',
      details: { viewport },
      recommendation: 'Add <meta name="viewport" content="width=device-width, initial-scale=1">.',
    });

    /* ── Headings ── */
    const headings = extractHeadings($);
    const h1Count = headings.counts.h1 ?? 0;
    let headingStatus: AuditItem['status'] = 'pass';
    let headingMessage = `Exactly one H1 found; heading structure is logical.`;
    if (h1Count === 0) {
      headingStatus = 'error';
      headingMessage = 'No <h1> heading found on the page.';
    } else if (h1Count > cfg.headings.maxH1) {
      headingStatus = 'warning';
      headingMessage = `Found ${h1Count} <h1> tags; search engines expect exactly one.`;
    } else if (headings.hierarchyIssues.length > 0 && !cfg.headings.allowSkippedLevels) {
      headingStatus = 'warning';
      headingMessage = `H1 is present but the heading hierarchy has ${headings.hierarchyIssues.length} issue(s).`;
    }
    items.push({
      id: 'seo.headings.h1',
      label: 'H1 & heading hierarchy',
      status: headingStatus,
      weight: cfg.headings.weight,
      message: headingMessage,
      details: {
        h1: headings.h1,
        counts: headings.counts,
        hierarchyIssues: headings.hierarchyIssues,
        maxDepth: headings.maxDepth,
      },
      recommendation:
        h1Count === 0
          ? 'Add a single descriptive <h1> that states the page topic, then structure sub-sections with <h2>/<h3> in order.'
          : 'Use exactly one <h1> and avoid skipping heading levels (h1 → h2 → h3).',
    });

    /* ── Thin content / word count ── */
    const visibleText = extractVisibleText($, true);
    const wordCount = countWords(visibleText);
    const thin = wordCount < cfg.thinContent.minWords;
    items.push({
      id: 'seo.thinContent',
      label: 'Content depth (thin content)',
      status: thin ? 'warning' : 'pass',
      weight: cfg.thinContent.weight,
      message: thin
        ? `Page has only ${wordCount} words (minimum recommended: ${cfg.thinContent.minWords}).`
        : `Page has ${wordCount} words of visible content.`,
      details: { wordCount, minWords: cfg.thinContent.minWords },
      recommendation: `Expand the page to at least ${cfg.thinContent.minWords} words of useful, original content answering the search intent.`,
    });

    /* ── Keyword consistency ── */
    const keywordConsistency = cfg.keywordConsistency.enabled
      ? extractKeywordConsistency($, {
          minOccurrences: cfg.keywordConsistency.minOccurrences,
          minWordLength: cfg.keywordConsistency.minWordLength,
          stopWords: cfg.keywordConsistency.stopWords,
          topN: 10,
        })
      : [];
    const primary = keywordConsistency[0] ?? null;
    const keywordCoverageOk = keywordConsistency.length > 0;
    items.push({
      id: 'seo.keywordConsistency',
      label: 'Keyword consistency',
      status: keywordCoverageOk ? 'pass' : 'warning',
      weight: cfg.keywordConsistency.weight,
      message: keywordCoverageOk
        ? `Primary phrase "${primary!.keyword}" appears ${primary!.count}× (${primary!.density}% density)${primary!.inTitle ? ', in title' : ''}${primary!.inHeadings ? ', in headings' : ''}.`
        : 'No repeated keyword phrase could be identified in the visible content.',
      details: { keywords: keywordConsistency.slice(0, 8) },
      recommendation: 'Use a clear primary keyword phrase consistently in the title, H1, first paragraph and at least one subheading.',
    });

    /* ── Images alt ── */
    const images = extractImages($, finalUrl, rules.images.modernFormats);
    const missingAlt = images.filter((i) => !i.hasAlt);
    const emptyAlt = images.filter((i) => i.hasAlt && i.isEmptyAlt);
    const totalImages = images.length;
    const withAlt = totalImages - missingAlt.length;
    let altStatus: AuditItem['status'] = 'pass';
    if (totalImages > 0 && missingAlt.length > 0) altStatus = 'warning';
    items.push({
      id: 'seo.images.alt',
      label: 'Image alt attributes',
      status: altStatus,
      weight: cfg.imageAlt.weight,
      message:
        totalImages === 0
          ? 'No <img> elements found on the page.'
          : missingAlt.length === 0
            ? `All ${totalImages} images have an alt attribute (${emptyAlt.length} marked decorative with alt="").`
            : `${missingAlt.length} of ${totalImages} images are missing an alt attribute.`,
      details: {
        total: totalImages,
        withAlt,
        missingAlt: missingAlt.length,
        emptyAlt: emptyAlt.length,
        samples: missingAlt.slice(0, 8).map((i) => i.src),
      },
      recommendation: 'Add descriptive alt text to informative images; use alt="" only for purely decorative images.',
    });

    const modernFormats = new Set(rules.images.modernFormats.map((f) => f.toLowerCase()));
    const modernCount = images.filter((i) => i.format && modernFormats.has(i.format)).length;
    const legacyCount = images.filter((i) => i.format && !modernFormats.has(i.format) && i.format !== 'svg').length;

    const data: SeoAnalysisData = {
      title,
      titleLength,
      metaDescription: description,
      metaDescriptionLength: descLength,
      canonical: canonical.resolved,
      canonicalValid: canonical.valid,
      htmlLang: lang,
      viewport,
      headings: {
        h1: headings.h1,
        counts: headings.counts,
        outline: headings.outline.slice(0, 80),
        hierarchyIssues: headings.hierarchyIssues,
      },
      wordCount,
      textToHtmlRatio: Number(textToHtmlRatio(visibleText, ctx.html.length).toFixed(4)),
      keywordConsistency,
      images: {
        total: totalImages,
        withAlt,
        missingAlt: missingAlt.length,
        emptyAlt: emptyAlt.length,
        missingAltSamples: missingAlt.slice(0, 10).map((i) => i.src ?? '(no src)'),
        modernFormatCount: modernCount,
        legacyFormatCount: legacyCount,
        largeImages: [],
        nonDescriptiveAlt: images
          .filter((i) => i.hasAlt && i.alt && i.alt.trim().length > 0 && i.alt.trim().length < 3 && !i.isDecorative)
          .map((i) => i.alt!)
          .slice(0, 10),
      },
      serpPreview: buildSerpPreview($, finalUrl, { title: 60, description: 160 }),
      metaRobots: extractMetaRobots($).map((m) => m.content).join(', ') || null,
      metaGenerator: getMetaGenerator($),
      favicon: getFavicon($, finalUrl),
    };

    void tokenize;
    return { data, items, dataStatus: 'live' };
  },
};
