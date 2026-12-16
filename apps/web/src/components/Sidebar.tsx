'use client';

import { useEffect, useRef, useState } from 'react';
import clsx from 'clsx';
import { ArrowRight, Loader2, X } from 'lucide-react';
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
  const asideRef = useRef<HTMLElement>(null);

  // Close the mobile drawer when a navigation item is chosen
  const handleNav = (id: ModuleId) => {
    onNavigate(id);
    onCloseMobile();
  };

  useEffect(() => {
    if (!mobileOpen) return;
    const aside = asideRef.current;
    if (!aside) return;

    const getFocusables = () =>
      Array.from(
        aside.querySelectorAll<HTMLElement>(
          'a[href], button:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])',
        ),
      ).filter((el) => (el as HTMLElement & { checkVisibility?: () => boolean }).checkVisibility?.() ?? true);

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onCloseMobile();
        return;
      }
      // Focus trap: keep Tab inside the open drawer on small screens.
      if (e.key === 'Tab') {
        const focusables = getFocusables();
        if (focusables.length === 0) return;
        const first = focusables[0]!;
        const last = focusables[focusables.length - 1]!;
        const active = document.activeElement;
        const inside = active !== null && aside.contains(active);
        if (!inside) {
          e.preventDefault();
          (e.shiftKey ? last : first).focus();
        } else if (e.shiftKey && active === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && active === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };

    window.addEventListener('keydown', onKey);

    // Move focus into the drawer once it has become visible, and restore the
    // previously focused control when the drawer closes. The drawer slides in
    // via a visibility transition, so the first frame is still `hidden` — retry
    // once the transition has begun.
    const previouslyFocused = document.activeElement as HTMLElement | null;
    const focusFirst = () => {
      if (aside.contains(document.activeElement)) return;
      getFocusables()[0]?.focus();
    };
    const raf = requestAnimationFrame(focusFirst);
    const timer = window.setTimeout(focusFirst, 60);

    return () => {
      cancelAnimationFrame(raf);
      window.clearTimeout(timer);
      window.removeEventListener('keydown', onKey);
      previouslyFocused?.focus?.();
    };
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
          className="fixed inset-0 z-40 bg-ink/30 backdrop-blur-[1px] lg:hidden"
          onClick={onCloseMobile}
          aria-hidden
        />
      ) : null}

      <aside
        ref={asideRef}
        className={clsx(
          'no-print z-50 flex w-[280px] shrink-0 flex-col lg:order-1',
          'fixed inset-y-0 left-0 transform bg-surface transition-[transform,visibility] duration-200 lg:static lg:z-auto lg:translate-x-0 lg:bg-transparent',
          mobileOpen
            ? 'visible translate-x-0 shadow-2xl'
            : 'invisible -translate-x-full lg:visible lg:translate-x-0',
        )}
        role={mobileOpen ? 'dialog' : undefined}
        aria-modal={mobileOpen ? true : undefined}
        aria-label="Report navigation"
      >
        <div className="flex h-full flex-col overflow-hidden border-line bg-surface lg:sticky lg:top-6 lg:max-h-[calc(100vh-3rem)] lg:rounded-2xl lg:border lg:shadow-card">
          {/* Header */}
          <div className="flex items-center justify-between gap-2 border-b border-line-soft px-4 py-3.5">
            <h2 className="text-sm font-semibold tracking-tight text-ink">Report Navigation</h2>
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
              <button
                type="button"
                onClick={onCloseMobile}
                className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-line text-ink-2 hover:bg-sunken lg:hidden"
                aria-label="Close report navigation"
              >
                <X className="h-4 w-4" aria-hidden />
              </button>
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
                        'group flex w-full min-h-9 items-center gap-2 rounded-lg px-3 py-2 text-left text-sm transition-colors',
                        active
                          ? 'bg-accent-tint font-semibold text-accent-ink'
                          : 'text-ink-2 hover:bg-sunken hover:text-ink',
                      )}
                    >
                      {active ? <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-accent" aria-hidden /> : null}
                      <span className="flex-1 truncate">{item.label}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </nav>

          {/* Check another site */}
          <div className="border-t border-line-soft px-4 py-4">
            <h3 className="text-sm font-bold tracking-tight text-ink">Check Another Site</h3>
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
                className="w-full rounded-lg border border-line bg-surface px-3 py-2 text-base text-ink placeholder:text-ink-3 sm:text-sm focus:border-accent focus:ring-2 focus:ring-accent/25 focus:outline-none disabled:cursor-not-allowed disabled:bg-sunken"
              />
              <button
                type="submit"
                disabled={progress.active || !url.trim()}
                className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-accent px-3 py-2 text-sm font-semibold text-surface transition-colors hover:bg-accent-strong disabled:cursor-not-allowed disabled:opacity-60"
              >
                {progress.active ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin motion-pulse" aria-hidden />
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
                <div className="flex items-center justify-between text-xs font-medium text-ink-3">
                  <span className="truncate pr-2">
                    {progress.currentModule ? `Running ${progress.currentModule}` : 'Processing…'}
                  </span>
                  <span className="tabular-nums">{Math.round(progress.progress)}%</span>
                </div>
                <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-sunken">
                  <div
                    className="h-full w-full origin-left rounded-full bg-accent transition-transform duration-500 ease-out"
                    style={{ transform: `scaleX(${Math.max(0.02, progress.progress / 100)})` }}
                  />
                </div>
                {progress.message ? (
                  <p className="mt-1.5 line-clamp-2 text-xs text-ink-3">{progress.message}</p>
                ) : null}
              </div>
            ) : null}

            {progress.error ? (
              <p className="mt-2.5 rounded-lg bg-danger-tint px-2.5 py-2 text-xs leading-relaxed text-danger ring-1 ring-danger/30">
                {progress.error}
              </p>
            ) : null}
          </div>
        </div>
      </aside>
    </>
  );
}
