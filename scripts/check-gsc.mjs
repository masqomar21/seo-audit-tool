#!/usr/bin/env node
/**
 * Verifies Google Search Console credentials without running a full audit.
 *
 *   node scripts/check-gsc.mjs                  # verify token + list properties
 *   node scripts/check-gsc.mjs masqomar.com     # + pick the property and run a query
 *
 * Reads the monorepo root `.env` (GSC_SERVICE_ACCOUNT_FILE / _JSON, GSC_SITE_URL,
 * GSC_ACCESS_TOKEN). Exits non-zero on any failure so it can gate a deploy.
 */

import { readFileSync, existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');

/* ── tiny .env loader (no dependency on the workspace packages) ── */
function loadEnv() {
  const env = { ...process.env };
  const file = resolve(root, '.env');
  if (!existsSync(file)) return env;
  for (const rawLine of readFileSync(file, 'utf8').split('\n')) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq === -1) continue;
    const key = line.slice(0, eq).trim();
    let value = line.slice(eq + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    if (env[key] === undefined || env[key] === '') env[key] = value;
  }
  return env;
}

const say = (msg) => console.log(`▸ ${msg}`);
const ok = (msg) => console.log(`✓ ${msg}`);
const fail = (msg) => {
  console.error(`✗ ${msg}`);
  process.exitCode = 1;
};

const env = loadEnv();
const domain = process.argv[2] ?? '';

/* ── 1. which credential style is configured? ── */
const hasJson = Boolean(env.GSC_SERVICE_ACCOUNT_JSON?.trim());
const hasFile = Boolean(env.GSC_SERVICE_ACCOUNT_FILE?.trim());
const hasToken = Boolean(env.GSC_ACCESS_TOKEN?.trim());
const oauthVars = {
  clientId: env.GSC_OAUTH_CLIENT_ID?.trim() ?? '',
  clientSecret: env.GSC_OAUTH_CLIENT_SECRET?.trim() ?? '',
  refreshToken: env.GSC_OAUTH_REFRESH_TOKEN?.trim() ?? '',
};
const hasOAuthVars = Boolean(oauthVars.clientId && oauthVars.clientSecret && oauthVars.refreshToken);
const hasOAuthJson = Boolean(env.GSC_OAUTH_JSON?.trim());

say('Credential source');
if (hasJson) console.log('  GSC_SERVICE_ACCOUNT_JSON  set');
if (hasFile) console.log(`  GSC_SERVICE_ACCOUNT_FILE  ${env.GSC_SERVICE_ACCOUNT_FILE}`);
if (hasOAuthVars) console.log('  GSC_OAUTH_CLIENT_ID/SECRET/REFRESH_TOKEN  set');
if (hasOAuthJson) console.log('  GSC_OAUTH_JSON            set');
if (hasToken) console.log('  GSC_ACCESS_TOKEN          set (static, no auto-refresh)');
console.log(`  GSC_SITE_URL              ${env.GSC_SITE_URL?.trim() || '(auto-discover)'}`);

if (!hasJson && !hasFile && !hasOAuthVars && !hasOAuthJson && !hasToken) {
  fail(
    'No GSC credentials configured. Set GSC_SERVICE_ACCOUNT_FILE / _JSON, GSC_OAUTH_* (refresh token), or GSC_ACCESS_TOKEN.',
  );
  process.exit(1);
}

/* ── 2. load + parse the service account ── */
let credentials = null;
let raw = null;
if (hasJson) {
  raw = env.GSC_SERVICE_ACCOUNT_JSON.trim();
} else if (hasFile) {
  if (!existsSync(env.GSC_SERVICE_ACCOUNT_FILE)) {
    fail(`GSC_SERVICE_ACCOUNT_FILE not found: ${env.GSC_SERVICE_ACCOUNT_FILE}`);
    process.exit(1);
  }
  raw = readFileSync(env.GSC_SERVICE_ACCOUNT_FILE, 'utf8');
}

if (raw) {
  if (!raw.startsWith('{')) {
    const decoded = Buffer.from(raw, 'base64').toString('utf8').trim();
    if (decoded.startsWith('{')) raw = decoded;
  }
  try {
    const parsed = JSON.parse(raw);
    if (!parsed.client_email || !parsed.private_key) {
      fail('Service account JSON is missing client_email or private_key.');
      process.exit(1);
    }
    credentials = {
      client_email: parsed.client_email,
      private_key: String(parsed.private_key).replace(/\\n/g, '\n'),
      token_uri: parsed.token_uri,
    };
    ok(`Service account: ${credentials.client_email}`);
    if (parsed.project_id) console.log(`  project: ${parsed.project_id}`);
  } catch (err) {
    fail(`Service account JSON is not valid JSON: ${err.message}`);
    process.exit(1);
  }
}

/* ── 3. mint a token (service account / OAuth refresh) or use the static one ── */
let token;
if (credentials) {
  say('Minting access token (RS256 JWT → oauth2.googleapis.com/token)');
  const { createSign } = await import('node:crypto');
  const b64 = (input) =>
    Buffer.from(input).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const now = Math.floor(Date.now() / 1000);
  const aud = credentials.token_uri ?? 'https://oauth2.googleapis.com/token';
  const unsigned = `${b64(JSON.stringify({ alg: 'RS256', typ: 'JWT' }))}.${b64(
    JSON.stringify({
      iss: credentials.client_email,
      scope: 'https://www.googleapis.com/auth/webmasters.readonly',
      aud,
      iat: now,
      exp: now + 3600,
    }),
  )}`;
  const signer = createSign('RSA-SHA256');
  signer.update(unsigned);
  signer.end();
  const assertion = `${unsigned}.${b64(signer.sign(credentials.private_key))}`;

  const res = await fetch(aud, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion,
    }).toString(),
  });
  const json = await res.json();
  if (!res.ok || !json.access_token) {
    fail(`Token endpoint rejected the service account: ${json.error_description ?? json.error ?? `HTTP ${res.status}`}`);
    console.error('\nCommon causes:');
    console.error('  • Search Console API not enabled on the Cloud project');
    console.error('  • System clock skewed (>5 min) — check `date -u`');
    console.error('  • Private key was rotated/deleted in IAM → Credentials');
    process.exit(1);
  }
  token = json.access_token;
  ok(`Token minted — ${token.length} chars, expires in ${json.expires_in}s`);
} else if (hasOAuthVars || hasOAuthJson) {
  let oauth = hasOAuthVars ? oauthVars : null;
  if (!oauth) {
    let raw = env.GSC_OAUTH_JSON.trim();
    if (!raw.startsWith('{')) {
      const decoded = Buffer.from(raw, 'base64').toString('utf8').trim();
      if (decoded.startsWith('{')) raw = decoded;
    }
    try {
      const parsed = JSON.parse(raw);
      if (parsed.client_id && parsed.client_secret && parsed.refresh_token) {
        oauth = {
          clientId: parsed.client_id,
          clientSecret: parsed.client_secret,
          refreshToken: parsed.refresh_token,
        };
      }
    } catch (err) {
      fail(`GSC_OAUTH_JSON is not valid JSON: ${err.message}`);
      process.exit(1);
    }
  }
  if (!oauth) {
    fail('GSC_OAUTH_JSON is missing client_id, client_secret or refresh_token.');
    process.exit(1);
  }

  say('Exchanging the refresh token (oauth2.googleapis.com/token)');
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'refresh_token',
      client_id: oauth.clientId,
      client_secret: oauth.clientSecret,
      refresh_token: oauth.refreshToken,
    }).toString(),
  });
  const json = await res.json();
  if (!res.ok || !json.access_token) {
    fail(`Token endpoint rejected the refresh token: ${json.error_description ?? json.error ?? `HTTP ${res.status}`}`);
    console.error('\nCommon causes:');
    console.error('  • Refresh token was revoked (re-run scripts/gsc-oauth.mjs)');
    console.error('  • client_id / client_secret do not match the OAuth client that minted it');
    console.error('  • System clock skewed (>5 min) — check `date -u`');
    process.exit(1);
  }
  token = json.access_token;
  ok(`Token minted — ${token.length} chars, expires in ${json.expires_in}s`);
} else {
  token = env.GSC_ACCESS_TOKEN.trim();
  say('Using static GSC_ACCESS_TOKEN (no auto-refresh)');
  ok(`Token present — ${token.length} chars`);
}

/* ── 4. list the properties this credential can see ── */
say('Listing Search Console properties (webmasters/v3/sites)');
const sitesRes = await fetch('https://www.googleapis.com/webmasters/v3/sites', {
  headers: { Authorization: `Bearer ${token}` },
});
if (!sitesRes.ok) {
  const body = await sitesRes.text();
  fail(`sites.list returned HTTP ${sitesRes.status}: ${body.slice(0, 300)}`);
  if (sitesRes.status === 403) {
    console.error('\nCommon causes:');
    console.error('  • Search Console API not enabled on the Cloud project');
    console.error('  • Service account has no GSC access — add its email under');
    console.error('    Search Console → Settings → Users and permissions → Add user');
  }
  process.exit(1);
}
const sitesJson = await sitesRes.json();
const properties = (sitesJson.siteEntry ?? []).map((s) => s.siteUrl).filter(Boolean);
if (properties.length === 0) {
  fail('The credential has no Search Console properties.');
  if (credentials) {
    console.error(`  Add ${credentials.client_email} as a user on the property (Settings → Users and permissions), then retry.`);
    console.error('  If Search Console refuses with "email not found", switch to OAuth refresh-token auth:');
    console.error('    node scripts/gsc-oauth.mjs --client-id <id> --client-secret <secret>');
  } else {
    console.error('  The Google account behind this credential has no GSC property. Sign in as the property owner.');
  }
  process.exit(1);
}
ok(`${properties.length} propert${properties.length === 1 ? 'y' : 'ies'} visible:`);
for (const p of properties) console.log(`  • ${p}`);

/* ── 5. optional: resolve the property for a domain and run a real query ── */
if (domain) {
  const host = domain.replace(/^www\./, '').toLowerCase();
  const site =
    env.GSC_SITE_URL?.trim() ||
    properties.find((p) => p.toLowerCase() === `sc-domain:${host}`) ||
    properties.find((p) => {
      try {
        return new URL(p).hostname.replace(/^www\./, '').toLowerCase() === host;
      } catch {
        return false;
      }
    }) ||
    properties.find((p) => p.toLowerCase().includes(host));

  if (!site) {
    fail(`No property matches "${domain}". Visible: ${properties.join(', ')}`);
    process.exit(1);
  }
  ok(`Property for ${domain}: ${site}`);

  const end = new Date();
  const start = new Date(end.getTime() - 28 * 86400000);
  say('Running searchAnalytics/query (last 28 days, top 25 queries)');
  const qRes = await fetch(
    `https://www.googleapis.com/webmasters/v3/sites/${encodeURIComponent(site)}/searchAnalytics/query`,
    {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        startDate: start.toISOString().slice(0, 10),
        endDate: end.toISOString().slice(0, 10),
        dimensions: ['query'],
        rowLimit: 25,
      }),
    },
  );
  if (!qRes.ok) {
    fail(`searchAnalytics/query returned HTTP ${qRes.status}: ${(await qRes.text()).slice(0, 300)}`);
    process.exit(1);
  }
  const qJson = await qRes.json();
  const rows = qJson.rows ?? [];
  if (rows.length === 0) {
    ok('Query succeeded but returned 0 rows — the property has no impressions in the last 28 days.');
  } else {
    ok(`${rows.length} query row(s):`);
    for (const r of rows.slice(0, 10)) {
      console.log(
        `  ${String(r.keys?.[0] ?? '').padEnd(34)} clicks ${String(r.clicks ?? 0).padStart(4)} · impressions ${String(
          r.impressions ?? 0,
        ).padStart(6)} · ctr ${((r.ctr ?? 0) * 100).toFixed(2)}% · pos ${(r.position ?? 0).toFixed(1)}`,
      );
    }
    if (rows.length > 10) console.log(`  … ${rows.length - 10} more`);
  }
}

if (process.exitCode) process.exit(process.exitCode);
console.log('\n✓ GSC credentials are working.');
