'use client';

import { useMemo, useState } from 'react';
import { ChevronDown, ChevronRight, Search, SlidersHorizontal } from 'lucide-react';
import clsx from 'clsx';
import type { AuditItem, ItemStatus } from '@/lib/format';
import { STATUS_STYLE } from '@/lib/format';
import { EmptyState, StatusBadge } from '@/components/ui/primitives';

type FilterValue = 'all' | 'error' | 'warning' | 'pass' | 'not_configured';

const FILTERS: Array<{ value: FilterValue; label: string }> = [
  { value: 'all', label: 'All' },
  { value: 'error', label: 'Error' },
  { value: 'warning', label: 'Warning' },
  { value: 'pass', label: 'Pass' },
];

function matchesFilter(status: ItemStatus, filter: FilterValue): boolean {
  if (filter === 'all') return true;
  return status === filter;
}

function renderDetails(details: unknown): string {
  try {
    return JSON.stringify(details, null, 2);
  } catch {
    return String(details);
  }
}

/**
 * Interactive table of audit items with status filter tabs and quick search.
 * Clicking a row expands the evidence, recommendation and raw details.
 */
export function IssuesTable({
  items,
  searchable = true,
  filterable = true,
  emptyMessage = 'No checks in this module.',
  compact = false,
  label = 'Audit checks',
}: {
  items: AuditItem[];
  searchable?: boolean;
  filterable?: boolean;
  emptyMessage?: string;
  compact?: boolean;
  /** Accessible name for this table's scroll region; must be unique per page. */
  label?: string;
}) {
  const [filter, setFilter] = useState<FilterValue>('all');
  const [search, setSearch] = useState('');
  const [expanded, setExpanded] = useState<Set<string>>(new Set());

  const counts = useMemo(() => {
    const c: Record<FilterValue, number> = { all: items.length, error: 0, warning: 0, pass: 0, not_configured: 0 };
    for (const item of items) c[item.status]++;
    return c;
  }, [items]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((item) => {
      if (!matchesFilter(item.status, filter)) return false;
      if (!q) return true;
      return (
        item.label.toLowerCase().includes(q) ||
        item.message.toLowerCase().includes(q) ||
        (item.recommendation ?? '').toLowerCase().includes(q) ||
        item.id.toLowerCase().includes(q)
      );
    });
  }, [items, filter, search]);

  const toggle = (id: string) => {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  return (
    <div>
      {(filterable || searchable) && (
        <div className="mb-3 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          {filterable ? (
            <div className="flex flex-wrap items-center gap-1.5">
              <SlidersHorizontal className="mr-1 h-3.5 w-3.5 text-ink-3" aria-hidden />
              {FILTERS.map((f) => {
                const active = filter === f.value;
                const count = counts[f.value];
                return (
                  <button
                    key={f.value}
                    type="button"
                    onClick={() => setFilter(f.value)}
                    className={clsx(
                      'inline-flex min-h-8 items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium transition-colors',
                      active
                        ? 'bg-ink text-surface'
                        : 'bg-sunken text-ink-2 hover:bg-line',
                    )}
                    aria-pressed={active}
                  >
                    {f.label}
                    <span
                      className={clsx(
                        'rounded-full px-1.5 text-[11px] tabular-nums',
                        active ? 'bg-surface/20 text-surface' : 'bg-surface text-ink-3',
                      )}
                    >
                      {count}
                    </span>
                  </button>
                );
              })}
            </div>
          ) : (
            <span />
          )}
          {searchable ? (
            <div className="relative w-full sm:w-64">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-ink-3" aria-hidden />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search checks…"
                aria-label="Search checks"
                className="w-full rounded-lg border border-line bg-surface py-1.5 pr-2.5 pl-8 text-base text-ink-2 placeholder:text-ink-3 sm:text-sm focus:border-accent focus:ring-2 focus:ring-accent/25 focus:outline-none"
              />
            </div>
          ) : null}
        </div>
      )}

      {filtered.length === 0 ? (
        <EmptyState message={items.length === 0 ? emptyMessage : 'No checks match the current filter.'} />
      ) : (
        <div
          className="scroll-slim overflow-x-auto"
          tabIndex={0}
          role="region"
          aria-label={label}
        >
          <table className="w-full border-collapse text-left text-sm md:min-w-[520px]">
            <thead>
              <tr className="border-b border-line bg-sunken/80 text-[11px] font-semibold tracking-wide text-ink-3 uppercase">
                <th scope="col" className="w-8 px-2 py-2.5">
                  <span className="sr-only">Expand</span>
                </th>
                <th scope="col" className="px-3 py-2.5">Check</th>
                <th scope="col" className="hidden px-3 py-2.5 md:table-cell">Finding</th>
                <th scope="col" className="w-32 px-3 py-2.5 text-right">Status</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((item) => {
                const isOpen = expanded.has(item.id);
                return (
                  <ItemRows
                    key={item.id}
                    item={item}
                    isOpen={isOpen}
                    onToggle={() => toggle(item.id)}
                    compact={compact}
                  />
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function ItemRows({
  item,
  isOpen,
  onToggle,
  compact,
}: {
  item: AuditItem;
  isOpen: boolean;
  onToggle: () => void;
  compact: boolean;
}) {
  const hasDetail = Boolean(item.recommendation || item.details || item.evidence);
  const detailId = `check-detail-${item.id.replace(/[^a-zA-Z0-9_-]/g, '-')}`;
  return (
    <>
      <tr
        onClick={hasDetail ? onToggle : undefined}
        className={clsx(
          'border-b border-line-soft align-top transition-colors last:border-b-0',
          hasDetail && 'cursor-pointer hover:bg-sunken/70',
          isOpen && 'bg-sunken/70',
        )}
      >
        <td className="px-2 py-3 text-ink-3">
          {hasDetail ? (
            isOpen ? (
              <ChevronDown className="h-4 w-4" aria-hidden />
            ) : (
              <ChevronRight className="h-4 w-4" aria-hidden />
            )
          ) : (
            <span className={clsx('ml-1.5 block h-1.5 w-1.5 rounded-full', STATUS_STYLE[item.status].dot)} />
          )}
        </td>
        <td className="px-3 py-3">
          {hasDetail ? (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onToggle();
              }}
              aria-expanded={isOpen}
              aria-controls={detailId}
              className="flex min-h-6 w-full items-center rounded-md text-left font-medium text-ink hover:text-ink"
            >
              {item.label}
            </button>
          ) : (
            <div className="font-medium text-ink">{item.label}</div>
          )}
          {compact ? (
            <div className="mt-0.5 line-clamp-2 text-xs text-ink-3">{item.message}</div>
          ) : (
            <div className="mt-0.5 hidden text-xs text-ink-3 lg:block">{item.id}</div>
          )}
        </td>
        <td className="hidden max-w-md px-3 py-3 text-ink-2 md:table-cell">
          <p className="line-clamp-2 text-[13px] leading-relaxed">{item.message}</p>
        </td>
        <td className="px-3 py-3 text-right">
          <StatusBadge status={item.status} />
        </td>
      </tr>
      {isOpen ? (
        <tr className="border-b border-line-soft bg-sunken/40 last:border-b-0">
          <td colSpan={4} className="px-4 py-3 sm:px-5">
            <div id={detailId} className="space-y-3 text-sm">
              <div>
                <div className="text-[11px] font-semibold tracking-wide text-ink-3 uppercase">Finding</div>
                <p className="mt-1 leading-relaxed text-ink-2">{item.message}</p>
              </div>
              {item.recommendation ? (
                <div className="rounded-lg border border-success/30 bg-success-tint/60 px-3 py-2.5">
                  <div className="text-[11px] font-semibold tracking-wide text-success uppercase">How to fix</div>
                  <p className="mt-1 leading-relaxed text-success">{item.recommendation}</p>
                </div>
              ) : null}
              {item.evidence ? (
                <div>
                  <div className="text-[11px] font-semibold tracking-wide text-ink-3 uppercase">Evidence</div>
                  <code className="mt-1 block overflow-x-auto rounded-lg bg-ink px-3 py-2 text-xs text-surface">
                    {item.evidence}
                  </code>
                </div>
              ) : null}
              {item.details ? (
                <details className="group">
                  <summary className="cursor-pointer text-xs font-medium text-ink-3 hover:text-ink-2">
                    Raw details (JSON)
                  </summary>
                  <pre className="scroll-slim mt-2 max-h-72 overflow-auto rounded-lg bg-ink px-3 py-2.5 text-xs leading-relaxed text-surface">
                    {renderDetails(item.details)}
                  </pre>
                </details>
              ) : null}
            </div>
          </td>
        </tr>
      ) : null}
    </>
  );
}
