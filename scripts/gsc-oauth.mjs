#!/usr/bin/env node
/**
 * One-time helper: turns a Google OAuth client into a GSC refresh token.
 *
 *   node scripts/gsc-oauth.mjs --client-id <id> --client-secret <secret>
 *
 * Uses the loopback flow (no redirect URI registration needed beyond
 * `http://localhost`). Starts a tiny local HTTP listener, prints the consent
 * URL, and prints the resulting refresh token. Run it on the machine that has
 * a browser; the refresh token itself works anywhere (e.g. the VPS).
 *
 * The token is printed to stdout — paste it into GSC_OAUTH_REFRESH_TOKEN (or
 * GSC_OAUTH_JSON) and delete your shell history if you care.
 */

import { createServer } from 'node:http';

/** Same value as GSC_READONLY_SCOPE in packages/seo-core/src/providers/gsc.ts. */
const GSC_READONLY_SCOPE = 'https://www.googleapis.com/auth/webmasters.readonly';

const args = process.argv.slice(2);
function arg(name, fallback = '') {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] ? args[i + 1] : fallback;
}

const clientId = arg('client-id', process.env.GSC_OAUTH_CLIENT_ID ?? '');
const clientSecret = arg('client-secret', process.env.GSC_OAUTH_CLIENT_SECRET ?? '');
const port = Number(arg('port', '8765'));
const redirectUri = `http://localhost:${port}`;

if (!clientId || !clientSecret) {
  console.error('Usage: node scripts/gsc-oauth.mjs --client-id <id> --client-secret <secret>');
  console.error('Create the client at: Google Cloud Console → APIs & Services → Credentials');
  console.error('  → Create credentials → OAuth client ID → Application type: Desktop app');
  process.exit(1);
}

const authUrl = new URL('https://accounts.google.com/o/oauth2/v2/auth');
authUrl.searchParams.set('client_id', clientId);
authUrl.searchParams.set('redirect_uri', redirectUri);
authUrl.searchParams.set('response_type', 'code');
authUrl.searchParams.set('scope', GSC_READONLY_SCOPE);
authUrl.searchParams.set('access_type', 'offline');
authUrl.searchParams.set('prompt', 'consent'); // force a refresh_token even on re-auth

console.log('\n▸ Open this URL in a browser and approve access:\n');
console.log(authUrl.toString());
console.log(`\n▸ Waiting for the callback on ${redirectUri} …\n`);

const server = createServer(async (req, res) => {
  const url = new URL(req.url ?? '/', redirectUri);
  const code = url.searchParams.get('code');
  const error = url.searchParams.get('error');

  if (error) {
    res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end(`Authorization failed: ${error}`);
    console.error(`✗ Authorization failed: ${error}`);
    server.close();
    process.exit(1);
  }
  if (!code) {
    res.writeHead(404, { 'Content-Type': 'text/plain' });
    res.end('Not the callback route.');
    return;
  }

  try {
    const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'authorization_code',
        code,
        client_id: clientId,
        client_secret: clientSecret,
        redirect_uri: redirectUri,
      }).toString(),
    });
    const json = await tokenRes.json();
    if (!tokenRes.ok || !json.refresh_token) {
      res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end(`Token exchange failed: ${json.error_description ?? json.error ?? tokenRes.status}`);
      console.error(`✗ Token exchange failed: ${json.error_description ?? json.error ?? tokenRes.status}`);
      server.close();
      process.exit(1);
    }

    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end('<h2>Done — you can close this tab.</h2><p>The refresh token is in your terminal.</p>');

    console.log('✓ Refresh token obtained. Add these to .env:\n');
    console.log(`GSC_OAUTH_CLIENT_ID=${clientId}`);
    console.log(`GSC_OAUTH_CLIENT_SECRET=${clientSecret}`);
    console.log(`GSC_OAUTH_REFRESH_TOKEN=${json.refresh_token}`);
    console.log('\n(Or as one JSON blob: GSC_OAUTH_JSON=\'{"client_id":"…","client_secret":"…","refresh_token":"…"}\')');
    console.log('\n▸ Verify with: node scripts/check-gsc.mjs <domain>\n');
    server.close();
    process.exit(0);
  } catch (err) {
    res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Token exchange error.');
    console.error('✗ Token exchange error:', err.message);
    server.close();
    process.exit(1);
  }
});

server.listen(port, '127.0.0.1', () => {
  console.log(`  (listening on 127.0.0.1:${port})\n`);
});
