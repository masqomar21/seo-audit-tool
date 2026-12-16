# SEO Audit Tool

A full-stack technical SEO audit platform. Enter any domain and get a 12-module report with a weighted 0–100 score, ranked actionable issues, Core Web Vitals, accessibility violations, structured-data coverage, and transparent data provenance.

Built as a pnpm monorepo:

```
seo-cheker/
├── seo-rules.config.json     ← single source of truth for thresholds, weights, patterns
├── packages/seo-core/        ← pure TypeScript audit engine (no I/O framework deps)
├── apps/api/                 ← Fastify REST API + BullMQ worker + PostgreSQL
├── apps/web/                 ← Next.js 16 dashboard (App Router, Tailwind v4)
└── scripts/setup.sh          ← one-shot local setup
```

---

## Quick start

```bash
# Prerequisites: Node >= 20.18, pnpm, Docker (or running Postgres + Redis)
pnpm setup        # installs deps, starts services, creates DB, migrates, tests
pnpm dev          # api :4000  +  worker  +  web :3001
```

Open <http://localhost:3001>, enter a domain, and watch the audit run.

> The Next.js app listens on `3001` by default (see `apps/web/package.json`). If
> that port is busy, run `pnpm --filter @seo-audit/web exec next dev -p 3002` —
> in development the API accepts any `localhost` origin, so no extra
> configuration is needed.

### Manual setup

```bash
cp .env.example .env
pnpm install
docker compose up -d                # PostgreSQL 17 + Redis 7
pnpm db:migrate                     # applies apps/api/src/db/schema.sql
pnpm dev
```

Run pieces individually:

```bash
pnpm dev:api       # Fastify API on :4000
pnpm dev:worker    # BullMQ worker (crawls, runs Layer 2)
pnpm dev:web       # Next.js dashboard
pnpm test          # vitest unit tests (161 tests)
pnpm typecheck     # tsc --noEmit across all packages
```

---

## Architecture

```
              ┌──────────────┐   POST /api/audits    ┌──────────────┐
  Browser ───▶│  Next.js UI  │──────────────────────▶│  Fastify API │
              │  (apps/web)  │◀──── SSE / polling ───│  (apps/api)  │
              └──────────────┘   progress + report   └──────┬───────┘
                                                          │ enqueue
                                                          ▼
                                                   ┌──────────────┐
                                                   │ Redis/BullMQ │
                                                   └──────┬───────┘
                                                          │ job
                                                          ▼
              ┌────────────────────────────────────────────────────────┐
              │  Worker (apps/api/src/worker/main.ts)                  │
              │    └─ runAudit() from @seo-audit/core                  │
              │         ├─ Layer 1: HTTP + DOM parse (fast, no browser)│
              │         └─ Layer 2: Playwright + axe-core, PSI API v5  │
              └────────────────────────┬───────────────────────────────┘
                                       │ report + items + events
                                       ▼
                                ┌──────────────┐
                                │  PostgreSQL  │
                                └──────────────┘
```

### Why async?

Crawling, link checking, PageSpeed and a headless-browser accessibility scan routinely take 10–30 s. The HTTP request only enqueues a job and returns `202`; the worker does the heavy lifting and streams progress back over SSE (with automatic polling fallback). No request ever approaches a proxy timeout.

### Audit engine layers

**Layer 1 — fast HTTP + DOM parse** (`packages/seo-core`, no browser required)

| Module | What it measures |
|---|---|
| SEO Analysis | title/meta length, canonical, headings, word count, image alt, keyword density, SERP snippet |
| Site Compliance | HTTPS, redirect chain, robots.txt (RFC 9309), XML sitemap, mixed content, soft-404 |
| Links | broken links (concurrency-limited), internal/external ratio, anchor text, rel attributes |
| Social Results | Open Graph + Twitter Card validation, `og:image` reachability, share-card preview |
| Local SEO | LocalBusiness/Organization JSON-LD, NAP consistency, hreflang, contact links |
| Technology | CMS, framework, server, CDN, analytics from headers/cookies/assets |
| SEO Strategy | rich-result schema coverage, breadcrumbs, internal linking, text-to-HTML ratio |
| Keywords Rankings | on-page TF-IDF baseline; live SERP/GSC when configured |
| Domain Analytics | DNS records, TLS certificate, registrable domain, external adapters |

**Layer 2 — rendered measurement**

| Module | Source |
|---|---|
| PageSpeed | Google PageSpeed Insights API v5 (CrUX field + Lighthouse lab), mobile + desktop |
| Accessibility | Playwright headless Chrome + `@axe-core/playwright` (WCAG 2.1 A/AA), mobile + desktop |

---

## Scoring

Rules live in [`seo-rules.config.json`](./seo-rules.config.json) — editable without touching engine code.

Weights (must sum to 100):

| Module | Weight |
|---|---|
| SEO Analysis | 20% |
| Site Compliance | 20% |
| PageSpeed | 20% |
| Links | 10% |
| Accessibility | 10% |
| Social Results | 5% |
| Local SEO | 5% |
| Technology | 5% |
| SEO Strategy | 5% |
| Domain Analytics | informational (0%) |
| Keywords Rankings | informational (0%) |
| Summary | derived (0%) |

```
overall = round( Σ(moduleScore × weight) / Σ(weights) )
```

only over modules that produced a **numeric** score. Bands: **≥70 good**, **40–69 needs improvement**, **<40 poor**.

### Honest data provenance

Every module carries a `dataStatus`:

| Status | Meaning |
|---|---|
| `live` | measured directly against the target site |
| `live_api` | a third-party API responded |
| `baseline_fallback` | derived locally because an external API is unavailable |
| `not_configured` | required API key / integration is missing |
| `error` | module crashed; isolated so the rest of the audit still completes |

**No fallback ever fakes a measurement.** When `PAGESPEED_API_KEY` is absent, the PageSpeed module reports `score: null` and is excluded from the overall score; its HTTP-header diagnostics still appear as clearly-labelled `baseline_fallback` items. The same applies to unconfigured WHOIS/Domain-Authority/Traffic/SERP/GSC adapters.

Item statuses are always one of `pass | warning | error | not_configured`.

---

## API

Base URL: `http://localhost:4000`

| Method | Route | Description |
|---|---|---|
| `GET` | `/health` | Service + DB health, rules version |
| `GET` | `/api/config` | Active weights, bands, integration flags |
| `POST` | `/api/audits` | Create audit. Body: `{ "url": "example.com" }` → `202` |
| `GET` | `/api/audits` | Recent audits (`?limit=&offset=`) |
| `GET` | `/api/audits/:id` | Full report once completed, else status stub |
| `GET` | `/api/audits/:id/progress` | Polling snapshot + event log |
| `GET` | `/api/audits/:id/events` | SSE stream (`progress` / `complete` / `failed`) |
| `GET` | `/api/audits/:id/modules/:moduleId` | Single module slice |
| `GET` | `/api/audits/:id/export` | JSON download (`?format=md` for a fix-focused Markdown report) |
| `DELETE` | `/api/audits/:id` | Delete audit |
| `POST` | `/api/maintenance/prune` | Delete audits older than `days` |

### Create an audit

```bash
curl -X POST http://localhost:4000/api/audits \
  -H 'Content-Type: application/json' \
  -d '{"url":"example.com"}'
```

```json
{
  "auditId": "7dd694a6-276c-4a36-9e35-4c914e3533f7",
  "url": "https://example.com/",
  "status": "queued",
  "progressUrl": "/api/audits/7dd694a6-.../progress",
  "reportUrl": "/api/audits/7dd694a6-..."
}
```

### Report shape (abridged)

```jsonc
{
  "id": "…",
  "url": "https://example.com/",
  "finalUrl": "https://example.com/",
  "domain": "example.com",
  "status": "completed",
  "score": 88,
  "grade": "B",
  "durationMs": 20400,
  "modules": {
    "seoAnalysis": {
      "id": "seoAnalysis",
      "title": "SEO Analysis",
      "score": 94,
      "weight": 20,
      "scored": true,
      "dataStatus": "live",
      "counts": { "passed": 8, "warnings": 1, "errors": 0, "notConfigured": 0 },
      "items": [
        {
          "id": "seo.title",
          "label": "Title tag",
          "status": "pass",
          "message": "Title is 47 characters (ideal 30–60).",
          "recommendation": "…",
          "details": { "…": "…" }
        }
      ],
      "data": { /* module-specific payload */ }
    }
    // … 11 more modules
  },
  "topPriorities": [
    {
      "id": "…",
      "module": "siteCompliance",
      "severity": "error",
      "impact": "high",
      "impactScore": 96,
      "title": "robots.txt accessible & valid",
      "message": "…",
      "recommendation": "…"
    }
  ],
  "scoring": {
    "formula": "overall = round(Σ(moduleScore × weight) / Σ(weights)) over modules with numeric scores",
    "weights": { "seoAnalysis": 20, "siteCompliance": 20, "pageSpeed": 20 },
    "moduleScores": { "seoAnalysis": 94, "pageSpeed": null },
    "excludedModules": ["summary", "domainAnalytics", "pageSpeed", "keywordsRankings"],
    "dataSources": { "seoAnalysis": "live", "pageSpeed": "not_configured" }
  },
  "meta": {
    "userAgent": "…",
    "rulesVersion": "1.0.0",
    "engineVersion": "1.0.0",
    "allowInternalTargets": false
  }
}
```

---

## Dashboard

`apps/web` — Next.js 16 App Router, TypeScript, Tailwind CSS v4, Lucide icons.

- **Two-column layout**: report content (~75%) + sticky 280 px sidebar.
- **Sidebar**: "Report Navigation" with a score pill and status dot (green ≥70, yellow 40–69, red <40), 12 module links with active mint `#10B981` accent, then "Check Another Site" with a rounded input and a full-width purple **Check** button (`#A78BFA` → hover `#8B5CF6`).
- **Live progress**: SSE with polling fallback; the report swaps in place when the new audit completes.
- **Sections**: summary gauge + pass/warn/error tiles + expandable Actionable Issues, SERP snippet preview, social share-card preview, PageSpeed LCP/INP/CLS cards with Mobile/Desktop toggle, accessibility violation cards, and filterable/searchable tables (All / Error / Warning / Pass).
- **Exports**: JSON (client-side blob), Markdown (`?format=md`, "Need to fix" report) and PDF (`jsPDF`, generated in the browser).
- **Responsive**: sidebar becomes a slide-over drawer below `lg`; tables scroll inside their own containers.

---

## Security

- **Input normalization** — `example.com` → `https://example.com/`; rejects non-HTTP(S) schemes.
- **SSRF protection** — every hostname is resolved and validated against private/internal IPv4/IPv6 ranges, blocked hostnames and blocked ports *before* connecting. The resolved IP is pinned for the request, defeating DNS rebinding.
- **Escape hatch** — `ALLOW_INTERNAL_TARGETS=true` for local testing only.
- **Clear User-Agent** — configurable in `seo-rules.config.json`.
- **Timeouts** — 10 s per request (configurable), bounded redirect chains, bounded response size.
- **Concurrency** — link checks capped (default 5).
- **Isolation** — each module is wrapped in try/catch; a failure produces `dataStatus: "error"` with the rest of the report intact.
- **Browser sandbox** — the Playwright page runs with `bypassCSP` and `ignoreHTTPSErrors` but private-network sub-resource requests are blocked.
- **CORS** — explicit allowlist via `CORS_ORIGIN`; in development any `localhost` / `127.0.0.1` origin is accepted so `next dev` can pick a free port.

---

## Configuration

All thresholds, weights, patterns and security lists are in `seo-rules.config.json`. Set `SEO_RULES_PATH` to load an alternative file. The rules are validated at load time — `scoring.weights` must sum to 100.

### Environment variables

| Variable | Default | Purpose |
|---|---|---|
| `DATABASE_URL` | `postgres://root:root@localhost:5432/seo_audit` | PostgreSQL connection |
| `REDIS_URL` | `redis://localhost:6379` | Redis for BullMQ |
| `API_PORT` / `API_HOST` | `4000` / `0.0.0.0` | Fastify bind |
| `CORS_ORIGIN` | `http://localhost:3001` | Comma-separated allowlist (`*` = any) |
| `ALLOW_INTERNAL_TARGETS` | `false` | Permit localhost/private IP targets |
| `WORKER_CONCURRENCY` | `2` | Parallel audits per worker |
| `CHROME_PATH` | system Chrome | Browser used for the axe-core scan |
| `PAGESPEED_API_KEY` | — | Enables real Core Web Vitals |
| `SERPAPI_KEY` | — | Live keyword rankings |
| `GSC_SERVICE_ACCOUNT_FILE`, `GSC_SERVICE_ACCOUNT_JSON` | — | Search Console via service account (auto-refreshing token) |
| `GSC_OAUTH_CLIENT_ID`, `GSC_OAUTH_CLIENT_SECRET`, `GSC_OAUTH_REFRESH_TOKEN` (or `GSC_OAUTH_JSON`) | — | Search Console via OAuth refresh token — no per-user invitation needed |
| `GSC_SITE_URL` | auto-discovered | Pin the property, e.g. `sc-domain:example.com` |
| `GSC_ACCESS_TOKEN` | — | Legacy static token (~1h, no auto-refresh) |
| `WHOIS_API_KEY`, `WHOIS_API_URL` | — | WHOIS adapter |
| `DOMAIN_AUTHORITY_API_KEY`, `DOMAIN_AUTHORITY_API_URL` | — | Domain Authority adapter |
| `TRAFFIC_API_KEY`, `TRAFFIC_API_URL` | — | Traffic-estimate adapter |
| `NEXT_PUBLIC_API_URL` | `http://localhost:4000` | API base URL used by the web app |

### Google Search Console setup

GSC needs a credential, not just a key. There are two long-lived paths; both
mint access tokens automatically, so there is no hourly manual refresh.

#### Option A — service account (recommended)

1. Create a project at [console.cloud.google.com](https://console.cloud.google.com) and
   enable **Google Search Console API** (APIs & Services → Library).
2. Create a service account (IAM & Admin → Service Accounts) and download a
   JSON key (Keys → Add key → Create new key → JSON).
3. In Search Console → **Settings → Users and permissions → Add user**, add the
   service account email (`...@....iam.gserviceaccount.com`) with *Restricted*
   (read-only) permission.
4. Point the app at the key:

   ```bash
   GSC_SERVICE_ACCOUNT_FILE=/root/.gsc-service-account.json   # or
   GSC_SERVICE_ACCOUNT_JSON='{"type":"service_account",...}'  # inline or base64
   GSC_SITE_URL=sc-domain:example.com   # optional — auto-discovered when empty
   ```

#### Option B — OAuth refresh token (when GSC rejects the service account)

Search Console sometimes refuses service-account emails with *"email not found"*.
If that happens, use the Google account that already owns the property:

1. APIs & Services → Credentials → Create credentials → OAuth client ID →
   application type **Desktop app**. Note the client ID and secret.
2. Run the one-time helper on a machine with a browser:

   ```bash
   node scripts/gsc-oauth.mjs --client-id <id> --client-secret <secret>
   ```

   Open the printed URL, approve read-only access, and copy the printed
   `GSC_OAUTH_*` lines into `.env` (or collapse them into one `GSC_OAUTH_JSON`).
3. No "Add user" step is needed — the token belongs to an existing owner.

#### Verify

```bash
node scripts/check-gsc.mjs example.com
```

It mints a token, lists the visible properties, resolves the one for the
domain, and runs a real 28-day `searchAnalytics/query`.

`GSC_ACCESS_TOKEN` is still supported as a legacy fallback for a static OAuth
token, but it expires after ~1 hour and is never refreshed.

---

## Testing

```bash
pnpm test        # 196 vitest tests
```

Coverage focuses on the parts most likely to regress silently:

- **Parsers** — HTML extraction (title, meta, canonical, headings, images, links, social tags, JSON-LD, hreflang), robots.txt (RFC 9309 matching, wildcards, `$` anchors, bot-specific groups), sitemaps (urlset + sitemap index, malformed XML), keyword extraction (TF-IDF, stop words, density).
- **Security** — URL normalization, IPv4/IPv6 private-range detection, obfuscated IP forms (`0x7f.1`, decimal, octal), port blocking, redirect-target validation.
- **Scoring** — item counting, per-module scoring with `not_configured` handling, weighted overall score, grade bands, priority ranking, data-status aggregation.
- **Engine integration** — a real local HTTP server exercising all 12 modules with injected dependencies, verifying the report contract, module isolation and scoring transparency.

---

## Database schema

`apps/api/src/db/schema.sql` (idempotent, `IF NOT EXISTS`):

- `audits` — one row per audit: input/normalized/final URL, status, progress, score, grade, full JSON report, timings.
- `audit_modules` — normalized per-module rows (score, weight, data status, counts, payload).
- `audit_items` — normalized per-check rows (label, status, message, weight, recommendation, details).
- `audit_events` — append-only progress log powering SSE replay.

---

## Notes & limitations

- **PageSpeed without a key** returns `429` from Google's shared quota; set `PAGESPEED_API_KEY` for reliable results. Until then the module is excluded from scoring.
- **Playwright browsers** are not downloaded by default; the worker uses system Chrome (`CHROME_PATH`) and reports `not_configured` if no browser is available.
- **Single-page audits** — the tool audits the given URL plus its robots.txt/sitemap and the links found on that page. It does not crawl an entire site.
- **No authentication** — this is a local/internal tool. Put it behind a gateway or add auth before exposing it publicly.
