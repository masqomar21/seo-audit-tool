import type { AuditItem, EngineContext, JsonLdEntity, LocalSeoData, ModuleDefinition, NapInfo } from '../types.js';
import {
  extractContactLinks,
  extractHreflang,
  extractJsonLd,
  extractTypes,
  extractVisibleText,
  getCanonical,
} from '../parsers/html.js';

function asString(v: unknown): string | null {
  if (typeof v === 'string') return v.trim() || null;
  if (typeof v === 'number') return String(v);
  return null;
}

function formatAddress(addr: unknown): string | null {
  if (!addr) return null;
  if (typeof addr === 'string') return addr.trim() || null;
  if (typeof addr === 'object') {
    const a = addr as Record<string, unknown>;
    const parts = [
      a.streetAddress,
      a.addressLocality,
      a.addressRegion,
      a.postalCode,
      a.addressCountry,
    ]
      .map(asString)
      .filter((p): p is string => Boolean(p));
    if (parts.length > 0) return parts.join(', ');
    if (typeof a.name === 'string') return a.name;
  }
  return null;
}

function extractGeo(v: unknown): { latitude: number | null; longitude: number | null } | null {
  if (!v || typeof v !== 'object') return null;
  const g = v as Record<string, unknown>;
  const lat = typeof g.latitude === 'number' ? g.latitude : typeof g.latitude === 'string' ? Number(g.latitude) : null;
  const lng = typeof g.longitude === 'number' ? g.longitude : typeof g.longitude === 'string' ? Number(g.longitude) : null;
  if (lat === null && lng === null) return null;
  return { latitude: Number.isFinite(lat) ? lat : null, longitude: Number.isFinite(lng) ? lng : null };
}

function extractOpeningHours(v: unknown): string[] | null {
  if (!v) return null;
  if (typeof v === 'string') return [v];
  if (Array.isArray(v)) {
    const list = v.flatMap((item) => (typeof item === 'string' ? [item] : [])).filter(Boolean);
    return list.length > 0 ? list : null;
  }
  if (typeof v === 'object') {
    const spec = v as Record<string, unknown>;
    const days = Array.isArray(spec.dayOfWeek) ? spec.dayOfWeek.map(asString).filter(Boolean).join(', ') : asString(spec.dayOfWeek);
    const opens = asString(spec.opens);
    const closes = asString(spec.closes);
    if (days || opens || closes) return [`${days ?? ''} ${opens ?? ''}–${closes ?? ''}`.trim()];
  }
  return null;
}

export function extractNap(entity: JsonLdEntity): NapInfo {
  const raw = entity.raw;
  const name = asString(raw.name) ?? asString((raw.legalName as unknown));
  const telephone = asString(raw.telephone) ?? asString(raw.phone);
  const address = formatAddress(raw.address);
  const geo = extractGeo(raw.geo);
  const openingHours = extractOpeningHours(raw.openingHours ?? raw.openingHoursSpecification);
  const url = asString(raw.url) ?? asString(raw['@id']);
  return { name, telephone, address, geo, openingHours, url };
}

const BUSINESS_TYPES = new Set([
  'LocalBusiness', 'Organization', 'Store', 'Restaurant', 'ProfessionalService',
  'Corporation', 'NGO', 'SportsOrganization', 'MedicalBusiness', 'AutoDealer',
  'RealEstateAgent', 'LegalService', 'AccountingService', 'FinancialService',
  'HomeAndConstructionBusiness', 'FoodEstablishment', 'Hotel', 'LodgingBusiness',
]);

export const localSeoModule: ModuleDefinition<LocalSeoData> = {
  id: 'localSeo',
  title: 'Local SEO',
  scored: true,
  async run(ctx) {
    const { $, rules, finalUrl } = ctx;
    const cfg = rules.localSeo;
    const items: AuditItem[] = [];

    const jsonLd = extractJsonLd($);
    const typesInPage = new Set(jsonLd.flatMap((e) => e.types));

    /* ── LocalBusiness / Organization schema ── */
    const businessEntities = jsonLd
      .filter((e) => e.types.some((t) => cfg.schemaTypes.includes(t) || BUSINESS_TYPES.has(t)))
      .map((entity) => {
        const nap = extractNap(entity);
        const requiredPresent = [
          nap.name ? 'name' : null,
          nap.address ? 'address' : null,
          nap.telephone ? 'telephone' : null,
        ].filter(Boolean) as string[];
        const recommendedPresent = [
          nap.geo ? 'geo' : null,
          nap.openingHours ? 'openingHours' : null,
        ].filter(Boolean) as string[];
        const missing = [
          ...cfg.requiredFields.filter((f) => !requiredPresent.includes(f)),
          ...cfg.recommendedFields.filter((f) => !recommendedPresent.includes(f)),
        ];
        const completeness = Math.round(
          ((requiredPresent.length + recommendedPresent.length) /
            (cfg.requiredFields.length + cfg.recommendedFields.length)) * 100,
        );
        return { type: entity.types[0] ?? 'Unknown', nap, completeness, missingFields: missing };
      });

    const hasBusinessSchema = businessEntities.length > 0;
    const bestEntity = businessEntities.sort((a, b) => b.completeness - a.completeness)[0];
    const missingRequired = bestEntity
      ? cfg.requiredFields.filter((f) => bestEntity.missingFields.includes(f))
      : cfg.requiredFields;

    let schemaStatus: AuditItem['status'];
    let schemaMessage: string;
    if (!hasBusinessSchema) {
      schemaStatus = 'warning';
      schemaMessage = `No LocalBusiness/Organization JSON-LD found on the page${typesInPage.size ? ` (found: ${[...typesInPage].join(', ')})` : ''}.`;
    } else if (missingRequired.length > 0) {
      schemaStatus = 'warning';
      schemaMessage = `${bestEntity!.type} schema found (${bestEntity!.completeness}% complete) but missing required NAP field(s): ${missingRequired.join(', ')}.`;
    } else {
      schemaStatus = 'pass';
      schemaMessage = `${bestEntity!.type} schema found with complete NAP data (${bestEntity!.completeness}% of tracked fields).`;
    }
    items.push({
      id: 'local.schema',
      label: 'LocalBusiness / Organization schema',
      status: schemaStatus,
      weight: cfg.weight,
      message: schemaMessage,
      details: { entities: businessEntities, typesFound: [...typesInPage] },
      recommendation: 'Add JSON-LD LocalBusiness schema with name, address (PostalAddress), telephone, geo coordinates and openingHours.',
    });

    /* ── NAP in page content ── */
    const visibleText = extractVisibleText($, true);
    const contactLinks = extractContactLinks($);
    const phoneRegex = new RegExp(cfg.phoneRegex, 'g');
    const phones = new Set<string>();
    for (const match of visibleText.matchAll(phoneRegex)) {
      const raw = match[0].trim();
      if (raw.replace(/\D/g, '').length >= 8) phones.add(raw);
    }
    for (const tel of contactLinks.tel) phones.add(tel);

    const lowerText = visibleText.toLowerCase();
    const addressHints: string[] = [];
    for (const keyword of cfg.addressKeywords) {
      if (lowerText.includes(keyword.toLowerCase())) addressHints.push(keyword);
    }
    const hasPhone = phones.size > 0;
    const hasAddress = addressHints.length >= 2;

    items.push({
      id: 'local.napInPage',
      label: 'Contact details visible on page',
      status: hasPhone || hasAddress ? (hasPhone && hasAddress ? 'pass' : 'warning') : 'warning',
      weight: 1,
      message:
        hasPhone && hasAddress
          ? `Phone (${phones.size} found) and address indicators detected in page content.`
          : hasPhone
            ? 'Phone number found, but no clear postal address detected.'
            : hasAddress
              ? 'Address-like text found, but no phone number detected.'
              : 'No phone number or postal address detected on the page.',
      details: { phones: [...phones].slice(0, 5), addressHints, mailto: contactLinks.mailto, tel: contactLinks.tel },
      recommendation: 'Display a consistent phone number and full postal address in the page footer and link them with tel:/mailto:.',
    });

    /* ── hreflang ── */
    const hreflangTags = extractHreflang($, finalUrl);
    const hasXDefault = hreflangTags.some((t) => t.hreflang.toLowerCase() === 'x-default');
    let hreflangStatus: AuditItem['status'] = 'pass';
    let hreflangMessage = 'No hreflang tags — single-language site (nothing to validate).';
    if (hreflangTags.length > 0) {
      if (cfg.hreflang.requireXDefault && !hasXDefault) {
        hreflangStatus = 'warning';
        hreflangMessage = `${hreflangTags.length} hreflang tag(s) found but x-default is missing.`;
      } else {
        hreflangMessage = `${hreflangTags.length} hreflang tag(s) found with x-default fallback.`;
      }
    }
    items.push({
      id: 'local.hreflang',
      label: 'hreflang configuration',
      status: hreflangStatus,
      weight: cfg.hreflang.weight,
      message: hreflangMessage,
      details: { tags: hreflangTags, hasXDefault, count: hreflangTags.length },
      recommendation: 'For multilingual sites, add reciprocal hreflang links plus an x-default version.',
    });

    /* ── Canonical presence as local signal ── */
    const canonical = getCanonical($, finalUrl);
    const data: LocalSeoData = {
      jsonLd,
      businessEntities,
      napFoundInPage: { phone: [...phones].slice(0, 10), addressHints, hasPhone, hasAddress },
      hreflang: { tags: hreflangTags, hasXDefault, count: hreflangTags.length },
      contactLinks,
    };
    void canonical;
    void extractTypes;

    return { data, items, dataStatus: 'live' };
  },
};
