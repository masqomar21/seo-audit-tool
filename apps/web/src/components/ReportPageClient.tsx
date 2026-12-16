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
            className="inline-flex items-center gap-2 rounded-lg bg-[#A78BFA] px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-[#8B5CF6]"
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
        icon={<AlertTriangle className="h-5 w-5 text-rose-500" />}
        title="Audit failed"
        body={phase.message}
        action={
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => router.refresh()}
              className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Retry
            </button>
            <Link
              href="/"
              className="inline-flex items-center gap-2 rounded-lg bg-[#A78BFA] px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-[#8B5CF6]"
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
    <div className="flex min-h-screen items-center justify-center bg-[#f6f7f9] px-4 py-12">
      <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-6 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
        <div className="flex items-center gap-3">
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-violet-50 text-violet-600 ring-1 ring-violet-200">
            <Loader2 className="h-5 w-5 animate-spin" aria-hidden />
          </span>
          <div>
            <h1 className="text-base font-semibold tracking-tight text-slate-900">
              {pending ? 'Running SEO audit' : 'Loading report'}
            </h1>
            <p className="text-xs text-slate-500">
              {pending ? `Audit ${auditId.slice(0, 8)} · ${pending.status}` : 'Fetching the completed report…'}
            </p>
          </div>
        </div>

        {pending ? (
          <>
            <div className="mt-5">
              <div className="flex items-center justify-between text-xs font-medium text-slate-500">
                <span className="truncate pr-2">{pending.currentModule ? `Module: ${pending.currentModule}` : pending.message}</span>
                <span className="tabular-nums">{Math.round(pending.progress)}%</span>
              </div>
              <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-slate-100">
                <div
                  className="h-full rounded-full bg-[#A78BFA] transition-[width] duration-500 ease-out"
                  style={{ width: `${Math.max(2, pending.progress)}%` }}
                />
              </div>
            </div>

            <ul className="mt-5 grid grid-cols-2 gap-1.5 text-[11px]">
              {MODULE_MENU.filter((m) => m.id !== 'summary').map((m) => {
                const current = pending.currentModule === m.id;
                return (
                  <li
                    key={m.id}
                    className={
                      current
                        ? 'flex items-center gap-1.5 rounded-lg bg-violet-50 px-2 py-1.5 font-medium text-violet-700 ring-1 ring-violet-200'
                        : 'flex items-center gap-1.5 rounded-lg bg-slate-50 px-2 py-1.5 text-slate-500'
                    }
                  >
                    <span className={current ? 'h-1.5 w-1.5 animate-pulse rounded-full bg-violet-500' : 'h-1.5 w-1.5 rounded-full bg-slate-300'} />
                    <span className="truncate">{m.label}</span>
                  </li>
                );
              })}
            </ul>
          </>
        ) : (
          <div className="mt-5 h-2 w-full overflow-hidden rounded-full bg-slate-100">
            <div className="h-full w-1/3 animate-pulse rounded-full bg-slate-300" />
          </div>
        )}

        <p className="mt-5 text-[11px] leading-relaxed text-slate-400">
          Audits run asynchronously in a background worker (crawl, DNS/SSL, PageSpeed and headless accessibility scan).
          This page updates automatically via server-sent events and falls back to polling if the stream drops.
        </p>
      </div>
    </div>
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
    <div className="flex min-h-screen items-center justify-center bg-[#f6f7f9] px-4 py-12">
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 text-center shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
        <span className="mx-auto flex h-11 w-11 items-center justify-center rounded-xl bg-slate-50 text-slate-600 ring-1 ring-slate-200">
          {icon}
        </span>
        <h1 className="mt-4 text-base font-semibold tracking-tight text-slate-900">{title}</h1>
        <p className="mt-1 text-sm leading-relaxed text-slate-500">{body}</p>
        {action ? <div className="mt-5 flex justify-center">{action}</div> : null}
      </div>
    </div>
  );
}
