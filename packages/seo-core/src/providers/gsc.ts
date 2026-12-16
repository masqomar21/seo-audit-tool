/**
 * Google Search Console auth.
 *
 * Supports three credential styles, tried in this order:
 *
 * 1. **Service account JSON** (long-lived). A JWT assertion is signed locally
 *    with the account's private key and exchanged for a short-lived access
 *    token. Tokens are cached in-process and re-minted automatically before
 *    they expire, so no manual `gcloud` step is needed. Requires the service
 *    account email to be added as a user on the Search Console property.
 * 2. **OAuth refresh token** (long-lived, no per-user invitation needed).
 *    A refresh token obtained once from an account that already has access to
 *    the property is exchanged for access tokens on demand, also cached and
 *    refreshed automatically. Useful when the property rejects service
 *    account invitations ("email not found").
 * 3. **Static `GSC_ACCESS_TOKEN`** (legacy). Used verbatim — the caller is
 *    responsible for refreshing it (tokens live ~1 hour).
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

export interface OAuthClientCredentials {
  client_id: string;
  client_secret: string;
  refresh_token: string;
}

export type GscTokenSource = 'service_account' | 'oauth_refresh' | 'static_token';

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

/**
 * Reads OAuth client credentials for the refresh-token flow from
 * `GSC_OAUTH_CLIENT_ID` + `GSC_OAUTH_CLIENT_SECRET` + `GSC_OAUTH_REFRESH_TOKEN`,
 * or from `GSC_OAUTH_JSON` (inline/base64 JSON holding those three fields).
 * Returns null when no refresh-token credentials are configured.
 */
export function loadOAuthCredentials(
  env: Record<string, string | undefined>,
): { credentials: OAuthClientCredentials | null; error?: string } {
  const inline = env.GSC_OAUTH_JSON?.trim();

  if (inline) {
    let raw = inline;
    if (!raw.startsWith('{')) {
      try {
        const decoded = Buffer.from(raw, 'base64').toString('utf8').trim();
        if (decoded.startsWith('{')) raw = decoded;
      } catch { /* fall through to the JSON parse below */ }
    }
    try {
      const parsed = JSON.parse(raw) as Partial<OAuthClientCredentials>;
      if (!parsed.client_id || !parsed.client_secret || !parsed.refresh_token) {
        return {
          credentials: null,
          error: 'GSC_OAUTH_JSON is missing client_id, client_secret or refresh_token.',
        };
      }
      return {
        credentials: {
          client_id: parsed.client_id,
          client_secret: parsed.client_secret,
          refresh_token: parsed.refresh_token,
        },
      };
    } catch (err) {
      return {
        credentials: null,
        error: `GSC_OAUTH_JSON is not valid JSON: ${err instanceof Error ? err.message : String(err)}`,
      };
    }
  }

  const clientId = env.GSC_OAUTH_CLIENT_ID?.trim();
  const clientSecret = env.GSC_OAUTH_CLIENT_SECRET?.trim();
  const refreshToken = env.GSC_OAUTH_REFRESH_TOKEN?.trim();
  if (!clientId && !clientSecret && !refreshToken) return { credentials: null };
  if (!clientId || !clientSecret || !refreshToken) {
    return {
      credentials: null,
      error: 'OAuth refresh-token auth needs all three of GSC_OAUTH_CLIENT_ID, GSC_OAUTH_CLIENT_SECRET and GSC_OAUTH_REFRESH_TOKEN.',
    };
  }
  return {
    credentials: { client_id: clientId, client_secret: clientSecret, refresh_token: refreshToken },
  };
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

async function mintRefreshTokenAccessToken(
  credentials: OAuthClientCredentials,
  fetchImpl: typeof fetch = fetch,
): Promise<CachedToken> {
  const key = `oauth:${credentials.client_id}:${credentials.refresh_token.slice(-24)}`;
  const cached = tokenCache.get(key);
  if (cached && cached.expiresAt - EXPIRY_SKEW_MS > Date.now()) return cached;

  const res = await fetchImpl(DEFAULT_TOKEN_URI, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'refresh_token',
      client_id: credentials.client_id,
      client_secret: credentials.client_secret,
      refresh_token: credentials.refresh_token,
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
    throw new Error(`Google token endpoint rejected the refresh token: ${detail}`);
  }

  const expiresAt = Date.now() + (json.expires_in ?? 3600) * 1000;
  const entry: CachedToken = { token: json.access_token, expiresAt };
  tokenCache.set(key, entry);
  return entry;
}

/**
 * Resolves GSC credentials from the environment.
 *
 * Precedence: service account → OAuth refresh token → static `GSC_ACCESS_TOKEN`.
 * Returns null when none is present.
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

  const oauth = loadOAuthCredentials(env);
  if (oauth.credentials) {
    return {
      auth: {
        source: 'oauth_refresh',
        getToken: async () => (await mintRefreshTokenAccessToken(oauth.credentials!)).token,
      },
    };
  }

  const staticToken = env.GSC_ACCESS_TOKEN?.trim();
  if (staticToken) {
    return { auth: { source: 'static_token', getToken: async () => staticToken } };
  }

  return { auth: null, error: error ?? oauth.error };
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
        error:
          'The GSC credential has no Search Console properties. Add the service account email as a user on the property, or use OAuth refresh-token auth for an account that already owns it.',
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
