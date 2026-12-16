import { generateKeyPairSync } from 'node:crypto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  buildServiceAccountJwt,
  clearGscTokenCache,
  discoverGscSiteUrl,
  GSC_READONLY_SCOPE,
  loadOAuthCredentials,
  loadServiceAccount,
  resolveGscAuth,
  type ServiceAccountCredentials,
} from '../src/providers/gsc.js';

const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const PRIVATE_PEM = privateKey.export({ type: 'pkcs8', format: 'pem' }).toString();

const CREDS: ServiceAccountCredentials = {
  client_email: 'seo-audit@my-project.iam.gserviceaccount.com',
  private_key: PRIVATE_PEM,
};

function decodeSegment(segment: string): Record<string, unknown> {
  const padded = segment.replace(/-/g, '+').replace(/_/g, '/');
  return JSON.parse(Buffer.from(padded, 'base64').toString('utf8')) as Record<string, unknown>;
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

beforeEach(() => {
  clearGscTokenCache();
});

describe('buildServiceAccountJwt', () => {
  it('produces a three-part RS256 JWT with the expected claims', () => {
    const jwt = buildServiceAccountJwt(CREDS, { now: 1_700_000_000_000 });
    const parts = jwt.split('.');
    expect(parts).toHaveLength(3);

    const header = decodeSegment(parts[0]!);
    expect(header).toEqual({ alg: 'RS256', typ: 'JWT' });

    const claims = decodeSegment(parts[1]!);
    expect(claims.iss).toBe(CREDS.client_email);
    expect(claims.scope).toBe(GSC_READONLY_SCOPE);
    expect(claims.aud).toBe('https://oauth2.googleapis.com/token');
    expect(claims.iat).toBe(1_700_000_000);
    expect(claims.exp).toBe(1_700_003_600);
  });

  it('honours a custom scope and audience', () => {
    const jwt = buildServiceAccountJwt(CREDS, {
      scope: 'https://www.googleapis.com/auth/webmasters',
      aud: 'https://example.test/token',
    });
    const claims = decodeSegment(jwt.split('.')[1]!);
    expect(claims.scope).toBe('https://www.googleapis.com/auth/webmasters');
    expect(claims.aud).toBe('https://example.test/token');
  });

  it('signs with the private key (signature verifies)', async () => {
    const { createVerify } = await import('node:crypto');
    const jwt = buildServiceAccountJwt(CREDS);
    const [h, c, s] = jwt.split('.');
    const verifier = createVerify('RSA-SHA256');
    verifier.update(`${h}.${c}`);
    verifier.end();
    const ok = verifier.verify(
      PRIVATE_PEM,
      Buffer.from(s!.replace(/-/g, '+').replace(/_/g, '/'), 'base64'),
    );
    expect(ok).toBe(true);
  });
});

describe('loadServiceAccount', () => {
  it('returns null when nothing is configured', async () => {
    expect((await loadServiceAccount({})).credentials).toBeNull();
  });

  it('parses inline JSON and unescapes literal \\n in the private key', async () => {
    const inline = JSON.stringify({
      client_email: CREDS.client_email,
      private_key: PRIVATE_PEM.replace(/\n/g, '\\n'),
    });
    const { credentials } = await loadServiceAccount({ GSC_SERVICE_ACCOUNT_JSON: inline });
    expect(credentials?.client_email).toBe(CREDS.client_email);
    expect(credentials?.private_key).toContain('\n-----END PRIVATE KEY-----');
  });

  it('accepts base64-encoded JSON', async () => {
    const inline = Buffer.from(
      JSON.stringify({ client_email: CREDS.client_email, private_key: PRIVATE_PEM }),
    ).toString('base64');
    const { credentials } = await loadServiceAccount({ GSC_SERVICE_ACCOUNT_JSON: inline });
    expect(credentials?.client_email).toBe(CREDS.client_email);
  });

  it('reports a readable error for malformed JSON', async () => {
    const { credentials, error } = await loadServiceAccount({ GSC_SERVICE_ACCOUNT_JSON: '{nope' });
    expect(credentials).toBeNull();
    expect(error).toMatch(/not valid JSON/i);
  });

  it('reports a readable error when required fields are missing', async () => {
    const { credentials, error } = await loadServiceAccount({
      GSC_SERVICE_ACCOUNT_JSON: JSON.stringify({ client_email: 'a@b.c' }),
    });
    expect(credentials).toBeNull();
    expect(error).toMatch(/missing client_email or private_key/i);
  });

  it('reports a readable error when the file cannot be read', async () => {
    const { credentials, error } = await loadServiceAccount({
      GSC_SERVICE_ACCOUNT_FILE: '/definitely/not/here.json',
    });
    expect(credentials).toBeNull();
    expect(error).toMatch(/could not be read/i);
  });
});

describe('resolveGscAuth', () => {
  it('returns null when no credentials exist', async () => {
    const { auth } = await resolveGscAuth({});
    expect(auth).toBeNull();
  });

  it('prefers a service account over a static token', async () => {
    const inline = JSON.stringify({ client_email: CREDS.client_email, private_key: PRIVATE_PEM });
    const { auth } = await resolveGscAuth({
      GSC_SERVICE_ACCOUNT_JSON: inline,
      GSC_ACCESS_TOKEN: 'ya29.static',
    });
    expect(auth?.source).toBe('service_account');
  });

  it('falls back to the static token when no service account is set', async () => {
    const { auth } = await resolveGscAuth({ GSC_ACCESS_TOKEN: 'ya29.static' });
    expect(auth?.source).toBe('static_token');
    expect(await auth!.getToken()).toBe('ya29.static');
  });

  it('mints a token from the service account and caches it', async () => {
    const fetchMock = vi.fn(async () =>
      jsonResponse({ access_token: 'ya29.minted', expires_in: 3600 }),
    );
    vi.stubGlobal('fetch', fetchMock);
    try {
      const inline = JSON.stringify({ client_email: CREDS.client_email, private_key: PRIVATE_PEM });
      const { auth } = await resolveGscAuth({ GSC_SERVICE_ACCOUNT_JSON: inline });

      const first = await auth!.getToken();
      const second = await auth!.getToken();
      expect(first).toBe('ya29.minted');
      expect(second).toBe('ya29.minted');
      expect(fetchMock).toHaveBeenCalledTimes(1); // cached, not re-minted

      const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
      expect(url).toBe('https://oauth2.googleapis.com/token');
      expect(init.method).toBe('POST');
      expect(String(init.body)).toContain('grant_type=urn%3Aietf%3Aparams%3Aoauth%3Agrant-type%3Ajwt-bearer');
      expect(String(init.body)).toContain('assertion=');
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('surfaces the Google error when the token endpoint rejects the key', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => jsonResponse({ error: 'invalid_grant', error_description: 'Invalid JWT Signature.' }, 400)),
    );
    try {
      const inline = JSON.stringify({ client_email: CREDS.client_email, private_key: PRIVATE_PEM });
      const { auth } = await resolveGscAuth({ GSC_SERVICE_ACCOUNT_JSON: inline });
      await expect(auth!.getToken()).rejects.toThrow(/Invalid JWT Signature/);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('re-mints once the cached token is inside the expiry skew window', async () => {
    let call = 0;
    const fetchMock = vi.fn(async () => {
      call += 1;
      return jsonResponse({ access_token: `ya29.token${call}`, expires_in: 3600 });
    });
    vi.stubGlobal('fetch', fetchMock);
    try {
      const inline = JSON.stringify({ client_email: CREDS.client_email, private_key: PRIVATE_PEM });
      const { auth } = await resolveGscAuth({ GSC_SERVICE_ACCOUNT_JSON: inline });

      expect(await auth!.getToken()).toBe('ya29.token1');

      // Force the cached entry to look expired.
      const { clearGscTokenCache: _c } = await import('../src/providers/gsc.js');
      _c();
      expect(await auth!.getToken()).toBe('ya29.token2');
      expect(fetchMock).toHaveBeenCalledTimes(2);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe('OAuth refresh-token auth', () => {
  const OAUTH_ENV = {
    GSC_OAUTH_CLIENT_ID: '123.apps.googleusercontent.com',
    GSC_OAUTH_CLIENT_SECRET: 'GOCSPX-secret',
    GSC_OAUTH_REFRESH_TOKEN: '1//refresh-token-value',
  };

  it('loads credentials from the three env vars', () => {
    const { credentials } = loadOAuthCredentials(OAUTH_ENV);
    expect(credentials).toEqual({
      client_id: '123.apps.googleusercontent.com',
      client_secret: 'GOCSPX-secret',
      refresh_token: '1//refresh-token-value',
    });
  });

  it('loads credentials from an inline JSON blob', () => {
    const { credentials } = loadOAuthCredentials({
      GSC_OAUTH_JSON: JSON.stringify({
        client_id: 'a',
        client_secret: 'b',
        refresh_token: 'c',
      }),
    });
    expect(credentials).toEqual({ client_id: 'a', client_secret: 'b', refresh_token: 'c' });
  });

  it('accepts base64 JSON', () => {
    const encoded = Buffer.from(
      JSON.stringify({ client_id: 'a', client_secret: 'b', refresh_token: 'c' }),
    ).toString('base64');
    expect(loadOAuthCredentials({ GSC_OAUTH_JSON: encoded }).credentials?.refresh_token).toBe('c');
  });

  it('returns null when nothing is set', () => {
    expect(loadOAuthCredentials({}).credentials).toBeNull();
  });

  it('reports a readable error for a partial env configuration', () => {
    const { credentials, error } = loadOAuthCredentials({ GSC_OAUTH_CLIENT_ID: 'only-id' });
    expect(credentials).toBeNull();
    expect(error).toMatch(/needs all three/i);
  });

  it('reports a readable error when the JSON is incomplete', () => {
    const { credentials, error } = loadOAuthCredentials({
      GSC_OAUTH_JSON: JSON.stringify({ client_id: 'a' }),
    });
    expect(credentials).toBeNull();
    expect(error).toMatch(/missing client_id, client_secret or refresh_token/i);
  });

  it('is preferred over a static token but not over a service account', async () => {
    expect((await resolveGscAuth({ ...OAUTH_ENV, GSC_ACCESS_TOKEN: 'ya29.static' })).auth?.source).toBe(
      'oauth_refresh',
    );
    const inline = JSON.stringify({ client_email: CREDS.client_email, private_key: PRIVATE_PEM });
    expect((await resolveGscAuth({ ...OAUTH_ENV, GSC_SERVICE_ACCOUNT_JSON: inline })).auth?.source).toBe(
      'service_account',
    );
  });

  it('exchanges the refresh token and caches the access token', async () => {
    const fetchMock = vi.fn(async () =>
      jsonResponse({ access_token: 'ya29.from-refresh', expires_in: 3600 }),
    );
    vi.stubGlobal('fetch', fetchMock);
    try {
      const { auth } = await resolveGscAuth(OAUTH_ENV);
      expect(await auth!.getToken()).toBe('ya29.from-refresh');
      expect(await auth!.getToken()).toBe('ya29.from-refresh');
      expect(fetchMock).toHaveBeenCalledTimes(1);

      const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
      expect(url).toBe('https://oauth2.googleapis.com/token');
      const body = String(init.body);
      expect(body).toContain('grant_type=refresh_token');
      expect(body).toContain('refresh_token=1%2F%2Frefresh-token-value');
      expect(body).toContain('client_id=123.apps.googleusercontent.com');
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('surfaces the Google error when the refresh token is revoked', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => jsonResponse({ error: 'invalid_grant', error_description: 'Token has been expired or revoked.' }, 400)),
    );
    try {
      const { auth } = await resolveGscAuth(OAUTH_ENV);
      await expect(auth!.getToken()).rejects.toThrow(/expired or revoked/i);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe('discoverGscSiteUrl', () => {
  it('prefers an exact sc-domain property', async () => {
    const fetchMock = vi.fn(async () =>
      jsonResponse({
        siteEntry: [
          { siteUrl: 'https://masqomar.com/' },
          { siteUrl: 'sc-domain:masqomar.com' },
        ],
      }),
    );
    const res = await discoverGscSiteUrl('masqomar.com', 'tok', fetchMock as unknown as typeof fetch);
    expect(res.siteUrl).toBe('sc-domain:masqomar.com');
    expect(res.available).toHaveLength(2);
  });

  it('falls back to an exact origin match', async () => {
    const fetchMock = vi.fn(async () =>
      jsonResponse({ siteEntry: [{ siteUrl: 'https://masqomar.com/' }] }),
    );
    const res = await discoverGscSiteUrl('masqomar.com', 'tok', fetchMock as unknown as typeof fetch);
    expect(res.siteUrl).toBe('https://masqomar.com/');
  });

  it('explains what to do when the account has no properties', async () => {
    const fetchMock = vi.fn(async () => jsonResponse({ siteEntry: [] }));
    const res = await discoverGscSiteUrl('masqomar.com', 'tok', fetchMock as unknown as typeof fetch);
    expect(res.siteUrl).toBeNull();
    expect(res.error).toMatch(/Add the service account email as a user/i);
  });

  it('lists the visible properties when none match', async () => {
    const fetchMock = vi.fn(async () =>
      jsonResponse({ siteEntry: [{ siteUrl: 'sc-domain:other.com' }] }),
    );
    const res = await discoverGscSiteUrl('masqomar.com', 'tok', fetchMock as unknown as typeof fetch);
    expect(res.siteUrl).toBeNull();
    expect(res.error).toContain('sc-domain:other.com');
  });

  it('reports an HTTP failure', async () => {
    const fetchMock = vi.fn(async () => jsonResponse({ error: 'nope' }, 403));
    const res = await discoverGscSiteUrl('masqomar.com', 'tok', fetchMock as unknown as typeof fetch);
    expect(res.siteUrl).toBeNull();
    expect(res.error).toMatch(/HTTP 403/);
  });
});
