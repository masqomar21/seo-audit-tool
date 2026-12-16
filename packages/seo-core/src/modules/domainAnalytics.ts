import { lookup as dnsLookup, resolveMx, resolveTxt, resolveCname, resolve4, resolve6 } from 'node:dns/promises';
import { connect as tlsConnect, type PeerCertificate } from 'node:tls';
import type {
  AuditItem,
  DnsRecord,
  DomainAnalyticsData,
  EngineContext,
  ExternalAdapterResult,
  ModuleDefinition,
  SslInfo,
} from '../types.js';
import { getDomain, getSubdomain } from 'tldts';

/** Default DNS resolver used by the worker (injectable for tests). */
export async function resolveDnsRecords(
  hostname: string,
  recordTypes: string[],
): Promise<{ records: DnsRecord[]; resolved: boolean; error?: string }> {
  const records: DnsRecord[] = [];
  const errors: string[] = [];

  const handlers: Record<string, () => Promise<DnsRecord[]>> = {
    A: async () => (await resolve4(hostname)).map((value) => ({ type: 'A', value })),
    AAAA: async () => (await resolve6(hostname)).map((value) => ({ type: 'AAAA', value })),
    CNAME: async () => (await resolveCname(hostname)).map((value) => ({ type: 'CNAME', value })),
    MX: async () => (await resolveMx(hostname)).map((r) => ({ type: 'MX', value: `${r.exchange} (priority ${r.priority})` })),
    TXT: async () => (await resolveTxt(hostname)).map((chunks) => ({ type: 'TXT', value: chunks.join('') })),
  };

  await Promise.all(
    recordTypes.map(async (type) => {
      const handler = handlers[type.toUpperCase()];
      if (!handler) return;
      try {
        const found = await handler();
        records.push(...found);
      } catch (err) {
        const code = (err as NodeJS.ErrnoException).code;
        // ENODATA/ENOTFOUND for an optional record type is not an error.
        if (code !== 'ENODATA' && code !== 'ENOTFOUND' && code !== 'ENOTIMP') {
          errors.push(`${type}: ${code ?? (err as Error).message}`);
        }
      }
    }),
  );

  return {
    records,
    resolved: records.length > 0,
    error: records.length === 0 ? errors.join('; ') || 'No DNS records found' : undefined,
  };
}

/** node:tls certificate fields may be string | string[]; take the first value. */
function pickCertString(value: string | string[] | undefined): string | null {
  if (Array.isArray(value)) return value[0] ?? null;
  return value ?? null;
}

/** Default TLS inspector: connects and reads the peer certificate. */
export async function inspectSsl(hostname: string, port = 443, timeoutMs = 8000): Promise<SslInfo> {
  return new Promise((resolve) => {
    let settled = false;
    const done = (info: SslInfo) => {
      if (settled) return;
      settled = true;
      try { socket.destroy(); } catch { /* ignore */ }
      resolve(info);
    };

    const socket = tlsConnect(
      {
        host: hostname,
        port,
        servername: hostname,
        timeout: timeoutMs,
        rejectUnauthorized: false, // we inspect even invalid certs, and report validity
      },
      () => {
        try {
          const cert = socket.getPeerCertificate(true) as PeerCertificate | undefined;
          const authorized = socket.authorized;
          const protocol = socket.getProtocol();
          if (!cert || !cert.valid_to) {
            done({ valid: false, issuer: null, subject: null, validFrom: null, validTo: null, daysRemaining: null, protocol, error: 'No peer certificate' });
            return;
          }
          const validTo = new Date(cert.valid_to);
          const validFrom = new Date(cert.valid_from);
          const daysRemaining = Math.floor((validTo.getTime() - Date.now()) / 86400000);
          const issuer = pickCertString(cert.issuer?.O) ?? pickCertString(cert.issuer?.CN) ?? null;
          const subject = pickCertString(cert.subject?.CN) ?? null;
          done({
            valid: authorized && daysRemaining >= 0,
            issuer,
            subject,
            validFrom: validFrom.toISOString(),
            validTo: validTo.toISOString(),
            daysRemaining,
            protocol,
            error: authorized ? undefined : (socket.authorizationError ? String(socket.authorizationError) : 'Certificate not trusted'),
          });
        } catch (err) {
          done({ valid: false, issuer: null, subject: null, validFrom: null, validTo: null, daysRemaining: null, protocol: null, error: (err as Error).message });
        }
      },
    );

    socket.on('error', (err) => {
      done({ valid: false, issuer: null, subject: null, validFrom: null, validTo: null, daysRemaining: null, protocol: null, error: err.message });
    });
    socket.on('timeout', () => {
      done({ valid: false, issuer: null, subject: null, validFrom: null, validTo: null, daysRemaining: null, protocol: null, error: 'TLS connection timed out' });
    });
  });
}

/** Generic external API adapter: returns not_configured when env keys are absent. */
export function makeExternalAdapter(options: {
  envKey: string;
  endpointEnv: string;
  fallbackEndpoint?: string;
  label: string;
  buildUrl?: (endpoint: string, domain: string, apiKey: string) => string;
}): (domain: string, env: Record<string, string | undefined>) => Promise<ExternalAdapterResult> {
  return async (domain, env) => {
    const apiKey = env[options.envKey];
    const endpoint = env[options.endpointEnv] || options.fallbackEndpoint;
    if (!apiKey || !endpoint) {
      return {
        status: 'not_configured',
        data: null,
        message: `${options.label} API is not configured (set ${options.envKey} and ${options.endpointEnv}).`,
      };
    }
    try {
      const url = options.buildUrl
        ? options.buildUrl(endpoint, domain, apiKey)
        : `${endpoint}${endpoint.includes('?') ? '&' : '?'}domain=${encodeURIComponent(domain)}&apikey=${encodeURIComponent(apiKey)}`;
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 12000);
      const res = await fetch(url, { signal: controller.signal, headers: { Accept: 'application/json' } });
      clearTimeout(timer);
      if (!res.ok) {
        return { status: 'error', data: null, message: `${options.label} API returned HTTP ${res.status}.` };
      }
      const json = (await res.json()) as Record<string, unknown>;
      return { status: 'live_api', data: json, message: `${options.label} data retrieved from external API.` };
    } catch (err) {
      return { status: 'error', data: null, message: `${options.label} API request failed: ${err instanceof Error ? err.message : 'unknown error'}` };
    }
  };
}

export const domainAnalyticsModule: ModuleDefinition<DomainAnalyticsData> = {
  id: 'domainAnalytics',
  title: 'Domain Analytics',
  scored: false,
  async run(ctx) {
    const { rules, domain, env, finalUrl } = ctx;
    const cfg = rules.domainAnalytics;
    const items: AuditItem[] = [];

    const registrableDomain = getDomain(domain);
    const sub = getSubdomain(domain);
    const isSubdomain = Boolean(sub && sub.length > 0);

    /* ── DNS ── */
    ctx.progress('domainAnalytics', 0.15, 'Resolving DNS records');
    let dns: DomainAnalyticsData['dns'];
    try {
      dns = ctx.deps.dns
        ? await ctx.deps.dns(domain, cfg.dnsRecordTypes)
        : await resolveDnsRecords(domain, cfg.dnsRecordTypes);
    } catch (err) {
      dns = { records: [], resolved: false, error: err instanceof Error ? err.message : 'DNS lookup failed' };
    }

    const hasA = dns.records.some((r) => r.type === 'A');
    const hasAAAA = dns.records.some((r) => r.type === 'AAAA');
    items.push({
      id: 'domain.dns',
      label: 'DNS records',
      status: dns.resolved ? 'pass' : 'error',
      weight: 2,
      message: dns.resolved
        ? `${dns.records.length} record(s) resolved: ${[...new Set(dns.records.map((r) => r.type))].join(', ')}.`
        : `DNS resolution failed${dns.error ? `: ${dns.error}` : ''}.`,
      details: { records: dns.records, hasA, hasAAAA, resolved: dns.resolved },
      recommendation: 'Verify A/AAAA records point to your hosting and that CNAME/MX/TXT (SPF/DMARC) records are correct.',
    });

    /* ── SSL ── */
    ctx.progress('domainAnalytics', 0.45, 'Inspecting TLS certificate');
    let ssl: SslInfo;
    try {
      ssl = ctx.deps.ssl
        ? await ctx.deps.ssl(domain, 443)
        : await inspectSsl(domain, 443);
    } catch (err) {
      ssl = { valid: false, issuer: null, subject: null, validFrom: null, validTo: null, daysRemaining: null, protocol: null, error: err instanceof Error ? err.message : 'TLS inspection failed' };
    }

    let sslStatus: AuditItem['status'] = 'pass';
    let sslMessage = `Valid certificate issued by ${ssl.issuer ?? 'unknown CA'}, ${ssl.daysRemaining ?? '?'} day(s) remaining.`;
    if (!ssl.valid) {
      sslStatus = 'error';
      sslMessage = `SSL/TLS certificate is invalid or untrusted${ssl.error ? `: ${ssl.error}` : ''}.`;
    } else if (ssl.daysRemaining !== null && ssl.daysRemaining <= cfg.sslErrorDays) {
      sslStatus = 'error';
      sslMessage = `SSL certificate has expired or expires today (${ssl.daysRemaining} day(s) remaining).`;
    } else if (ssl.daysRemaining !== null && ssl.daysRemaining <= cfg.sslWarnDays) {
      sslStatus = 'warning';
      sslMessage = `SSL certificate expires in ${ssl.daysRemaining} day(s) — renew soon.`;
    }
    items.push({
      id: 'domain.ssl',
      label: 'SSL/TLS certificate',
      status: sslStatus,
      weight: 3,
      message: sslMessage,
      details: ssl as unknown as Record<string, unknown>,
      recommendation: 'Use a trusted CA certificate, enable auto-renewal, and redirect HTTP to HTTPS.',
    });

    /* ── Subdomain structure ── */
    items.push({
      id: 'domain.structure',
      label: 'Domain structure',
      status: 'pass',
      weight: 1,
      message: isSubdomain
        ? `Auditing subdomain "${sub}" of registrable domain "${registrableDomain ?? domain}".`
        : `Auditing root domain "${registrableDomain ?? domain}".`,
      details: { domain, registrableDomain, subdomain: sub ?? null, isSubdomain, tld: getDomain(domain) ? domain.split('.').slice(-1)[0] : null },
      recommendation: 'Keep the canonical host consistent (www vs non-www) and avoid duplicating content across subdomains.',
    });

    /* ── External API adapters (WHOIS / DA / Traffic) ── */
    const whoisAdapter = ctx.deps.whois ?? makeExternalAdapter({ envKey: cfg.whois.envKey, endpointEnv: cfg.whois.endpointEnv, label: 'WHOIS' });
    const daAdapter = ctx.deps.domainAuthority ?? makeExternalAdapter({ envKey: cfg.domainAuthority.envKey, endpointEnv: cfg.domainAuthority.endpointEnv, label: 'Domain Authority' });
    const trafficAdapter = ctx.deps.traffic ?? makeExternalAdapter({ envKey: cfg.traffic.envKey, endpointEnv: cfg.traffic.endpointEnv, label: 'Traffic' });

    const target = registrableDomain ?? domain;
    const [whois, domainAuthority, traffic] = await Promise.all([
      whoisAdapter(target, env).catch((e: Error) => ({ status: 'error' as const, data: null, message: e.message })),
      daAdapter(target, env).catch((e: Error) => ({ status: 'error' as const, data: null, message: e.message })),
      trafficAdapter(target, env).catch((e: Error) => ({ status: 'error' as const, data: null, message: e.message })),
    ]);

    items.push({
      id: 'domain.whois',
      label: 'WHOIS / registration data',
      status: whois.status === 'live_api' ? 'pass' : whois.status === 'error' ? 'warning' : 'not_configured',
      weight: 1,
      message: whois.message,
      details: whois.data ?? { source: whois.status },
      recommendation: 'Configure a WHOIS API adapter to surface registrar, creation and expiry dates.',
    });
    items.push({
      id: 'domain.domainAuthority',
      label: 'Domain Authority / backlinks',
      status: domainAuthority.status === 'live_api' ? 'pass' : domainAuthority.status === 'error' ? 'warning' : 'not_configured',
      weight: 1,
      message: domainAuthority.message,
      details: domainAuthority.data ?? { source: domainAuthority.status },
      recommendation: 'Configure a Domain Authority API adapter (Moz, Ahrefs, SEMrush) for backlink metrics.',
    });
    items.push({
      id: 'domain.traffic',
      label: 'Organic traffic estimate',
      status: traffic.status === 'live_api' ? 'pass' : traffic.status === 'error' ? 'warning' : 'not_configured',
      weight: 1,
      message: traffic.message,
      details: traffic.data ?? { source: traffic.status },
      recommendation: 'Configure a traffic-estimate API adapter or connect Search Console for real traffic data.',
    });

    const data: DomainAnalyticsData = {
      domain,
      registrableDomain,
      subdomain: sub ?? null,
      isSubdomain,
      dns,
      ssl,
      external: { whois, domainAuthority, traffic },
    };

    // The module always performs live DNS + TLS inspection; external adapters
    // (WHOIS, Domain Authority, Traffic) are reported individually via
    // `data.external.*.status` and their own `not_configured` items.
    const configuredCount = [whois, domainAuthority, traffic].filter((a) => a.status === 'live_api').length;
    const measuredLocally = dns.resolved || ssl.valid || dns.records.length > 0;
    const dataStatus = configuredCount > 0 ? 'live_api' : measuredLocally ? 'live' : 'not_configured';

    return { data, items, dataStatus, score: null };
  },
};
