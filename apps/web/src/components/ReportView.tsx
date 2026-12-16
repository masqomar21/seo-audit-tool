'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import clsx from 'clsx';
import {
  ArrowUp,
  Download,
  FileCode,
  FileText,
  Menu,
  ExternalLink,
  Clock,
  CheckCircle2,
  XCircle,
  Loader2,
} from 'lucide-react';
import type { AuditReport, ModuleId } from '@/lib/format';
import { formatDate, formatDuration, MODULE_MENU, scoreColor, truncate } from '@/lib/format';
import { createAudit, fetchReport, subscribeToAudit } from '@/lib/api';
import { markdownFileName, renderAuditMarkdown } from '@seo-audit/core/markdown';
import { Sidebar, type CheckProgress } from '@/components/Sidebar';
import { SummarySection } from '@/components/sections/SummarySection';
import { DomainAnalyticsSection } from '@/components/sections/DomainAnalyticsSection';
import { SeoSocialSection } from '@/components/sections/SeoSocialSection';
import { SiteComplianceSection } from '@/components/sections/SiteComplianceSection';
import { LinksSection } from '@/components/sections/LinksSection';
import { PageSpeedSection } from '@/components/sections/PageSpeedSection';
import { LocalSeoSection } from '@/components/sections/LocalSeoSection';
import { TechnologySection } from '@/components/sections/TechnologySection';
import { SeoStrategySection } from '@/components/sections/SeoStrategySection';
import { KeywordsRankingsSection } from '@/components/sections/KeywordsRankingsSection';
import { AccessibilitySection } from '@/components/sections/AccessibilitySection';

export function ReportView({ initialReport }: { initialReport: AuditReport }) {
  const router = useRouter();
  const [report, setReport] = useState<AuditReport>(initialReport);
  const [activeSection, setActiveSection] = useState<ModuleId>('summary');
  const [mobileOpen, setMobileOpen] = useState(false);
  const [exportingPdf, setExportingPdf] = useState(false);
  const [progress, setProgress] = useState<CheckProgress>({
    active: false,
    progress: 0,
    message: '',
    currentModule: null,
    error: null,
  });

  const contentRef = useRef<HTMLElement>(null);
  const unsubscribeRef = useRef<(() => void) | null>(null);

  // Sections in DOM order (SEO + Social share a section, so use the first id)
  const sectionIds = useMemo(
    () =>
      MODULE_MENU.map((m) => (m.id === 'socialResults' ? 'seoAnalysis' : m.id)).filter(
        (v, i, a) => a.indexOf(v) === i,
      ),
    [],
  );

  /* ── Scroll spy ── */
  useEffect(() => {
    const container = contentRef.current;
    if (!container) return;

    const elements = sectionIds
      .map((id) => document.getElementById(`section-${id}`))
      .filter((el): el is HTMLElement => Boolean(el));

    if (elements.length === 0) return;

    const observer = new IntersectionObserver(
      (entries) => {
        // Pick the top-most intersecting section
        const visible = entries
          .filter((e) => e.isIntersecting)
          .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
        if (visible.length > 0) {
          const id = visible[0]!.target.id.replace('section-', '');
          setActiveSection(id === 'seoAnalysis' ? 'seoAnalysis' : (id as ModuleId));
        }
      },
      { rootMargin: '-80px 0px -65% 0px', threshold: 0 },
    );

    elements.forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, [sectionIds, report.id]);

  const navigate = useCallback((id: ModuleId) => {
    const targetId = id === 'socialResults' ? 'socialResults' : id;
    const el = document.getElementById(`section-${targetId}`);
    if (el) {
      const prefersReduced =
        typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      el.scrollIntoView({ behavior: prefersReduced ? 'auto' : 'smooth', block: 'start' });
      setActiveSection(id);
    }
  }, []);

  /* ── Export JSON ── */
  const exportJson = useCallback(() => {
    const blob = new Blob([JSON.stringify(report, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `seo-audit-${report.domain}-${report.id.slice(0, 8)}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }, [report]);

  /* ── Export Markdown (fix-focused, same renderer as the API endpoint) ── */
  const exportMarkdown = useCallback(() => {
    const reportUrl =
      typeof window !== 'undefined' ? `${window.location.origin}/report/${report.id}` : undefined;
    const markdown = renderAuditMarkdown(report, { reportUrl });
    const blob = new Blob([markdown], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = markdownFileName(report);
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }, [report]);

  /* ── Export PDF (client-side jsPDF summary) ── */
  const exportPdf = useCallback(async () => {
    setExportingPdf(true);
    try {
      const { jsPDF } = await import('jspdf');
      const doc = new jsPDF({ unit: 'pt', format: 'a4' });
      const pageWidth = doc.internal.pageSize.getWidth();
      const margin = 40;
      let y = margin;

      const addLine = (text: string, size = 10, bold = false, color: [number, number, number] = [30, 41, 59]) => {
        doc.setFontSize(size);
        doc.setFont('helvetica', bold ? 'bold' : 'normal');
        doc.setTextColor(...color);
        const lines = doc.splitTextToSize(text, pageWidth - margin * 2);
        for (const line of lines) {
          if (y > doc.internal.pageSize.getHeight() - margin) {
            doc.addPage();
            y = margin;
          }
          doc.text(line, margin, y);
          y += size * 1.35;
        }
      };

      addLine('SEO Audit Report', 20, true);
      addLine(report.finalUrl, 10, false, [71, 85, 105]);
      addLine(`Score: ${report.score ?? '—'}/100 (Grade ${report.grade ?? '—'})  ·  Generated ${formatDate(report.completedAt)}  ·  Duration ${formatDuration(report.durationMs)}`, 10);
      y += 8;

      addLine('Module Scores', 13, true);
      y += 2;
      for (const m of MODULE_MENU) {
        if (m.id === 'summary') continue;
        const mod = report.modules[m.id];
        if (!mod) continue;
        addLine(`${m.label}: ${mod.score === null ? 'not scored' : `${mod.score}/100`}  (weight ${mod.weight}%, source ${mod.dataStatus})  —  ${mod.counts.passed} pass / ${mod.counts.warnings} warn / ${mod.counts.errors} error`, 9.5);
      }
      y += 10;

      addLine('Top Priorities', 13, true);
      y += 2;
      if (report.topPriorities.length === 0) {
        addLine('No high-impact issues found.', 9.5);
      } else {
        report.topPriorities.forEach((p, i) => {
          addLine(`${i + 1}. [${p.severity.toUpperCase()}] ${p.title} — ${p.message}`, 9.5, true);
          addLine(`Fix: ${p.recommendation}`, 9, false, [5, 150, 105]);
          y += 3;
        });
      }

      y += 8;
      addLine('All Checks', 13, true);
      y += 2;
      for (const m of MODULE_MENU) {
        const mod = report.modules[m.id];
        if (!mod) continue;
        addLine(`${m.label}`, 11, true);
        for (const item of mod.items) {
          addLine(`[${item.status.toUpperCase()}] ${item.label}: ${item.message}`, 8.5);
        }
        y += 4;
      }

      doc.save(`seo-audit-${report.domain}-${report.id.slice(0, 8)}.pdf`);
    } finally {
      setExportingPdf(false);
    }
  }, [report]);

  /* ── Check another site ── */
  const handleCheckSite = useCallback(
    async (url: string) => {
      unsubscribeRef.current?.();
      setProgress({ active: true, progress: 2, message: 'Creating audit…', currentModule: null, error: null });
      try {
        const created = await createAudit(url);
        setProgress({ active: true, progress: 5, message: 'Audit queued — starting worker…', currentModule: null, error: null });

        unsubscribeRef.current = subscribeToAudit(created.auditId, {
          onProgress: (snapshot) => {
            setProgress({
              active: snapshot.status !== 'completed' && snapshot.status !== 'failed',
              progress: snapshot.progress,
              message: snapshot.message,
              currentModule: snapshot.currentModule,
              error: null,
            });
          },
          onComplete: async (snapshot) => {
            setProgress({ active: true, progress: 100, message: 'Loading report…', currentModule: null, error: null });
            try {
              const full = await fetchReport(created.auditId);
              if (full) {
                setReport(full);
                setActiveSection('summary');
                setProgress({ active: false, progress: 100, message: '', currentModule: null, error: null });
                const reduce =
                  typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
                window.scrollTo({ top: 0, behavior: reduce ? 'auto' : 'smooth' });
                router.replace(`/report/${full.id}`, { scroll: false });
              } else {
                setProgress({ active: false, progress: 100, message: '', currentModule: null, error: 'Report not available yet.' });
              }
            } catch (err) {
              setProgress({
                active: false,
                progress: 100,
                message: '',
                currentModule: null,
                error: err instanceof Error ? err.message : 'Failed to load report',
              });
            }
            void snapshot;
          },
          onFailed: (message) => {
            setProgress({ active: false, progress: 0, message: '', currentModule: null, error: message });
          },
        });
      } catch (err) {
        setProgress({
          active: false,
          progress: 0,
          message: '',
          currentModule: null,
          error: err instanceof Error ? err.message : 'Unable to start audit',
        });
      }
    },
    [router],
  );

  useEffect(() => () => unsubscribeRef.current?.(), []);

  const closeMobile = useCallback(() => setMobileOpen(false), []);

  const colors = scoreColor(report.score);

  return (
    <div className="min-h-screen bg-canvas">
      <a
        href="#report-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-lg focus:border focus:border-line focus:bg-surface focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-ink"
      >
        Skip to report
      </a>

      {/* Top bar */}
      <header className="no-print sticky top-0 z-30 border-b border-line bg-surface/90 backdrop-blur">
        <div className="mx-auto flex max-w-[1500px] items-center gap-3 px-4 py-3 sm:px-6">
          <button
            type="button"
            onClick={() => setMobileOpen(true)}
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-line text-ink-2 lg:hidden"
            aria-label="Open report navigation"
          >
            <Menu className="h-4.5 w-4.5" />
          </button>

          <a href="/" className="flex items-center gap-2">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-success text-sm font-bold text-surface">
              S
            </span>
            <span className="hidden text-sm font-bold tracking-tight text-ink sm:block">SEO Audit Tool</span>
          </a>

          <div className="ml-auto flex items-center gap-2">
            <button
              type="button"
              onClick={exportJson}
              className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-surface px-3 py-1.5 text-xs font-medium text-ink-2 transition-colors hover:bg-sunken"
            >
              <Download className="h-3.5 w-3.5" aria-hidden />
              <span className="hidden sm:inline">Export JSON</span>
              <span className="sm:hidden">JSON</span>
            </button>
            <button
              type="button"
              onClick={exportMarkdown}
              className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-surface px-3 py-1.5 text-xs font-medium text-ink-2 transition-colors hover:bg-sunken"
              title="Download a Markdown file focused on what to fix"
            >
              <FileCode className="h-3.5 w-3.5" aria-hidden />
              <span className="hidden sm:inline">Export MD</span>
              <span className="sm:hidden">MD</span>
            </button>
            <button
              type="button"
              onClick={exportPdf}
              disabled={exportingPdf}
              className="inline-flex items-center gap-1.5 rounded-lg bg-ink px-3 py-1.5 text-xs font-medium text-surface transition-colors hover:bg-ink-2 disabled:opacity-60"
            >
              {exportingPdf ? <Loader2 className="h-3.5 w-3.5 motion-pulse" aria-hidden /> : <FileText className="h-3.5 w-3.5" aria-hidden />}
              <span className="hidden sm:inline">Export PDF</span>
              <span className="sm:hidden">PDF</span>
            </button>
          </div>
        </div>
      </header>

      <div className="mx-auto flex max-w-[1500px] gap-6 px-4 py-6 sm:px-6">
        {/* Main content ~75% — first in DOM so the h1 leads the heading outline;
            visually placed after the sidebar at lg via flex order. */}
        <main
          id="report-content"
          ref={contentRef}
          tabIndex={-1}
          className="min-w-0 flex-1 overflow-x-hidden lg:order-2 lg:w-3/4"
        >
          {/* Domain header */}
          <div className="no-print mb-5 flex flex-wrap items-start justify-between gap-4 rounded-2xl border border-line bg-surface px-5 py-4 shadow-card sm:px-6">
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h1 className="truncate text-xl font-bold tracking-tight text-ink sm:text-2xl">
                  {report.domain}
                </h1>
                <a
                  href={report.finalUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-6 items-center gap-1 rounded-md px-1.5 py-0.5 text-xs font-medium text-accent-ink hover:bg-accent-tint"
                >
                  Visit <ExternalLink className="h-3 w-3" aria-hidden />
                </a>
              </div>
              <p className="mt-1 truncate text-xs text-ink-3">{truncate(report.finalUrl, 90)}</p>
              <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-ink-3">
                <span className="inline-flex items-center gap-1">
                  <Clock className="h-3 w-3" aria-hidden />
                  {formatDate(report.completedAt ?? report.createdAt)}
                </span>
                <span>Duration {formatDuration(report.durationMs)}</span>
                <span>Rules v{report.meta.rulesVersion}</span>
                <span className="inline-flex items-center gap-1">
                  {report.topPriorities.filter((p) => p.severity === 'error').length > 0 ? (
                    <XCircle className="h-3 w-3 text-danger" aria-hidden />
                  ) : (
                    <CheckCircle2 className="h-3 w-3 text-success" aria-hidden />
                  )}
                  {report.topPriorities.length} priority issue(s)
                </span>
              </div>
            </div>

            <div className="flex items-center gap-3">
              <div className={clsx('flex flex-col items-end')}>
                <span className="text-[11px] font-semibold tracking-wide text-ink-3 uppercase">Overall score</span>
                <span className={clsx('text-2xl font-bold tabular-nums', colors.text)}>
                  {report.score === null ? '—' : report.score}
                  <span className="text-sm font-medium text-ink-3">/100</span>
                </span>
              </div>
              <button
                type="button"
                onClick={() => navigate('summary')}
                className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-line text-ink-2 hover:bg-sunken"
                title="Back to summary"
                aria-label="Back to summary"
              >
                <ArrowUp className="h-4 w-4" aria-hidden />
              </button>
            </div>
          </div>

          <div className="space-y-5">
            <SummarySection report={report} onJumpTo={navigate} />
            <div className="defer-paint">
              <DomainAnalyticsSection report={report} />
            </div>
            <div className="defer-paint">
              <SeoSocialSection report={report} />
            </div>
            <div className="defer-paint">
              <SiteComplianceSection report={report} />
            </div>
            <div className="defer-paint">
              <LinksSection report={report} />
            </div>
            <div className="defer-paint">
              <PageSpeedSection report={report} />
            </div>
            <div className="defer-paint">
              <LocalSeoSection report={report} />
            </div>
            <div className="defer-paint">
              <TechnologySection report={report} />
            </div>
            <div className="defer-paint">
              <SeoStrategySection report={report} />
            </div>
            <div className="defer-paint">
              <KeywordsRankingsSection report={report} />
            </div>
            <div className="defer-paint">
              <AccessibilitySection report={report} />
            </div>
          </div>

          <footer className="no-print mt-8 pb-4 text-center text-xs text-ink-3">
            Audit ID {report.id} · Engine v{report.meta.engineVersion} · {report.scoring.formula}
          </footer>
        </main>

        <Sidebar
          activeSection={activeSection}
          onNavigate={navigate}
          score={report.score}
          onCheckSite={handleCheckSite}
          progress={progress}
          mobileOpen={mobileOpen}
          onCloseMobile={closeMobile}
        />
      </div>
    </div>
  );
}
