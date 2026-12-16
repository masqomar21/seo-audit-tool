-- ─────────────────────────────────────────────────────────────────────────────
-- SEO Audit Tool — PostgreSQL schema
-- Run with: pnpm db:migrate
-- ─────────────────────────────────────────────────────────────────────────────

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- One row per audit request. Status transitions:
-- queued → running → completed | failed
CREATE TABLE IF NOT EXISTS audits (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  input_url       TEXT        NOT NULL,
  normalized_url  TEXT        NOT NULL,
  final_url       TEXT,
  domain          TEXT,
  status          TEXT        NOT NULL DEFAULT 'queued'
                    CHECK (status IN ('queued', 'running', 'completed', 'failed')),
  progress        SMALLINT    NOT NULL DEFAULT 0 CHECK (progress BETWEEN 0 AND 100),
  current_module  TEXT,
  message         TEXT,
  score           SMALLINT    CHECK (score IS NULL OR (score BETWEEN 0 AND 100)),
  grade           TEXT        CHECK (grade IS NULL OR grade IN ('A', 'B', 'C', 'D', 'F')),
  report          JSONB,
  error           TEXT,
  rules_version   TEXT,
  user_agent      TEXT,
  duration_ms     INTEGER,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  started_at      TIMESTAMPTZ,
  completed_at    TIMESTAMPTZ,
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_audits_status      ON audits (status);
CREATE INDEX IF NOT EXISTS idx_audits_domain      ON audits (domain);
CREATE INDEX IF NOT EXISTS idx_audits_created_at  ON audits (created_at DESC);

-- Normalized per-module results, so the dashboard can query individual
-- modules without loading the full JSONB report, and for analytics later.
CREATE TABLE IF NOT EXISTS audit_modules (
  id              BIGSERIAL PRIMARY KEY,
  audit_id        UUID        NOT NULL REFERENCES audits(id) ON DELETE CASCADE,
  module_id       TEXT        NOT NULL,
  title           TEXT        NOT NULL,
  score           SMALLINT    CHECK (score IS NULL OR (score BETWEEN 0 AND 100)),
  weight          SMALLINT    NOT NULL DEFAULT 0,
  data_status     TEXT        NOT NULL DEFAULT 'live'
                    CHECK (data_status IN ('live', 'live_api', 'baseline_fallback', 'not_configured', 'error')),
  passed          INTEGER     NOT NULL DEFAULT 0,
  warnings        INTEGER     NOT NULL DEFAULT 0,
  errors          INTEGER     NOT NULL DEFAULT 0,
  not_configured  INTEGER     NOT NULL DEFAULT 0,
  duration_ms     INTEGER,
  data            JSONB,
  error           TEXT,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (audit_id, module_id)
);

CREATE INDEX IF NOT EXISTS idx_audit_modules_audit ON audit_modules (audit_id);

-- Individual check items, one row per rule finding. Enables historical
-- trend queries ("how often does this rule fail across audits?").
CREATE TABLE IF NOT EXISTS audit_items (
  id              BIGSERIAL PRIMARY KEY,
  audit_id        UUID        NOT NULL REFERENCES audits(id) ON DELETE CASCADE,
  module_id       TEXT        NOT NULL,
  item_id         TEXT        NOT NULL,
  label           TEXT        NOT NULL,
  status          TEXT        NOT NULL CHECK (status IN ('pass', 'warning', 'error', 'not_configured')),
  message         TEXT,
  weight          NUMERIC(6,2) NOT NULL DEFAULT 1,
  recommendation  TEXT,
  details         JSONB,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_audit_items_audit  ON audit_items (audit_id);
CREATE INDEX IF NOT EXISTS idx_audit_items_item   ON audit_items (item_id, status);

-- Append-only progress log; the API polls this for SSE / progress endpoints.
CREATE TABLE IF NOT EXISTS audit_events (
  id              BIGSERIAL PRIMARY KEY,
  audit_id        UUID        NOT NULL REFERENCES audits(id) ON DELETE CASCADE,
  status          TEXT        NOT NULL,
  progress        SMALLINT    NOT NULL DEFAULT 0,
  current_module  TEXT,
  message         TEXT,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_audit_events_audit ON audit_events (audit_id, id);

-- Auto-update updated_at
CREATE OR REPLACE FUNCTION set_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_audits_updated_at ON audits;
CREATE TRIGGER trg_audits_updated_at
  BEFORE UPDATE ON audits
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
