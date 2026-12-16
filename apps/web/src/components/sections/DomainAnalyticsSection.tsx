'use client';

import { memo } from 'react';
import { Globe2, Server, ShieldCheck, Network, Database, BarChart3, MapPin } from 'lucide-react';
import clsx from 'clsx';
import type { AuditReport } from '@/lib/format';
import { formatDate } from '@/lib/format';
import { Card, SectionHeader, DataSourceBadge, Pill } from '@/components/ui/primitives';
import { IssuesTable } from '@/components/ui/IssuesTable';

function DomainAnalyticsSectionBase({ report }: { report: AuditReport }) {
  const mod = report.modules.domainAnalytics;
  const data = mod.data;
  const ssl = data?.ssl;

  return (
    <Card id="section-domainAnalytics">
      <SectionHeader
        title="Domain Analytics"
        subtitle="DNS records, TLS certificate, domain structure and external API adapters"
        icon={<Globe2 className="h-4.5 w-4.5" />}
        right={<DataSourceBadge status={mod.dataStatus} />}
      />
      <div className="space-y-5 p-5 sm:p-6">
        {/* Domain facts */}
        <div className="grid gap-3 sm:grid-cols-3">
          <div className="rounded-lg bg-sunken/50 px-3.5 py-2.5">
            <div className="text-[11px] font-medium tracking-wide text-ink-3 uppercase">Domain</div>
            <div className="mt-0.5 truncate font-mono text-sm font-semibold text-ink">{data?.domain ?? report.domain}</div>
          </div>
          <div className="rounded-lg bg-sunken/50 px-3.5 py-2.5">
            <div className="text-[11px] font-medium tracking-wide text-ink-3 uppercase">Registrable domain</div>
            <div className="mt-0.5 truncate font-mono text-sm font-semibold text-ink">{data?.registrableDomain ?? '—'}</div>
          </div>
          <div className="rounded-lg bg-sunken/50 px-3.5 py-2.5">
            <div className="text-[11px] font-medium tracking-wide text-ink-3 uppercase">Subdomain</div>
            <div className="mt-0.5 truncate font-mono text-sm font-semibold text-ink">
              {data?.isSubdomain ? data.subdomain : 'root'}
            </div>
          </div>
        </div>

        <div className="grid gap-4 lg:grid-cols-2">
          {/* DNS */}
          <div className="rounded-lg bg-sunken/50 p-4">
            <div className="mb-2.5 flex items-center gap-2">
              <Network className="h-3.5 w-3.5 text-ink-3" aria-hidden />
              <span className="text-[11px] font-semibold tracking-wide text-ink-3 uppercase">DNS records</span>
              <Pill className="ml-auto bg-sunken text-ink-2">{data?.dns.records.length ?? 0}</Pill>
            </div>
            {data?.dns.records.length ? (
              <div
                className="scroll-slim max-h-52 overflow-y-auto"
                tabIndex={0}
                role="region"
                aria-label="DNS records"
              >
                <ul className="space-y-1.5 text-xs">
                  {data.dns.records.map((r, i) => (
                    <li key={i} className="flex items-start gap-2">
                      <span className="w-12 shrink-0 rounded bg-sunken px-1.5 py-0.5 text-center font-mono text-xs font-bold text-ink-2">
                        {r.type}
                      </span>
                      <span className="break-all font-mono text-xs text-ink-2">{r.value}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ) : (
              <p className="text-sm text-ink-3">{data?.dns.error ?? 'No DNS records resolved.'}</p>
            )}
          </div>

          {/* SSL */}
          <div className="rounded-lg bg-sunken/50 p-4">
            <div className="mb-2.5 flex items-center gap-2">
              <ShieldCheck className="h-3.5 w-3.5 text-ink-3" aria-hidden />
              <span className="text-[11px] font-semibold tracking-wide text-ink-3 uppercase">SSL / TLS certificate</span>
              <Pill
                className={clsx(
                  'ml-auto',
                  ssl?.valid ? 'bg-success-tint text-success' : 'bg-danger-tint text-danger',
                )}
              >
                {ssl?.valid ? 'valid' : 'invalid'}
              </Pill>
            </div>
            <dl className="space-y-1.5 text-xs">
              <Row label="Issuer" value={ssl?.issuer ?? '—'} />
              <Row label="Subject" value={ssl?.subject ?? '—'} />
              <Row label="Valid from" value={ssl?.validFrom ? formatDate(ssl.validFrom) : '—'} />
              <Row label="Valid to" value={ssl?.validTo ? formatDate(ssl.validTo) : '—'} />
              <Row
                label="Days remaining"
                value={ssl?.daysRemaining !== null && ssl?.daysRemaining !== undefined ? `${ssl.daysRemaining} days` : '—'}
                tone={ssl?.daysRemaining !== null && ssl?.daysRemaining !== undefined ? (ssl.daysRemaining <= 14 ? 'warn' : 'ok') : undefined}
              />
              <Row label="Protocol" value={ssl?.protocol ?? '—'} />
            </dl>
          </div>
        </div>

        {/* External adapters */}
        <div className="grid gap-4 sm:grid-cols-3">
          <AdapterCard
            icon={<Database className="h-3.5 w-3.5" />}
            title="WHOIS"
            status={data?.external.whois.status ?? 'not_configured'}
            message={data?.external.whois.message ?? ''}
          />
          <AdapterCard
            icon={<BarChart3 className="h-3.5 w-3.5" />}
            title="Domain Authority"
            status={data?.external.domainAuthority.status ?? 'not_configured'}
            message={data?.external.domainAuthority.message ?? ''}
          />
          <AdapterCard
            icon={<MapPin className="h-3.5 w-3.5" />}
            title="Traffic estimate"
            status={data?.external.traffic.status ?? 'not_configured'}
            message={data?.external.traffic.message ?? ''}
          />
        </div>

        <p className="flex items-start gap-2 rounded-lg bg-sunken px-3 py-2 text-xs leading-relaxed text-ink-3 [overflow-wrap:anywhere]">
          <Server className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
          Domain Analytics is an informational module and does not contribute to the overall score. External
          adapters report <code className="mx-1 font-mono">not_configured</code> when their API keys are absent.
        </p>

        <IssuesTable items={mod.items} label="Domain analytics checks" />
      </div>
    </Card>
  );
}

function Row({ label, value, tone }: { label: string; value: string; tone?: 'ok' | 'warn' }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <dt className="text-ink-3">{label}</dt>
      <dd
        className={clsx(
          'truncate text-right font-medium',
          tone === 'ok' ? 'text-success' : tone === 'warn' ? 'text-warn' : 'text-ink',
        )}
      >
        {value}
      </dd>
    </div>
  );
}

function AdapterCard({
  icon,
  title,
  status,
  message,
}: {
  icon: React.ReactNode;
  title: string;
  status: 'live_api' | 'not_configured' | 'error' | 'live' | 'baseline_fallback';
  message: string;
}) {
  return (
    <div className="rounded-lg bg-sunken/50 p-3.5">
      <div className="flex items-center gap-2">
        {icon}
        <span className="text-xs font-semibold text-ink">{title}</span>
        <DataSourceBadge status={status} className="ml-auto" />
      </div>
      <p className="mt-2 text-xs leading-relaxed text-ink-3">{message}</p>
    </div>
  );
}

export const DomainAnalyticsSection = memo(DomainAnalyticsSectionBase);
