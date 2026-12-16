/**
 * Google Search Console auth.
 *
 * Supports two credential styles:
 *
 * 1. **Service account JSON** (recommended, long-lived). A JWT assertion is
 *    signed locally with the account's private key and exchanged for a
 *    short-lived access token. Tokens are cached in-process and re-minted
 *    automatically before they expire, so no manual `gcloud` step is needed.
 * 2. **Static `GSC_ACCESS_TOKEN`** (legacy). Used verbatim — the caller is
 *    responsible for refreshing it (tokens live ~1 hour).
 *
 * The service account email must be added as a user on the Search Console
 * property (Settings → Users and permissions → Add user, "Restricted" is
 * enough for read-only query data).
 */

import { createSign } from 'node:crypto';

export const GSC_READONLY_SCOPE = 'https://www.googleapis.com/auth/webmasters.readonly';
const DEFAULT_TOKEN_URI = 'https://oauth2.googleapis.com/token';
const DEFAULT_SITES_ENDPOINT = 'https://www.googleapis.com/webmasters/v3/sites';

/** Refresh this many ms before the token actually expires. */
const EXPIRY_SKEW_MS = 60_000;

export interface ServiceAccountCredentials {
  client_email: string;
  private_key: string;
  token_uri?: string;
}

export type GscTokenSource = 'service_account' | 'static_token';

export interface GscAuth {
  source: GscTokenSource;
  /** Resolves a currently-valid access token, minting/caching as needed. */
  getToken(): Promise<string>;
}

/* ────────────────────────── credential parsing ────────────────────────── */

function normalizePrivateKey(key: string): string {
  // Env vars frequently carry the PEM with literal `\n` sequences.
  return key.includes('\\n') ? key.replace(/\\n/g, '\n') : key;
}

/**
 * Reads service-account credentials from `GSC_SERVICE_ACCOUNT_JSON` (inline
 * JSON, or base64 of it) or `GSC_SERVICE_ACCOUNT_FILE` (a path on disk).
 * Returns null when neither is configured.
 */
export async function loadServiceAccount(
  env: Record<string, string | undefined>,
): Promise<{ credentials: ServiceAccountCredentials | null; error?: string }> {
  const inline = env.GSC_SERVICE_ACCOUNT_JSON?.trim();
  const filePath = env.GSC_SERVICE_ACCOUNT_FILE?.trim();

  let raw: string | null = null;
  if (inline) {
    raw = inline;
  } else if (filePath) {
    try {
      const { readFile } = await import('node:fs/promises');
      raw = await readFile(filePath, 'utf8');
    } catch (err) {
      return {
        credentials: null,
        error: `GSC_SERVICE_ACCOUNT_FILE could not be read: ${err instanceof Error ? err.message : String(err)}`,
      };
    }
  }

  if (!raw) return { credentials: null };

  // Accept base64-encoded JSON, which is common for env vars in CI.
  if (!raw.startsWith('{')) {
    try {
      const decoded = Buffer.from(raw, 'base64').toString('utf8').trim();
      if (decoded.startsWith('{')) raw = decoded;
    } catch { /* not base64 — fall through to the JSON parse below */ }
  }

  try {
    const parsed = JSON.parse(raw) as Partial<ServiceAccountCredentials>;
    if (!parsed.client_email || !parsed.private_key) {
      return { credentials: null, error: 'Service account JSON is missing client_email or private_key.' };
    }
    return {
      credentials: {
        client_email: parsed.client_email,
        private_key: normalizePrivateKey(parsed.private_key),
        token_uri: parsed.token_uri,
      },
    };
  } catch (err) {
    return {
      credentials: null,
      error: `Service account JSON is not valid JSON: ${err instanceof Error ? err.message : String(err)}`,
    };
  }
}

/* ────────────────────────── JWT assertion ────────────────────────── */

function base64Url(input: string | Buffer): string {
  return Buffer.from(input)
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

/**
 * Builds a signed JWT assertion for the Google OAuth2 service-account flow.
 * Exported so tests can verify the claim set without network access.
 */
export function buildServiceAccountJwt(
  credentials: ServiceAccountCredentials,
  options: { now?: number; scope?: string; aud?: string } = {},
): string {
  const now = Math.floor((options.now ?? Date.now()) / 1000);
  const aud = options.aud ?? credentials.token_uri ?? DEFAULT_TOKEN_URI;

  const header = { alg: 'RS256', typ: 'JWT' };
  const claims = {
    iss: credentials.client_email,
    scope: options.scope ?? GSC_READONLY_SCOPE,
    aud,
    iat: now,
    exp: now + 3600,
  };

  const unsigned = `${base64Url(JSON.stringify(header))}.${base64Url(JSON.stringify(claims))}`;
  const signer = createSign('RSA-SHA256');
  signer.update(unsigned);
  signer.end();
  const signature = signer.sign(credentials.private_key);

  return `${unsigned}.${base64Url(signature)}`;
}

/* ────────────────────────── token exchange + cache ────────────────────────── */

interface CachedToken {
  token: string;
  expiresAt: number; // epoch ms
}

const tokenCache = new Map<string, CachedToken>();

/** Test hook: drop all cached tokens. */
export function clearGscTokenCache(): void {
  tokenCache.clear();
}

function cacheKey(credentials: ServiceAccountCredentials): string {
  // client_email is unique per account; the key suffix guards against rotation.
  return `${credentials.client_email}:${credentials.private_key.slice(-32)}`;
}

async function mintServiceAccountToken(
  credentials: ServiceAccountCredentials,
  fetchImpl: typeof fetch = fetch,
): Promise<CachedToken> {
  const key = cacheKey(credentials);
  const cached = tokenCache.get(key);
  if (cached && cached.expiresAt - EXPIRY_SKEW_MS > Date.now()) return cached;

  const aud = credentials.token_uri ?? DEFAULT_TOKEN_URI;
  const assertion = buildServiceAccountJwt(credentials, { aud });
  const res = await fetchImpl(aud, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion,
    }).toString(),
  });

  const json = (await res.json()) as {
    access_token?: string;
    expires_in?: number;
    error?: string;
    error_description?: string;
  };

  if (!res.ok || !json.access_token) {
    const detail = json.error_description ?? json.error ?? `HTTP ${res.status}`;
    throw new Error(`Google token endpoint rejected the service account: ${detail}`);
  }

  const expiresAt = Date.now() + (json.expires_in ?? 3600) * 1000;
  const entry: CachedToken = { token: json.access_token, expiresAt };
  tokenCache.set(key, entry);
  return entry;
}

/**
 * Resolves GSC credentials from the environment.
 *
 * Precedence: service account (auto-refreshing) → static `GSC_ACCESS_TOKEN`.
 * Returns null when neither is present.
 */
export async function resolveGscAuth(
  env: Record<string, string | undefined>,
): Promise<{ auth: GscAuth | null; error?: string }> {
  const { credentials, error } = await loadServiceAccount(env);

  if (credentials) {
    return {
      auth: {
        source: 'service_account',
        getToken: async () => (await mintServiceAccountToken(credentials)).token,
      },
    };
  }

  const staticToken = env.GSC_ACCESS_TOKEN?.trim();
  if (staticToken) {
    return { auth: { source: 'static_token', getToken: async () => staticToken } };
  }

  return { auth: null, error };
}

/* ────────────────────────── site property discovery ────────────────────────── */

/**
 * Lists the Search Console properties visible to the token and picks the one
 * matching `domain`. Prefers an exact `sc-domain:` property, then an exact
 * origin match, then the first property whose host matches.
 */
export async function discoverGscSiteUrl(
  domain: string,
  token: string,
  fetchImpl: typeof fetch = fetch,
): Promise<{ siteUrl: string | null; available: string[]; error?: string }> {
  try {
    const res = await fetchImpl(DEFAULT_SITES_ENDPOINT, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!res.ok) {
      return { siteUrl: null, available: [], error: `GSC sites.list returned HTTP ${res.status}` };
    }
    const json = (await res.json()) as { siteEntry?: Array<{ siteUrl?: string }> };
    const available = (json.siteEntry ?? [])
      .map((s) => s.siteUrl)
      .filter((s): s is string => Boolean(s));
    if (available.length === 0) {
      return {
        siteUrl: null,
        available,
        error: 'The service account has no Search Console properties. Add its email as a user on the property.',
      };
    }

    const host = domain.replace(/^www\./, '').toLowerCase();
    const exactDomain = available.find((s) => s.toLowerCase() === `sc-domain:${host}`);
    if (exactDomain) return { siteUrl: exactDomain, available };

    const exactOrigin = available.find((s) => {
      try {
        return new URL(s).hostname.replace(/^www\./, '').toLowerCase() === host;
      } catch {
        return false;
      }
    });
    if (exactOrigin) return { siteUrl: exactOrigin, available };

    const loose = available.find((s) => s.toLowerCase().includes(host));
    if (loose) return { siteUrl: loose, available };

    return {
      siteUrl: null,
      available,
      error: `No Search Console property matches "${domain}". Properties visible: ${available.join(', ')}`,
    };
  } catch (err) {
    return {
      siteUrl: null,
      available: [],
      error: err instanceof Error ? err.message : 'GSC sites.list failed',
    };
  }
}
