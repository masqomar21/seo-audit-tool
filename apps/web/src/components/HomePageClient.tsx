'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import {
  ArrowRight,
  Loader2,
  Search,
  ShieldCheck,
  Gauge,
  Accessibility,
  Link2,
  Share2,
  Cpu,
  KeyRound,
  Globe2,
  Compass,
  Layers,
  Clock,
  AlertTriangle,
  History,
} from 'lucide-react';
import { createAudit, fetchRecentAudits } from '@/lib/api';
import { formatDate, scoreColor } from '@/lib/format';

const MODULES = [
  { icon: Search, title: 'SEO Analysis', body: 'Title, meta description, headings, canonical, keyword density and SERP preview.' },
  { icon: ShieldCheck, title: 'Site Compliance', body: 'HTTPS, redirect chain, robots.txt, XML sitemap, mixed content, soft-404 checks.' },
  { icon: Link2, title: 'Links', body: 'Broken links, internal/external ratio, generic anchors, rel attributes.' },
  { icon: Gauge, title: 'PageSpeed', body: 'Core Web Vitals (LCP, INP, CLS) from PageSpeed Insights with mobile/desktop split.' },
  { icon: Share2, title: 'Social Results', body: 'Open Graph and Twitter Card validation with a live share-card preview.' },
  { icon: Accessibility, title: 'Accessibility', body: 'axe-core WCAG 2.1 A/AA violations scanned in a real headless browser.' },
  { icon: Compass, title: 'SEO Strategy', body: 'Rich-result schema coverage, breadcrumbs, internal linking, text-to-HTML ratio.' },
  { icon: Cpu, title: 'Technology', body: 'CMS, framework, server, CDN and analytics detected from headers and assets.' },
  { icon: Globe2, title: 'Domain Analytics', body: 'DNS records, TLS certificate, registrable domain and external data adapters.' },
  { icon: Layers, title: 'Local SEO', body: 'LocalBusiness/Organization schema, NAP consistency and hreflang.' },
  { icon: KeyRound, title: 'Keywords Rankings', body: 'SERP / Search Console adapters with a transparent on-page baseline.' },
  { icon: ShieldCheck, title: 'Summary', body: 'Weighted 0–100 score, grade and a ranked list of actionable priorities.' },
];

type Recent = { id: string; url: string; domain: string | null; status: string; score: number | null; createdAt: string };

export function HomePageClient() {
  const router = useRouter();
  const [url, setUrl] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [recent, setRecent] = useState<Recent[]>([]);

  useEffect(() => {
    let cancelled = false;
    fetchRecentAudits(6).then((items) => {
      if (!cancelled) setRecent(items);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const submit = useCallback(
    async (e: React.FormEvent) => {
      e.preventDefault();
      const value = url.trim();
      if (!value || submitting) return;
      setError(null);
      setSubmitting(true);
      try {
        const created = await createAudit(value);
        router.push(`/report/${created.auditId}`);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to start audit');
        setSubmitting(false);
      }
    },
    [url, submitting, router],
  );

  return (
    <div className="min-h-screen bg-[#f6f7f9]">
      {/* Header */}
      <header className="border-b border-slate-200 bg-white/90 backdrop-blur">
        <div className="mx-auto flex max-w-5xl items-center gap-2 px-4 py-3.5 sm:px-6">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-[#10B981] to-[#059669] text-sm font-bold text-white">
            S
          </span>
          <span className="text-sm font-bold tracking-tight text-slate-900">SEO Audit Tool</span>
          <span className="ml-auto rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-medium text-slate-500">
            12-module technical audit
          </span>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-4 py-10 sm:px-6 sm:py-14">
        {/* Hero */}
        <section className="text-center">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 text-xs font-medium text-emerald-700 ring-1 ring-emerald-200">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
            Async worker · no request timeouts
          </span>
          <h1 className="mt-4 text-3xl font-bold tracking-tight text-slate-900 sm:text-4xl">
            Run a complete <span className="text-[#10B981]">SEO audit</span> in seconds
          </h1>
          <p className="mx-auto mt-3 max-w-xl text-sm leading-relaxed text-slate-600 sm:text-base">
            Enter any domain. We crawl the page, inspect robots.txt and sitemaps, validate structured data, measure
            Core Web Vitals and scan accessibility — then rank every fix by impact.
          </p>

          <form onSubmit={submit} className="mx-auto mt-7 flex max-w-xl flex-col gap-2 sm:flex-row">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden />
              <input
                type="text"
                inputMode="url"
                autoComplete="url"
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                disabled={submitting}
                placeholder="example.com or https://example.com/page"
                aria-label="Domain or URL to audit"
                className="w-full rounded-lg border border-slate-200 bg-white py-2.5 pr-3.5 pl-10 text-sm text-slate-800 placeholder:text-slate-400 focus:border-violet-400 focus:ring-2 focus:ring-violet-100 focus:outline-none disabled:bg-slate-50"
              />
            </div>
            <button
              type="submit"
              disabled={submitting || !url.trim()}
              className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#A78BFA] px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#8B5CF6] focus:ring-2 focus:ring-violet-300 focus:outline-none disabled:cursor-not-allowed disabled:opacity-60"
            >
              {submitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
                  Starting…
                </>
              ) : (
                <>
                  Check
                  <ArrowRight className="h-4 w-4" aria-hidden />
                </>
              )}
            </button>
          </form>
          {error ? (
            <p className="mx-auto mt-3 flex max-w-xl items-start gap-2 rounded-lg bg-rose-50 px-3 py-2 text-left text-xs text-rose-700 ring-1 ring-rose-200">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
              {error}
            </p>
          ) : null}
          <p className="mt-3 text-[11px] text-slate-400">
            Public sites only — private and internal IP ranges are blocked by default.
          </p>
        </section>

        {/* Recent audits */}
        {recent.length > 0 ? (
          <section className="mt-10">
            <div className="mb-3 flex items-center gap-2">
              <History className="h-4 w-4 text-slate-400" aria-hidden />
              <h2 className="text-sm font-semibold tracking-tight text-slate-900">Recent audits</h2>
            </div>
            <ul className="grid gap-2 sm:grid-cols-2">
              {recent.map((item) => {
                const colors = scoreColor(item.score);
                return (
                  <li key={item.id}>
                    <Link
                      href={item.status === 'completed' ? `/report/${item.id}` : `/report/${item.id}`}
                      className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 transition-colors hover:border-slate-300 hover:bg-slate-50/60"
                    >
                      <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-xs font-bold tabular-nums ${colors.bg} ${colors.text} ring-1 ${colors.ring}`}>
                        {item.score === null ? '—' : item.score}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium text-slate-800">{item.domain ?? item.url}</span>
                        <span className="mt-0.5 flex items-center gap-1 text-[11px] text-slate-400">
                          <Clock className="h-3 w-3" aria-hidden />
                          {formatDate(item.createdAt)} · {item.status}
                        </span>
                      </span>
                      <ArrowRight className="h-4 w-4 shrink-0 text-slate-300" aria-hidden />
                    </Link>
                  </li>
                );
              })}
            </ul>
          </section>
        ) : null}

        {/* Modules */}
        <section className="mt-12">
          <div className="mb-3 flex items-baseline justify-between">
            <h2 className="text-sm font-semibold tracking-tight text-slate-900">What gets checked</h2>
            <span className="text-[11px] text-slate-400">Rules-driven · editable without code changes</span>
          </div>
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {MODULES.map((m) => {
              const Icon = m.icon;
              return (
                <li key={m.title} className="rounded-xl border border-slate-200 bg-white p-4">
                  <div className="flex items-center gap-2">
                    <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-slate-50 text-slate-600 ring-1 ring-slate-200">
                      <Icon className="h-3.5 w-3.5" aria-hidden />
                    </span>
                    <span className="text-sm font-semibold text-slate-800">{m.title}</span>
                  </div>
                  <p className="mt-2 text-xs leading-relaxed text-slate-500">{m.body}</p>
                </li>
              );
            })}
          </ul>
        </section>

        <footer className="mt-12 border-t border-slate-200 pt-5 text-center text-[11px] text-slate-400">
          Scores are weighted across 9 measurable modules. Modules without real data (e.g. unconfigured PageSpeed API)
          are excluded from the overall score and labelled transparently.
        </footer>
      </main>
    </div>
  );
}
