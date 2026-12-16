'use client';

import { useEffect, useState } from 'react';
import clsx from 'clsx';
import { ArrowRight, Loader2 } from 'lucide-react';
import { MODULE_MENU, scoreColor } from '@/lib/format';
import type { ModuleId } from '@/lib/format';

export interface CheckProgress {
  active: boolean;
  progress: number;
  message: string;
  currentModule: string | null;
  error: string | null;
}

export function Sidebar({
  activeSection,
  onNavigate,
  score,
  onCheckSite,
  progress,
  mobileOpen,
  onCloseMobile,
}: {
  activeSection: ModuleId;
  onNavigate: (id: ModuleId) => void;
  score: number | null;
  onCheckSite: (url: string) => void;
  progress: CheckProgress;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}) {
  const [url, setUrl] = useState('');
  const colors = scoreColor(score);

  // Close the mobile drawer when a navigation item is chosen
  const handleNav = (id: ModuleId) => {
    onNavigate(id);
    onCloseMobile();
  };

  useEffect(() => {
    if (!mobileOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCloseMobile();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [mobileOpen, onCloseMobile]);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!url.trim() || progress.active) return;
    onCheckSite(url.trim());
  };

  return (
    <>
      {/* Mobile backdrop */}
      {mobileOpen ? (
        <div
          className="fixed inset-0 z-40 bg-slate-900/30 backdrop-blur-[1px] lg:hidden"
          onClick={onCloseMobile}
          aria-hidden
        />
      ) : null}

      <aside
        className={clsx(
          'no-print z-50 flex w-[280px] shrink-0 flex-col',
          'fixed inset-y-0 left-0 transform bg-white transition-transform duration-200 lg:static lg:z-auto lg:translate-x-0 lg:bg-transparent',
          mobileOpen ? 'translate-x-0 shadow-2xl' : '-translate-x-full lg:translate-x-0',
        )}
        aria-label="Report navigation"
      >
        <div className="flex h-full flex-col overflow-hidden border-slate-200 bg-white lg:sticky lg:top-6 lg:max-h-[calc(100vh-3rem)] lg:rounded-2xl lg:border lg:shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
          {/* Header */}
          <div className="flex items-center justify-between gap-2 border-b border-slate-100 px-4 py-3.5">
            <h2 className="text-sm font-semibold tracking-tight text-slate-900">Report Navigation</h2>
            <div className="flex items-center gap-2">
              <span className={clsx('h-2 w-2 rounded-full', colors.dot)} aria-hidden />
              <span
                className={clsx(
                  'rounded-full px-2 py-0.5 text-xs font-semibold tabular-nums ring-1',
                  colors.bg,
                  colors.text,
                  colors.ring,
                )}
              >
                {score === null ? '—' : score}/100
              </span>
            </div>
          </div>

          {/* Menu */}
          <nav className="scroll-slim flex-1 overflow-y-auto px-2 py-2">
            <ul className="space-y-0.5">
              {MODULE_MENU.map((item) => {
                const active = activeSection === item.id;
                return (
                  <li key={item.id}>
                    <button
                      type="button"
                      onClick={() => handleNav(item.id)}
                      aria-current={active ? 'true' : undefined}
                      className={clsx(
                        'group flex w-full items-center gap-2 rounded-r-lg border-l-[3px] px-3 py-2 text-left text-sm transition-colors',
                        active
                          ? 'border-[#10B981] bg-emerald-50/60 font-semibold text-[#10B981]'
                          : 'border-transparent text-slate-600 hover:border-slate-200 hover:bg-slate-50 hover:text-slate-900',
                      )}
                    >
                      <span className="flex-1 truncate">{item.label}</span>
                      {active ? <span className="h-1.5 w-1.5 rounded-full bg-[#10B981]" aria-hidden /> : null}
                    </button>
                  </li>
                );
              })}
            </ul>
          </nav>

          {/* Check another site */}
          <div className="border-t border-slate-100 px-4 py-4">
            <h3 className="text-sm font-bold tracking-tight text-slate-900">Check Another Site</h3>
            <form onSubmit={submit} className="mt-2.5 space-y-2">
              <label htmlFor="sidebar-domain" className="sr-only">
                Domain or URL
              </label>
              <input
                id="sidebar-domain"
                type="text"
                inputMode="url"
                autoComplete="url"
                placeholder="example.com"
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                disabled={progress.active}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 placeholder:text-slate-400 focus:border-violet-400 focus:ring-2 focus:ring-violet-100 focus:outline-none disabled:cursor-not-allowed disabled:bg-slate-50"
              />
              <button
                type="submit"
                disabled={progress.active || !url.trim()}
                className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[#A78BFA] px-3 py-2 text-sm font-semibold text-white transition-colors hover:bg-[#8B5CF6] focus:ring-2 focus:ring-violet-300 focus:outline-none disabled:cursor-not-allowed disabled:opacity-60"
              >
                {progress.active ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
                    Auditing…
                  </>
                ) : (
                  <>
                    Check
                    <ArrowRight className="h-4 w-4" aria-hidden />
                  </>
                )}
              </button>
            </form>

            {progress.active ? (
              <div className="mt-3" role="status" aria-live="polite">
                <div className="flex items-center justify-between text-[11px] font-medium text-slate-500">
                  <span className="truncate pr-2">
                    {progress.currentModule ? `Running ${progress.currentModule}` : 'Processing…'}
                  </span>
                  <span className="tabular-nums">{Math.round(progress.progress)}%</span>
                </div>
                <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                  <div
                    className="h-full rounded-full bg-[#A78BFA] transition-[width] duration-500 ease-out"
                    style={{ width: `${Math.max(2, progress.progress)}%` }}
                  />
                </div>
                {progress.message ? (
                  <p className="mt-1.5 line-clamp-2 text-[11px] text-slate-500">{progress.message}</p>
                ) : null}
              </div>
            ) : null}

            {progress.error ? (
              <p className="mt-2.5 rounded-lg bg-rose-50 px-2.5 py-2 text-[11px] leading-relaxed text-rose-700 ring-1 ring-rose-200">
                {progress.error}
              </p>
            ) : null}
          </div>
        </div>
      </aside>
    </>
  );
}
