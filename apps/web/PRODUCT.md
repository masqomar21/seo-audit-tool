# Product

<!-- impeccable:product-schema 1 -->

> **Provenance.** Statements marked **[confirmed]** are answers the user gave
> during the init interview and are binding. Everything else describes the
> shipped repository (README, `seo-rules.config.json`, `packages/seo-core`,
> `apps/web/src`) and is descriptive, not a commitment — it changes if the code
> changes. No customers, testimonials, benchmarks, pricing, or logo assets
> exist; do not fabricate them.

## Platform

web

## Users

**[confirmed]** Primary user: a **solo SEO consultant or freelancer**, running
this tool self-hosted.

**[confirmed]** The audit is a **pre-pitch diagnostic** — run to assess a
prospect's site before proposing work.

Not established: how often they run audits, whether they also use it for
recurring health checks, whether anyone else uses the output, and what their
environment looks like beyond "self-hosted".

## Product Purpose

Enter a domain and receive a technical SEO audit: a weighted 0–100 score, a
12-module breakdown, and a ranked list of actionable issues.

Success, as the shipped product defines it: the report states the overall
health, ranks the fixes that matter most by impact, and marks which findings
are real measurements versus local approximations. The repository's stated
bar is that a missing measurement is reported as missing rather than
substituted.

## Positioning

The mechanism the repository leans on: **data provenance is explicit**. Every
module carries a `dataStatus` (`live`, `live_api`, `baseline_fallback`,
`not_configured`, `error`), and the overall score is computed only over modules
that returned a numeric score. When a third-party API key is absent — PageSpeed
Insights, SERP, GSC, WHOIS, Domain Authority, traffic — the module says so, is
excluded from the score, and any local approximation is labelled
`baseline_fallback`.

Second mechanism: **the rules are data, not code.** Thresholds, weights,
patterns and security lists live in one editable `seo-rules.config.json`.

No competitive claim has been confirmed. Do not add one.

## Operating Context

Repository facts:

- Self-hosted pnpm monorepo: `packages/seo-core` (audit engine, no I/O framework
  deps), `apps/api` (Fastify REST API + BullMQ worker + PostgreSQL), `apps/web`
  (Next.js App Router dashboard), Redis for the queue, local Chrome for the
  accessibility scan.
- Async by design: `POST /api/audits` returns `202` and a job id; the worker
  runs Layer 1 (HTTP + DOM parse) and Layer 2 (Playwright + axe-core, PageSpeed
  Insights v5), streaming progress over SSE with a polling fallback. Audits
  routinely take 10–30 s.
- Scope is a single page plus its robots.txt, XML sitemap, and the links found
  on that page. It is not a site crawler.
- Reports are read as a long document: summary gauge and tiles first, then 12
  module sections reachable from a sticky sidebar, then exports to JSON
  (client-side blob) and PDF (jsPDF in the browser).
- Audits are stored in PostgreSQL and listed as "recent audits" on the home
  page; a maintenance endpoint prunes old rows.

## Capabilities and Constraints

**Modules (12) and their weights** — weights sum to 100 and are validated at
load time:

| Module | Weight | Layer |
|---|---|---|
| SEO Analysis | 20 | 1 — HTTP + DOM |
| Site Compliance | 20 | 1 |
| PageSpeed | 20 | 2 — PSI API v5 |
| Links | 10 | 1 |
| Accessibility | 10 | 2 — Playwright + axe-core (WCAG 2.1 A/AA, mobile + desktop) |
| Social Results | 5 | 1 |
| Local SEO | 5 | 1 |
| Technology | 5 | 1 |
| SEO Strategy | 5 | 1 |
| Domain Analytics | 0 (informational) | 1 |
| Keywords Rankings | 0 (informational) | 1 |
| Summary | derived | — |

- Overall score = `round(Σ(moduleScore × weight) / Σ(weights))` over modules with
  a numeric score. Bands: ≥70 good, 40–69 needs improvement, <40 poor.
- Item statuses are always one of `pass | warning | error | not_configured`;
  modules are isolated in try/catch so one failure cannot sink the report.
- Security is a constraint, not a feature: every target hostname is resolved and
  validated against private/internal IPv4/IPv6 ranges, blocked hostnames,
  blocked CIDRs and blocked ports before connecting, and the resolved IP is
  pinned to defeat DNS rebinding. `ALLOW_INTERNAL_TARGETS=true` is a
  local-testing escape hatch only.
- No authentication. **[confirmed]** this is a self-hosted local/internal tool
  and is expected to sit behind a gateway if exposed. Accounts, billing,
  multi-tenancy and per-user history are **not** part of the product.
- Single-page audits only; no full-site crawl, no historical trend storage, no
  scheduled/recurring runs.
- Optional integrations are all key-gated: `PAGESPEED_API_KEY`, `SERPAPI_KEY`,
  `GSC_ACCESS_TOKEN`/`GSC_SITE_URL`, `WHOIS_API_KEY`,
  `DOMAIN_AUTHORITY_API_KEY`, `TRAFFIC_API_KEY`.
- Terminology in use: module, item, status, weight, `dataStatus`, "actionable
  issues" / "top priorities", provenance labels (`Live measurement`,
  `Baseline fallback`, `Not configured`).

**Open / undecided:** no custom brand assets, logo, or wordmark exist beyond
the letter mark in the header; whether the report should support dark mode is
undecided; deployment target beyond local/Docker Compose is undecided.

## Brand Commitments

- **[confirmed]** Name: **SEO Audit Tool** — final, not a placeholder.
- **[confirmed]** Voice: plain, technical, evidence-first. Copy states what was
  measured and what was not; it does not hedge, hype, or use marketing
  superlatives. "Baseline fallback" and "not configured" are said out loud
  rather than hidden.
- **[confirmed]** The tool audits accessibility, so its own interface is held
  to the same WCAG 2.1 AA bar it reports on, as a binding commitment.

## Evidence on Hand

- Real product surfaces in `apps/web/src/components`: SERP snippet preview with
  pixel-width truncation, OG/Twitter share-card preview, weighted score gauge,
  per-module weight column, provenance badges, expandable issue table with
  recommendation + evidence + raw details, PageSpeed LCP/INP/CLS cards with
  mobile/desktop split, axe violation cards.
- 161 vitest tests in `packages/seo-core/tests` (verified by running
  `pnpm test`), including a real local HTTP server exercising all 12 modules
  with injected dependencies.
- `seo-rules.config.json` — the live threshold/weight/pattern source of truth,
  `version: 1.0.0`.
- `README.md` — the authoritative description of architecture, scoring, API
  routes, env vars and known limitations.
- `apps/web/.impeccable/audit/2026-12-16T10-31-38Z__apps-web.md` — prior design
  audit (21 findings, since addressed in commit `7045849`).

**Absent, must not be fabricated:** no customers, no testimonials, no case
studies, no benchmark numbers, no pricing, no press, no logo/screenshot assets.

## Product Principles

Derived — not user-ratified. These are inferred from the confirmed answers
above and the shipped mechanism; revise them if they misstate the intent.

1. **Never fake a measurement.** Missing data is reported as missing and
   excluded from the score; an approximation is always labelled as one.
2. **The report has to leave the tool.** Anything shown on screen is exportable;
   the JSON shape is part of the contract.
3. **The rules belong to the consultant.** Thresholds and weights are
   configuration, editable without a code change.

## Accessibility & Inclusion

- **[confirmed]** The dashboard holds itself to WCAG 2.1 A/AA as a binding
  commitment, matching the standard its own Accessibility module reports on:
  keyboard operability, visible focus, ≥4.5:1 text contrast, a legible type
  floor, and `prefers-reduced-motion` support.
- Reports are long and numeric; status must never be carried by color alone
  (icon + label alongside every pass/warning/error state).
