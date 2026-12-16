'use client';

import { memo } from 'react';
import { Search, Share2, Globe, CheckCircle2, AlertCircle, Link2 } from 'lucide-react';
import type { AuditReport } from '@/lib/format';
import { truncate } from '@/lib/format';
import { Card, SectionHeader, DataSourceBadge, Pill } from '@/components/ui/primitives';
import { IssuesTable } from '@/components/ui/IssuesTable';

/**
 * SEO Analysis + Social Results. Includes a Google SERP snippet preview and
 * a social share-card preview so the user can see exactly how the page will
 * appear in search results and on social platforms.
 */
function SeoSocialSectionBase({ report }: { report: AuditReport }) {
  const seo = report.modules.seoAnalysis;
  const social = report.modules.socialResults;
  const seoData = seo.data;
  const socialData = social.data;

  return (
    <>
      <Card id="section-seoAnalysis">
        <SectionHeader
          title="SEO Analysis"
          subtitle="Title, meta description, headings, content depth and keyword consistency"
          icon={<Search className="h-4.5 w-4.5" />}
          right={<DataSourceBadge status={seo.dataStatus} />}
        />
        <div className="space-y-5 p-5 sm:p-6">
          {/* Google SERP snippet preview */}
          <div>
            <div className="mb-2 flex items-center gap-2 text-[11px] font-semibold tracking-wide text-ink-3 uppercase">
              <Search className="h-3.5 w-3.5" aria-hidden />
              Google SERP Snippet Preview
            </div>
            <div className="rounded-lg bg-sunken/50 p-4">
              <div className="flex items-center gap-2 text-[13px] text-ink-2">
                <span className="flex h-4 w-4 items-center justify-center rounded-full bg-sunken text-xs font-bold text-ink-3">
                  {(seoData?.serpPreview.displayUrl ?? report.domain).charAt(0).toUpperCase()}
                </span>
                <span className="truncate">{seoData?.serpPreview.displayUrl ?? report.domain}</span>
              </div>
              <div className="mt-1 text-[19px] leading-snug font-medium text-[#1a0dab] hover:underline">
                {seoData?.serpPreview.title
                  ? truncate(seoData.serpPreview.title, 60)
                  : 'Title tag is missing — Google will generate a snippet from page content'}
              </div>
              <div className="mt-1 text-[13px] leading-relaxed text-ink-2">
                {seoData?.serpPreview.description
                  ? truncate(seoData.serpPreview.description, 160)
                  : 'Meta description is missing — Google will pick text from the page.'}
              </div>
              <div className="mt-3 flex flex-wrap gap-2 text-xs text-ink-3">
                <Pill className={seoData?.titleLength && seoData.titleLength >= 30 && seoData.titleLength <= 60 ? 'bg-success-tint text-success' : 'bg-warn-tint text-warn'}>
                  Title: {seoData?.titleLength ?? 0} chars (ideal 30–60)
                </Pill>
                <Pill className={seoData?.metaDescriptionLength && seoData.metaDescriptionLength >= 120 && seoData.metaDescriptionLength <= 160 ? 'bg-success-tint text-success' : 'bg-warn-tint text-warn'}>
                  Description: {seoData?.metaDescriptionLength ?? 0} chars (ideal 120–160)
                </Pill>
              </div>
            </div>
          </div>

          {/* Key SEO facts */}
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Fact label="Word count" value={String(seoData?.wordCount ?? 0)} hint={(seoData?.wordCount ?? 0) < 300 ? 'Thin content' : 'Healthy depth'} tone={(seoData?.wordCount ?? 0) < 300 ? 'warn' : 'ok'} />
            <Fact label="H1 headings" value={String(seoData?.headings.h1.length ?? 0)} hint={seoData?.headings.h1[0] ? truncate(seoData.headings.h1[0], 28) : 'No H1 found'} tone={(seoData?.headings.h1.length ?? 0) === 1 ? 'ok' : 'warn'} />
            <Fact label="Canonical" value={seoData?.canonicalValid ? 'Valid' : 'Missing'} hint={seoData?.canonical ? truncate(seoData.canonical, 30) : 'No canonical link'} tone={seoData?.canonicalValid ? 'ok' : 'warn'} />
            <Fact label="Images" value={`${seoData?.images.withAlt ?? 0}/${seoData?.images.total ?? 0}`} hint={`${seoData?.images.missingAlt ?? 0} missing alt`} tone={(seoData?.images.missingAlt ?? 0) === 0 ? 'ok' : 'warn'} />
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <div className="min-w-0 rounded-lg bg-sunken/50 p-4">
              <div className="mb-2 text-[11px] font-semibold tracking-wide text-ink-3 uppercase">Heading outline</div>
              {seoData?.headings.outline.length ? (
                <div
                  className="scroll-slim max-h-52 overflow-y-auto"
                  tabIndex={0}
                  role="region"
                  aria-label="Heading outline"
                >
                  <ul className="space-y-1 text-[13px]">
                    {seoData.headings.outline.slice(0, 30).map((h, i) => (
                      <li key={i} className="flex items-start gap-2 text-ink-2" style={{ paddingLeft: `${(h.level - 1) * 14}px` }}>
                        <span className="mt-0.5 shrink-0 rounded bg-sunken px-1 text-xs font-bold text-ink-3">H{h.level}</span>
                        <span className="truncate">{h.text || <em className="text-ink-3">(empty)</em>}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : (
                <p className="text-sm text-ink-3">No headings found.</p>
              )}
            </div>

            <div className="min-w-0 rounded-lg bg-sunken/50 p-4">
              <div className="mb-2 text-[11px] font-semibold tracking-wide text-ink-3 uppercase">Keyword consistency</div>
              {seoData?.keywordConsistency.length ? (
                <ul className="space-y-1.5">
                  {seoData.keywordConsistency.slice(0, 8).map((k) => (
                    <li key={k.keyword} className="flex items-center justify-between gap-2 text-[13px]">
                      <span className="flex min-w-0 items-center gap-1.5">
                        <span className="truncate font-medium text-ink-2">{k.keyword}</span>
                        {k.inTitle ? <span className="rounded bg-success-tint px-1 text-xs font-bold text-success">TITLE</span> : null}
                        {k.inHeadings ? <span className="rounded bg-info-tint px-1 text-xs font-bold text-info">H</span> : null}
                      </span>
                      <span className="shrink-0 tabular-nums text-ink-3">
                        {k.count}× · {k.density}%
                      </span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-ink-3">No repeated keyword phrases detected.</p>
              )}
            </div>
          </div>

          <IssuesTable items={seo.items} label="SEO analysis checks" />
        </div>
      </Card>

      <Card id="section-socialResults">
        <SectionHeader
          title="Social Results"
          subtitle="Open Graph & Twitter Card validation with a live share-card preview"
          icon={<Share2 className="h-4.5 w-4.5" />}
          right={<DataSourceBadge status={social.dataStatus} />}
        />
        <div className="space-y-5 p-5 sm:p-6">
          <div className="grid gap-5 lg:grid-cols-2">
            {/* Social share card preview */}
            <div className="min-w-0">
              <div className="mb-2 text-[11px] font-semibold tracking-wide text-ink-3 uppercase">Social Share Card Preview</div>
              <div className="overflow-hidden rounded-lg bg-surface">
                <div className="relative aspect-[1.91/1] w-full overflow-hidden bg-sunken">
                  {socialData?.cardPreview.image ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={socialData.cardPreview.image}
                      alt="Social share preview"
                      className="h-full w-full object-cover"
                      onError={(e) => {
                        (e.currentTarget as HTMLImageElement).style.display = 'none';
                      }}
                    />
                  ) : (
                    <div className="flex h-full items-center justify-center text-xs text-ink-2">
                      No og:image declared
                    </div>
                  )}
                </div>
                <div className="space-y-1 px-3.5 py-3">
                  <div className="text-[11px] font-medium tracking-wide text-ink-3 uppercase">
                    {socialData?.cardPreview.siteName ?? report.domain}
                  </div>
                  <div className="line-clamp-2 text-sm font-semibold text-ink">
                    {socialData?.cardPreview.title ?? 'No og:title set'}
                  </div>
                  <div className="line-clamp-2 text-xs text-ink-3">
                    {socialData?.cardPreview.description ?? 'No og:description set'}
                  </div>
                </div>
              </div>
              <div className="mt-2 flex flex-wrap gap-1.5">
                <Pill className="bg-sunken text-ink-2">
                  {socialData?.cardPreview.twitterCard ?? 'no twitter:card'}
                </Pill>
                <Pill className="bg-sunken text-ink-2">
                  {socialData?.cardPreview.type ?? 'no og:type'}
                </Pill>
              </div>
            </div>

            {/* OG / Twitter tag table */}
            <div className="min-w-0 space-y-3">
              <TagList title="Open Graph" tags={socialData?.openGraph ?? {}} required={['og:title', 'og:description', 'og:image', 'og:url']} />
              <TagList title="Twitter Card" tags={socialData?.twitter ?? {}} required={['twitter:card', 'twitter:title', 'twitter:image']} />
              <div className="rounded-lg bg-sunken/50 px-3.5 py-2.5 text-xs">
                <div className="flex items-center gap-2">
                  <Link2 className="h-3.5 w-3.5 text-ink-3" aria-hidden />
                  <span className="font-semibold text-ink-2">og:image accessibility</span>
                  {socialData?.ogImageCheck.accessible ? (
                    <span className="ml-auto inline-flex items-center gap-1 font-medium text-success">
                      <CheckCircle2 className="h-3.5 w-3.5" /> HTTP {socialData.ogImageCheck.status}
                    </span>
                  ) : (
                    <span className="ml-auto inline-flex items-center gap-1 font-medium text-danger">
                      <AlertCircle className="h-3.5 w-3.5" /> {socialData?.ogImageCheck.status ? `HTTP ${socialData.ogImageCheck.status}` : 'Unreachable'}
                    </span>
                  )}
                </div>
                {socialData?.ogImageCheck.url ? (
                  <div className="mt-1 truncate text-xs text-ink-3">{socialData.ogImageCheck.url}</div>
                ) : null}
              </div>
            </div>
          </div>

          <IssuesTable items={social.items} label="Social results checks" />
        </div>
      </Card>
    </>
  );
}

function Fact({
  label,
  value,
  hint,
  tone,
}: {
  label: string;
  value: string;
  hint?: string;
  tone: 'ok' | 'warn';
}) {
  return (
    <div className="rounded-lg bg-sunken/50 px-3.5 py-2.5">
      <div className="text-[11px] font-medium tracking-wide text-ink-3 uppercase">{label}</div>
      <div className="mt-0.5 text-lg font-semibold text-ink">{value}</div>
      {hint ? (
        <div className={tone === 'ok' ? 'mt-0.5 truncate text-xs text-success' : 'mt-0.5 truncate text-xs text-warn'}>
          {hint}
        </div>
      ) : null}
    </div>
  );
}

function TagList({
  title,
  tags,
  required,
}: {
  title: string;
  tags: Record<string, string>;
  required: string[];
}) {
  const keys = Object.keys(tags);
  return (
    <div className="rounded-lg bg-sunken/50 p-3.5">
      <div className="mb-2 text-[11px] font-semibold tracking-wide text-ink-3 uppercase">{title}</div>
      {keys.length === 0 ? (
        <p className="text-xs text-ink-3">No tags found.</p>
      ) : (
        <ul className="space-y-1 text-xs">
          {required.map((req) => (
            <li key={req} className="flex items-start gap-2">
              <span className={tags[req] ? 'text-success' : 'text-danger'}>{tags[req] ? '✓' : '×'}</span>
              <span className="w-32 shrink-0 font-mono text-xs text-ink-3">{req}</span>
              <span className="min-w-0 flex-1 truncate text-ink-2">{tags[req] ?? 'missing'}</span>
            </li>
          ))}
          {keys
            .filter((k) => !required.includes(k))
            .map((k) => (
              <li key={k} className="flex items-start gap-2">
                <span className="text-ink-3">•</span>
                <span className="w-32 shrink-0 font-mono text-xs text-ink-3">{k}</span>
                <span className="min-w-0 flex-1 truncate text-ink-2">{tags[k]}</span>
              </li>
            ))}
        </ul>
      )}
    </div>
  );
}

export const SeoSocialSection = memo(SeoSocialSectionBase);
