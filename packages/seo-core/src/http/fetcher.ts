import { request as httpRequest, type IncomingMessage, type RequestOptions } from 'node:http';
import { request as httpsRequest } from 'node:https';
import { lookup as dnsLookup } from 'node:dns';
import { isIP } from 'node:net';
import { isPrivateIp, validateTargetUrl, type SsrfOptions } from '../security/url.js';
import type { FetchResult, RedirectHop } from '../types.js';

export interface FetchOptions {
  userAgent: string;
  acceptLanguage: string;
  timeoutMs: number;
  maxRedirects: number;
  maxBytes: number;
  ssrf: SsrfOptions;
  method?: 'GET' | 'HEAD';
  headers?: Record<string, string>;
  /** Read body for these content types only (default: html/xml/text) */
  acceptBody?: boolean;
  /** Max redirect hops tracked; further redirects abort */
  signal?: AbortSignal;
}

export class SsrfBlockedError extends Error {
  readonly code = 'SSRF_BLOCKED';
  constructor(message: string) {
    super(message);
    this.name = 'SsrfBlockedError';
  }
}

const DEFAULT_HEADERS = {
  Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
  'Accept-Encoding': 'gzip, deflate, br',
};

/** Resolve a hostname to all IPs and validate each one against the SSRF policy. */
export async function resolveAndValidateHost(hostname: string, ssrf: SsrfOptions): Promise<string[]> {
  const literal = isIP(hostname.replace(/^\[|\]$/g, ''));
  if (literal) {
    const ip = hostname.replace(/^\[|\]$/g, '');
    if (!ssrf.allowInternalTargets && isPrivateIp(ip, ssrf.blockedCidrs)) {
      throw new SsrfBlockedError(`Target IP ${ip} is private/internal and blocked`);
    }
    return [ip];
  }

  const addresses = await new Promise<string[]>((resolve, reject) => {
    dnsLookup(hostname, { all: true, verbatim: true }, (err, addrs) => {
      if (err) reject(err);
      else resolve(addrs.map((a) => a.address));
    });
  }).catch((err: NodeJS.ErrnoException) => {
    throw new Error(`DNS resolution failed for ${hostname}: ${err.code ?? err.message}`);
  });

  if (addresses.length === 0) throw new Error(`DNS resolution returned no addresses for ${hostname}`);

  if (!ssrf.allowInternalTargets) {
    for (const ip of addresses) {
      if (isPrivateIp(ip, ssrf.blockedCidrs)) {
        throw new SsrfBlockedError(`Hostname ${hostname} resolves to private/internal IP ${ip} — blocked by SSRF policy`);
      }
    }
  }
  return addresses;
}

interface RawResponse {
  status: number;
  headers: Record<string, string>;
  body: Buffer | null;
  bytes: number;
  truncated: boolean;
  location: string | null;
  httpVersion: string;
}

/** Single HTTP request with SSRF-safe DNS lookup and size/time limits. */
export function rawRequest(urlString: string, options: FetchOptions, resolvedIps?: string[]): Promise<RawResponse> {
  return new Promise((resolve, reject) => {
    let url: URL;
    try {
      url = new URL(urlString);
    } catch {
      reject(new Error('Invalid URL'));
      return;
    }

    const isHttps = url.protocol === 'https:';
    const reqOptions: RequestOptions = {
      protocol: url.protocol,
      hostname: url.hostname,
      port: url.port || (isHttps ? 443 : 80),
      path: `${url.pathname}${url.search}`,
      method: options.method ?? 'GET',
      headers: {
        ...DEFAULT_HEADERS,
        'User-Agent': options.userAgent,
        'Accept-Language': options.acceptLanguage,
        ...options.headers,
      },
      timeout: options.timeoutMs,
      // Custom lookup pins the already-validated IP set (prevents DNS rebinding)
      lookup: resolvedIps && resolvedIps.length > 0
        ? ((hostname: string, opts: unknown, cb: (err: NodeJS.ErrnoException | null, address: string, family: number) => void) => {
            const ip = resolvedIps[0]!;
            if (typeof opts === 'object' && opts !== null && (opts as { all?: boolean }).all) {
              (cb as unknown as (err: null, addresses: Array<{ address: string; family: number }>) => void)(
                null,
                resolvedIps.map((a) => ({ address: a, family: isIP(a) === 6 ? 6 : 4 })),
              );
            } else {
              cb(null, ip, isIP(ip) === 6 ? 6 : 4);
            }
          }) as RequestOptions['lookup']
        : undefined,
    };

    const req = (isHttps ? httpsRequest : httpRequest)(reqOptions, (res: IncomingMessage) => {
      const headers: Record<string, string> = {};
      for (const [k, v] of Object.entries(res.headers)) {
        if (v === undefined) continue;
        headers[k.toLowerCase()] = Array.isArray(v) ? v.join(', ') : v;
      }

      const status = res.statusCode ?? 0;
      const location = headers.location ?? null;
      const contentType = headers['content-type'] ?? '';
      const isRedirect = status >= 300 && status < 400 && location !== null;
      const acceptBody = options.acceptBody !== false && options.method !== 'HEAD';
      const isTextual = /text\/|html|xml|json|javascript/i.test(contentType) || contentType === '';

      if (!acceptBody || isRedirect || !isTextual) {
        // Drain without buffering huge bodies
        res.resume();
        res.on('end', () => {
          const contentLength = Number(headers['content-length'] ?? 0);
          resolve({
            status,
            headers,
            body: null,
            bytes: Number.isFinite(contentLength) ? contentLength : 0,
            truncated: false,
            location,
            httpVersion: res.httpVersion ?? '1.1',
          });
        });
        return;
      }

      const chunks: Buffer[] = [];
      let total = 0;
      let truncated = false;

      res.on('data', (chunk: Buffer) => {
        if (truncated) return;
        total += chunk.length;
        if (total > options.maxBytes) {
          truncated = true;
          const remaining = Math.max(0, options.maxBytes - (total - chunk.length));
          if (remaining > 0) chunks.push(chunk.subarray(0, remaining));
          res.destroy();
          resolve({
            status,
            headers,
            body: Buffer.concat(chunks),
            bytes: total,
            truncated: true,
            location,
            httpVersion: res.httpVersion ?? '1.1',
          });
          return;
        }
        chunks.push(chunk);
      });

      res.on('end', () => {
        if (truncated) return;
        resolve({
          status,
          headers,
          body: Buffer.concat(chunks),
          bytes: total,
          truncated: false,
          location,
          httpVersion: res.httpVersion ?? '1.1',
        });
      });

      res.on('error', (err) => reject(err));
    });

    req.on('timeout', () => {
      req.destroy(new Error(`Request timed out after ${options.timeoutMs}ms`));
    });
    req.on('error', (err) => reject(err));
    if (options.signal) {
      if (options.signal.aborted) {
        req.destroy(new Error('Request aborted'));
        return;
      }
      options.signal.addEventListener('abort', () => req.destroy(new Error('Request aborted')), { once: true });
    }
    req.end();
  });
}

/** Decode gzip/deflate/br bodies when the server ignored our Accept-Encoding. */
async function maybeDecompress(body: Buffer | null, encoding: string | undefined): Promise<Buffer | null> {
  if (!body || !encoding || body.length === 0) return body;
  const enc = encoding.toLowerCase().trim();
  if (enc === 'identity' || enc === '') return body;
  try {
    if (enc === 'gzip' || enc === 'x-gzip') {
      const { gunzipSync } = await import('node:zlib');
      return gunzipSync(body);
    }
    if (enc === 'deflate') {
      const { inflateSync, inflateRawSync } = await import('node:zlib');
      try {
        return inflateSync(body);
      } catch {
        return inflateRawSync(body);
      }
    }
    if (enc === 'br') {
      const { brotliDecompressSync } = await import('node:zlib');
      return brotliDecompressSync(body);
    }
  } catch {
    return body;
  }
  return body;
}

/**
 * Fetch a URL following redirects manually so every hop is recorded.
 * SSRF validation runs on the initial URL and on every redirect target.
 */
export async function fetchWithRedirects(urlString: string, options: FetchOptions): Promise<FetchResult> {
  const start = Date.now();
  const redirects: RedirectHop[] = [];
  let currentUrl = urlString;
  const visited = new Set<string>([urlString]);

  for (let hop = 0; hop <= options.maxRedirects; hop++) {
    // Hostname-level validation before DNS
    const hostCheck = validateTargetUrl(currentUrl, options.ssrf);
    if (!hostCheck.allowed) {
      const err = new SsrfBlockedError(hostCheck.reason ?? 'Target blocked');
      return {
        url: urlString,
        finalUrl: currentUrl,
        status: 0,
        ok: false,
        headers: {},
        body: null,
        bytes: 0,
        durationMs: Date.now() - start,
        redirects,
        error: err.message,
        contentType: null,
      };
    }

    let resolvedIps: string[] | undefined;
    try {
      resolvedIps = await resolveAndValidateHost(hostCheck.hostname, options.ssrf);
    } catch (err) {
      return {
        url: urlString,
        finalUrl: currentUrl,
        status: 0,
        ok: false,
        headers: {},
        body: null,
        bytes: 0,
        durationMs: Date.now() - start,
        redirects,
        error: err instanceof Error ? err.message : 'DNS resolution failed',
        contentType: null,
      };
    }

    const hopStart = Date.now();
    let res: RawResponse;
    try {
      res = await rawRequest(currentUrl, options, resolvedIps);
    } catch (err) {
      return {
        url: urlString,
        finalUrl: currentUrl,
        status: 0,
        ok: false,
        headers: {},
        body: null,
        bytes: 0,
        durationMs: Date.now() - start,
        redirects,
        error: err instanceof Error ? err.message : 'Request failed',
        contentType: null,
      };
    }

    const hopDuration = Date.now() - hopStart;

    if (res.status >= 300 && res.status < 400 && res.location) {
      let nextUrl: string;
      try {
        nextUrl = new URL(res.location, currentUrl).toString();
      } catch {
        return {
          url: urlString,
          finalUrl: currentUrl,
          status: res.status,
          ok: false,
          headers: res.headers,
          body: null,
          bytes: 0,
          durationMs: Date.now() - start,
          redirects,
          error: `Invalid redirect location: ${res.location}`,
          contentType: res.headers['content-type'] ?? null,
        };
      }

      redirects.push({ url: currentUrl, status: res.status, location: nextUrl, durationMs: hopDuration });

      if (visited.has(nextUrl)) {
        return {
          url: urlString,
          finalUrl: nextUrl,
          status: res.status,
          ok: false,
          headers: res.headers,
          body: null,
          bytes: 0,
          durationMs: Date.now() - start,
          redirects,
          error: 'Redirect loop detected',
          contentType: res.headers['content-type'] ?? null,
        };
      }
      visited.add(nextUrl);
      currentUrl = nextUrl;
      continue;
    }

    const decoded = await maybeDecompress(res.body, res.headers['content-encoding']);
    const body = decoded ? decoded.toString('utf8') : null;

    return {
      url: urlString,
      finalUrl: currentUrl,
      status: res.status,
      ok: res.status >= 200 && res.status < 300,
      headers: res.headers,
      body,
      bytes: res.bytes,
      durationMs: Date.now() - start,
      redirects,
      contentType: res.headers['content-type'] ?? null,
    };
  }

  return {
    url: urlString,
    finalUrl: currentUrl,
    status: 0,
    ok: false,
    headers: {},
    body: null,
    bytes: 0,
    durationMs: Date.now() - start,
    redirects,
    error: `Too many redirects (max ${options.maxRedirects})`,
    contentType: null,
  };
}

/** Lightweight status check used for link auditing (HEAD then GET fallback). */
export async function checkUrlStatus(urlString: string, options: FetchOptions): Promise<{ status: number | null; error?: string }> {
  try {
    const head = await fetchWithRedirects(urlString, { ...options, method: 'HEAD', acceptBody: false, maxBytes: 0 });
    if (head.status >= 200 && head.status < 400) return { status: head.status };
    if (head.status === 405 || head.status === 501 || head.status === 403 || head.status === 0) {
      // Some servers reject HEAD; retry with a ranged GET.
      const get = await fetchWithRedirects(urlString, {
        ...options,
        method: 'GET',
        acceptBody: false,
        maxBytes: 0,
        headers: { ...options.headers, Range: 'bytes=0-0' },
      });
      if (get.status > 0) return { status: get.status, error: get.error };
      return { status: head.status || null, error: head.error ?? get.error };
    }
    return { status: head.status, error: head.error };
  } catch (err) {
    return { status: null, error: err instanceof Error ? err.message : 'Request failed' };
  }
}

/** Simple promise pool with a hard concurrency cap. */
export async function mapWithConcurrency<T, R>(
  items: T[],
  concurrency: number,
  worker: (item: T, index: number) => Promise<R>,
): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let next = 0;
  const limit = Math.max(1, Math.min(concurrency, items.length || 1));

  const runners = Array.from({ length: limit }, async () => {
    for (;;) {
      const i = next++;
      if (i >= items.length) return;
      results[i] = await worker(items[i]!, i);
    }
  });
  await Promise.all(runners);
  return results;
}
