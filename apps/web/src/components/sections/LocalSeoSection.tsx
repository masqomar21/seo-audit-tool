'use client';

import { MapPin, Phone, Building2, Languages, Code2, CheckCircle2, Circle } from 'lucide-react';
import clsx from 'clsx';
import type { AuditReport } from '@/lib/format';
import { Card, SectionHeader, DataSourceBadge, Pill } from '@/components/ui/primitives';
import { IssuesTable } from '@/components/ui/IssuesTable';

export function LocalSeoSection({ report }: { report: AuditReport }) {
  const mod = report.modules.localSeo;
  const data = mod.data;

  return (
    <Card id="section-localSeo">
      <SectionHeader
        title="Local SEO"
        subtitle="LocalBusiness/Organization schema, NAP consistency, hreflang and contact signals"
        icon={<MapPin className="h-4.5 w-4.5" />}
        right={<DataSourceBadge status={mod.dataStatus} />}
      />
      <div className="space-y-5 p-5 sm:p-6">
        <div className="grid gap-4 lg:grid-cols-2">
          {/* NAP schema */}
          <div className="rounded-xl border border-slate-200 p-4">
            <div className="mb-2.5 flex items-center gap-2">
              <Building2 className="h-3.5 w-3.5 text-slate-400" aria-hidden />
              <span className="text-[11px] font-semibold tracking-wide text-slate-500 uppercase">Structured NAP data</span>
            </div>
            {data?.businessEntities.length ? (
              <ul className="space-y-2.5">
                {data.businessEntities.slice(0, 3).map((e, i) => (
                  <li key={i} className="rounded-lg border border-slate-100 bg-slate-50/50 px-3 py-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-slate-800">{e.type}</span>
                      <span className={clsx('text-[11px] font-semibold', e.completeness >= 80 ? 'text-emerald-600' : 'text-amber-600')}>
                        {e.completeness}% complete
                      </span>
                    </div>
                    <dl className="mt-1.5 space-y-1 text-[11px]">
                      <NapRow label="Name" value={e.nap.name} />
                      <NapRow label="Telephone" value={e.nap.telephone} />
                      <NapRow label="Address" value={e.nap.address} />
                      <NapRow
                        label="Geo"
                        value={e.nap.geo ? `${e.nap.geo.latitude ?? '?'}, ${e.nap.geo.longitude ?? '?'}` : null}
                      />
                      <NapRow label="Hours" value={e.nap.openingHours?.join('; ') ?? null} />
                    </dl>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-slate-500">
                No LocalBusiness or Organization JSON-LD found.
                {data?.jsonLd.length ? ` Found: ${[...new Set(data.jsonLd.flatMap((j) => j.types))].join(', ')}.` : ''}
              </p>
            )}
          </div>

          {/* In-page NAP + hreflang */}
          <div className="space-y-4">
            <div className="rounded-xl border border-slate-200 p-4">
              <div className="mb-2 flex items-center gap-2">
                <Phone className="h-3.5 w-3.5 text-slate-400" aria-hidden />
                <span className="text-[11px] font-semibold tracking-wide text-slate-500 uppercase">Contact signals in page content</span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                <Pill className={data?.napFoundInPage.hasPhone ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-500'}>
                  phone {data?.napFoundInPage.hasPhone ? 'found' : 'missing'}
                </Pill>
                <Pill className={data?.napFoundInPage.hasAddress ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-500'}>
                  address {data?.napFoundInPage.hasAddress ? 'found' : 'missing'}
                </Pill>
                <Pill className="bg-slate-100 text-slate-600">{data?.contactLinks.mailto.length ?? 0} mailto</Pill>
                <Pill className="bg-slate-100 text-slate-600">{data?.contactLinks.tel.length ?? 0} tel</Pill>
              </div>
              {data?.napFoundInPage.phone.length ? (
                <p className="mt-2 font-mono text-[11px] text-slate-600">{data.napFoundInPage.phone.slice(0, 3).join(' · ')}</p>
              ) : null}
            </div>

            <div className="rounded-xl border border-slate-200 p-4">
              <div className="mb-2 flex items-center gap-2">
                <Languages className="h-3.5 w-3.5 text-slate-400" aria-hidden />
                <span className="text-[11px] font-semibold tracking-wide text-slate-500 uppercase">hreflang</span>
                <Pill className="ml-auto bg-slate-100 text-slate-600">{data?.hreflang.count ?? 0} tag(s)</Pill>
              </div>
              {data?.hreflang.tags.length ? (
                <ul className="space-y-1 text-[11px]">
                  {data.hreflang.tags.slice(0, 6).map((t, i) => (
                    <li key={i} className="flex items-center gap-2">
                      <span className="w-16 shrink-0 rounded bg-slate-100 px-1.5 py-0.5 text-center font-mono font-semibold text-slate-600">
                        {t.hreflang}
                      </span>
                      <span className="truncate font-mono text-slate-500">{t.href}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-xs text-slate-500">No hreflang tags (single-language site).</p>
              )}
            </div>
          </div>
        </div>

        {/* JSON-LD inventory */}
        {data?.jsonLd.length ? (
          <div className="rounded-xl border border-slate-200 p-4">
            <div className="mb-2 flex items-center gap-2">
              <Code2 className="h-3.5 w-3.5 text-slate-400" aria-hidden />
              <span className="text-[11px] font-semibold tracking-wide text-slate-500 uppercase">JSON-LD blocks</span>
            </div>
            <ul className="space-y-1 text-xs">
              {data.jsonLd.map((j) => (
                <li key={j.index} className="flex items-center gap-2">
                  {j.valid ? (
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-500" aria-hidden />
                  ) : (
                    <Circle className="h-3.5 w-3.5 shrink-0 text-rose-500" aria-hidden />
                  )}
                  <span className="font-mono text-[11px] text-slate-600">
                    {j.valid ? j.types.join(', ') || '(no @type)' : `invalid: ${j.error}`}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        ) : null}

        <IssuesTable items={mod.items} />
      </div>
    </Card>
  );
}

function NapRow({ label, value }: { label: string; value: string | null | undefined }) {
  return (
    <div className="flex items-start gap-2">
      <dt className="w-20 shrink-0 text-slate-400">{label}</dt>
      <dd className={clsx('min-w-0 flex-1 break-words', value ? 'text-slate-700' : 'text-slate-400')}>{value ?? '—'}</dd>
    </div>
  );
}
