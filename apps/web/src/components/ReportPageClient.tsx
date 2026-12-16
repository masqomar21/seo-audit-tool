'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { AlertTriangle, ArrowLeft, Loader2, Search } from 'lucide-react';
import type { AuditReport } from '@/lib/format';
import { MODULE_MENU } from '@/lib/format';
import { fetchReport, subscribeToAudit, ApiRequestError } from '@/lib/api';
import { ReportView } from '@/components/ReportView';

type Phase =
  | { kind: 'loading' }
  | { kind: 'pending'; progress: number; message: string; currentModule: string | null; status: string }
  | { kind: 'failed'; message: string }
  | { kind: 'not-found' }
  | { kind: 'ready'; report: AuditReport };

export function ReportPageClient({ auditId }: { auditId: string }) {
  const router = useRouter();
  const [phase, setPhase] = useState<Phase>({ kind: 'loading' });
  const unsubscribeRef = useRef<(() => void) | null>(null);

  const loadReport = useCallback(async () => {
    try {
      const report = await fetchReport(auditId);
      if (report) {
        setPhase({ kind: 'ready', report });
        return true;
      }
      return false;
    } catch (err) {
      if (err instanceof ApiRequestError && err.status === 404) {
        setPhase({ kind: 'not-found' });
      } else {
        setPhase({ kind: 'failed', message: err instanceof Error ? err.message : 'Unable to load report' });
      }
      return true;
    }
  }, [auditId]);

  useEffect(() => {
    let cancelled = false;

    const start = async () => {
      const done = await loadReport();
      if (done || cancelled) return;

      // Not completed yet — subscribe to live progress.
      setPhase({ kind: 'pending', progress: 2, message: 'Connecting to audit worker…', currentModule: null, status: 'queued' });

      unsubscribeRef.current = subscribeToAudit(auditId, {
        onProgress: (snapshot) => {
          if (cancelled) return;
          setPhase({
            kind: 'pending',
            progress: snapshot.progress,
            message: snapshot.message || 'Audit in progress…',
            currentModule: snapshot.currentModule,
            status: snapshot.status,
          });
        },
        onComplete: async () => {
          if (cancelled) return;
          const loaded = await loadReport();
          if (!loaded && !cancelled) {
            setPhase({ kind: 'failed', message: 'Audit finished but the report could not be loaded.' });
          }
        },
        onFailed: (message) => {
          if (cancelled) return;
          setPhase({ kind: 'failed', message });
        },
      });
    };

    void start();
    return () => {
      cancelled = true;
      unsubscribeRef.current?.();
    };
  }, [auditId, loadReport]);

  if (phase.kind === 'ready') {
    return <ReportView initialReport={phase.report} />;
  }

  if (phase.kind === 'not-found') {
    return (
      <CenteredCard
        icon={<Search className="h-5 w-5" />}
        title="Audit not found"
        body="This audit id does not exist or has been pruned. Start a new audit from the homepage."
        action={
          <Link
            href="/"
            className="inline-flex items-center gap-2 rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-surface transition-colors hover:bg-accent-strong"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden />
            New audit
          </Link>
        }
      />
    );
  }

  if (phase.kind === 'failed') {
    return (
      <CenteredCard
        icon={<AlertTriangle className="h-5 w-5 text-danger" />}
        title="Audit failed"
        body={phase.message}
        action={
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => router.refresh()}
              className="inline-flex items-center gap-2 rounded-lg border border-line bg-surface px-4 py-2 text-sm font-medium text-ink-2 hover:bg-sunken"
            >
              Retry
            </button>
            <Link
              href="/"
              className="inline-flex items-center gap-2 rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-surface transition-colors hover:bg-accent-strong"
            >
              New audit
            </Link>
          </div>
        }
      />
    );
  }

  // Loading / pending
  const pending = phase.kind === 'pending' ? phase : null;
  return (
    <main className="flex min-h-screen items-center justify-center bg-canvas px-4 py-12">
      <div className="w-full max-w-lg rounded-2xl border border-line bg-surface p-6 shadow-card">
        <div className="flex items-center gap-3">
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-accent-tint text-accent ring-1 ring-accent/25">
            <Loader2 className="h-5 w-5 animate-spin motion-pulse" aria-hidden />
          </span>
          <div>
            <h1 className="text-base font-semibold tracking-tight text-ink">
              {pending ? 'Running SEO audit' : 'Loading report'}
            </h1>
            <p className="text-xs text-ink-3">
              {pending ? `Audit ${auditId.slice(0, 8)} · ${pending.status}` : 'Fetching the completed report…'}
            </p>
          </div>
        </div>

        {pending ? (
          <>
            <div className="mt-5">
              <div className="flex items-center justify-between text-xs font-medium text-ink-3" role="status" aria-live="polite">
                <span className="truncate pr-2">{pending.currentModule ? `Module: ${pending.currentModule}` : pending.message}</span>
                <span className="tabular-nums">{Math.round(pending.progress)}%</span>
              </div>
              <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-sunken">
                <div
                  className="h-full w-full origin-left rounded-full bg-accent transition-transform duration-500 ease-out"
                  style={{ transform: `scaleX(${Math.max(0.02, pending.progress / 100)})` }}
                />
              </div>
            </div>

            <ul className="mt-5 grid grid-cols-2 gap-1.5 text-xs">
              {MODULE_MENU.filter((m) => m.id !== 'summary').map((m) => {
                const current = pending.currentModule === m.id;
                return (
                  <li
                    key={m.id}
                    className={
                      current
                        ? 'flex items-center gap-1.5 rounded-lg bg-accent-tint px-2 py-1.5 font-medium text-accent-ink ring-1 ring-accent/25'
                        : 'flex items-center gap-1.5 rounded-lg bg-sunken px-2 py-1.5 text-ink-3'
                    }
                  >
                    <span className={current ? 'h-1.5 w-1.5 animate-pulse rounded-full bg-accent' : 'h-1.5 w-1.5 rounded-full bg-line'} />
                    <span className="truncate">{m.label}</span>
                  </li>
                );
              })}
            </ul>
          </>
        ) : (
          <div className="mt-5 h-2 w-full overflow-hidden rounded-full bg-sunken">
            <div className="h-full w-1/3 animate-pulse rounded-full bg-line" />
          </div>
        )}

        <p className="mt-5 text-xs leading-relaxed text-ink-3">
          Audits run asynchronously in a background worker (crawl, DNS/SSL, PageSpeed and headless accessibility scan).
          This page updates automatically via server-sent events and falls back to polling if the stream drops.
        </p>
      </div>
    </main>
  );
}

function CenteredCard({
  icon,
  title,
  body,
  action,
}: {
  icon: React.ReactNode;
  title: string;
  body: string;
  action?: React.ReactNode;
}) {
  return (
    <main className="flex min-h-screen items-center justify-center bg-canvas px-4 py-12">
      <div className="w-full max-w-md rounded-2xl border border-line bg-surface p-6 text-center shadow-card">
        <span className="mx-auto flex h-11 w-11 items-center justify-center rounded-xl bg-sunken text-ink-2 ring-1 ring-line">
          {icon}
        </span>
        <h1 className="mt-4 text-base font-semibold tracking-tight text-ink">{title}</h1>
        <p className="mt-1 text-sm leading-relaxed text-ink-3">{body}</p>
        {action ? <div className="mt-5 flex justify-center">{action}</div> : null}
      </div>
    </main>
  );
}
