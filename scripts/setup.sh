#!/usr/bin/env bash
# One-shot local setup for the SEO Audit Tool.
# Idempotent: safe to re-run.
set -euo pipefail

cd "$(dirname "$0")/.."
ROOT="$(pwd)"

say()  { printf '\033[1;36m▸ %s\033[0m\n' "$1"; }
ok()   { printf '\033[1;32m✓ %s\033[0m\n' "$1"; }
warn() { printf '\033[1;33m! %s\033[0m\n' "$1"; }
die()  { printf '\033[1;31m✗ %s\033[0m\n' "$1" >&2; exit 1; }

# ── 1. Prerequisites ──────────────────────────────────────────────────────────
say 'Checking prerequisites'
command -v node >/dev/null || die 'node is required (>= 20.18)'
command -v pnpm >/dev/null || die 'pnpm is required (npm i -g pnpm)'

NODE_MAJOR=$(node -p 'process.versions.node.split(".")[0]')
[ "$NODE_MAJOR" -ge 20 ] || die "Node >= 20 required (found $(node -v))"

if ! command -v docker >/dev/null 2>&1; then
  warn 'docker not found — make sure PostgreSQL and Redis are reachable at DATABASE_URL / REDIS_URL'
fi
ok "node $(node -v), pnpm $(pnpm -v)"

# ── 2. Environment file ───────────────────────────────────────────────────────
say 'Preparing environment'
if [ ! -f .env ]; then
  cp .env.example .env
  ok 'created .env from .env.example'
else
  ok '.env already exists (left untouched)'
fi

# Load DATABASE_URL / REDIS_URL from .env for the steps below
set -a
# shellcheck disable=SC1091
. ./.env
set +a

# ── 3. Install dependencies ───────────────────────────────────────────────────
say 'Installing workspace dependencies'
pnpm install
ok 'dependencies installed'

# ── 4. Start backing services (docker compose) ────────────────────────────────
compose_cmd=""
if command -v docker >/dev/null 2>&1 && [ -f docker-compose.yml ]; then
  if docker compose version >/dev/null 2>&1; then
    compose_cmd="docker compose"
  elif command -v docker-compose >/dev/null 2>&1; then
    compose_cmd="docker-compose"
  fi
fi

DB_USER_CHK="$(node -e "try{console.log(new URL(process.env.DATABASE_URL).username)}catch{console.log('root')}")"
DB_PASS_CHK="$(node -e "try{console.log(new URL(process.env.DATABASE_URL).password)}catch{console.log('root')}")"
DB_HOST_CHK="$(node -e "try{console.log(new URL(process.env.DATABASE_URL).hostname)}catch{console.log('localhost')}")"
DB_PORT_CHK="$(node -e "try{console.log(new URL(process.env.DATABASE_URL).port||'5432')}catch{console.log('5432')}")"
REDIS_HOST_CHK="$(node -e "try{console.log(new URL(process.env.REDIS_URL||'redis://localhost:6379').hostname)}catch{console.log('localhost')}")"
REDIS_PORT_CHK="$(node -e "try{console.log(new URL(process.env.REDIS_URL||'redis://localhost:6379').port||'6379')}catch{console.log('6379')}")"

postgres_reachable() {
  command -v psql >/dev/null 2>&1 || return 1
  PGPASSWORD="$DB_PASS_CHK" psql -h "$DB_HOST_CHK" -p "$DB_PORT_CHK" -U "$DB_USER_CHK" \
    -d postgres -tAc 'SELECT 1' >/dev/null 2>&1
}
redis_reachable() {
  command -v redis-cli >/dev/null 2>&1 || return 1
  redis-cli -h "$REDIS_HOST_CHK" -p "$REDIS_PORT_CHK" ping 2>/dev/null | grep -q PONG
}

say 'Checking backing services'
if postgres_reachable && redis_reachable; then
  ok 'PostgreSQL and Redis already running'
elif [ -n "$compose_cmd" ]; then
  say 'Starting PostgreSQL and Redis with docker compose'
  $compose_cmd up -d || warn 'docker compose could not start services (ports may already be in use)'
  for i in $(seq 1 30); do
    if postgres_reachable && redis_reachable; then break; fi
    [ "$i" -eq 30 ] && warn 'services did not become ready in time'
    sleep 1
  done
  ok 'services up'
else
  warn 'docker compose unavailable — assuming PostgreSQL and Redis are already running'
fi

if command -v psql >/dev/null 2>&1; then
  postgres_reachable || die "cannot reach PostgreSQL at $DB_HOST_CHK:$DB_PORT_CHK — start it with 'docker compose up -d' or point DATABASE_URL at a running instance"
  ok 'PostgreSQL reachable'
fi
if command -v redis-cli >/dev/null 2>&1; then
  redis_reachable || die "cannot reach Redis at $REDIS_HOST_CHK:$REDIS_PORT_CHK — start it with 'docker compose up -d' or point REDIS_URL at a running instance"
  ok 'Redis reachable'
fi

# ── 5. Create database if missing ─────────────────────────────────────────────
say 'Ensuring database exists'
DB_NAME="$(node -e "try{console.log(new URL(process.env.DATABASE_URL).pathname.slice(1))}catch{console.log('seo_audit')}")"
DB_USER="$(node -e "try{console.log(new URL(process.env.DATABASE_URL).username)}catch{console.log('root')}")"
DB_PASS="$(node -e "try{console.log(new URL(process.env.DATABASE_URL).password)}catch{console.log('root')}")"
DB_HOST="$(node -e "try{console.log(new URL(process.env.DATABASE_URL).hostname)}catch{console.log('localhost')}")"
DB_PORT="$(node -e "try{console.log(new URL(process.env.DATABASE_URL).port||'5432')}catch{console.log('5432')}")"

if command -v psql >/dev/null 2>&1; then
  if ! PGPASSWORD="$DB_PASS" psql -h "$DB_HOST" -p "$DB_PORT" -U "$DB_USER" -d postgres \
        -tAc "SELECT 1 FROM pg_database WHERE datname='$DB_NAME'" 2>/dev/null | grep -q 1; then
    PGPASSWORD="$DB_PASS" psql -h "$DB_HOST" -p "$DB_PORT" -U "$DB_USER" -d postgres \
      -c "CREATE DATABASE \"$DB_NAME\"" >/dev/null
    ok "created database $DB_NAME"
  else
    ok "database $DB_NAME already exists"
  fi
else
  warn "psql not found — create database \"$DB_NAME\" manually if it does not exist"
fi

# ── 6. Apply schema ───────────────────────────────────────────────────────────
say 'Applying database schema'
pnpm db:migrate
ok 'schema up to date'

# ── 7. Verify ─────────────────────────────────────────────────────────────────
say 'Running unit tests'
pnpm test

say 'Typechecking all packages'
pnpm typecheck

echo
ok 'Setup complete!'
cat <<'EOF'

  Start everything:
    pnpm dev            # api (4000) + worker + web (3001)

  Or individually:
    pnpm dev:api
    pnpm dev:worker
    pnpm dev:web

  Then open http://localhost:3001 and enter a domain.

  Optional integrations (add to .env):
    PAGESPEED_API_KEY   → real Core Web Vitals (CrUX + Lighthouse)
    SERPAPI_KEY         → live keyword rankings
    GSC_ACCESS_TOKEN + GSC_SITE_URL → Search Console query data
    WHOIS_API_KEY + WHOIS_API_URL   → WHOIS / registration data

  Notes:
    • CHROME_PATH overrides the system Chrome used for the axe-core scan.
    • ALLOW_INTERNAL_TARGETS=true permits auditing localhost/private IPs (dev only).
EOF
