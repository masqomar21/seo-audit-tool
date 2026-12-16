import { pool, query, withTransaction } from '../db/client.js';
import { MODULE_TITLES, type AuditProgressEvent, type AuditReport, type AuditStatus, type ModuleId } from '@seo-audit/core';
import type { AuditListItem, AuditRow } from '../types.js';
import { toListItem } from '../types.js';

export async function createAudit(input: { inputUrl: string; normalizedUrl: string; domain: string }): Promise<AuditRow> {
  const { rows } = await query<AuditRow>(
    `INSERT INTO audits (input_url, normalized_url, domain, status, progress, message)
     VALUES ($1, $2, $3, 'queued', 0, 'Audit queued')
     RETURNING *`,
    [input.inputUrl, input.normalizedUrl, input.domain],
  );
  return rows[0]!;
}

export async function getAudit(id: string): Promise<AuditRow | null> {
  const { rows } = await query<AuditRow>('SELECT * FROM audits WHERE id = $1', [id]);
  return rows[0] ?? null;
}

export async function listAudits(limit = 20, offset = 0): Promise<AuditListItem[]> {
  const { rows } = await query<AuditRow>(
    `SELECT * FROM audits ORDER BY created_at DESC LIMIT $1 OFFSET $2`,
    [Math.min(limit, 100), offset],
  );
  return rows.map(toListItem);
}

export async function markAuditRunning(id: string): Promise<void> {
  await query(
    `UPDATE audits
     SET status = 'running', progress = 1, started_at = COALESCE(started_at, NOW()), message = 'Audit started'
     WHERE id = $1 AND status IN ('queued', 'running')`,
    [id],
  );
}

export async function recordProgress(event: AuditProgressEvent): Promise<void> {
  await withTransaction(async (client) => {
    await client.query(
      `UPDATE audits SET progress = $2, current_module = $3, message = $4, status = $5
       WHERE id = $1 AND status IN ('queued', 'running')`,
      [event.auditId, event.progress, event.currentModule, event.message, event.status === 'completed' ? 'running' : event.status],
    );
    await client.query(
      `INSERT INTO audit_events (audit_id, status, progress, current_module, message)
       VALUES ($1, $2, $3, $4, $5)`,
      [event.auditId, event.status, event.progress, event.currentModule, event.message],
    );
  });
}

export async function saveAuditReport(report: AuditReport): Promise<void> {
  await withTransaction(async (client) => {
    await client.query(
      `UPDATE audits
       SET status = 'completed', progress = 100, score = $2, grade = $3, report = $4,
           final_url = $5, domain = $6, duration_ms = $7, completed_at = NOW(),
           message = $8, current_module = NULL, error = NULL
       WHERE id = $1`,
      [
        report.id,
        report.score,
        report.grade,
        JSON.stringify(report),
        report.finalUrl,
        report.domain,
        report.durationMs,
        `Audit complete — score ${report.score ?? '—'}/100`,
      ],
    );

    // Normalized module rows
    for (const module of Object.values(report.modules)) {
      if (!module) continue;
      await client.query(
        `INSERT INTO audit_modules
           (audit_id, module_id, title, score, weight, data_status, passed, warnings, errors, not_configured, duration_ms, data, error)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)
         ON CONFLICT (audit_id, module_id) DO UPDATE SET
           score = EXCLUDED.score, data_status = EXCLUDED.data_status,
           passed = EXCLUDED.passed, warnings = EXCLUDED.warnings,
           errors = EXCLUDED.errors, not_configured = EXCLUDED.not_configured,
           data = EXCLUDED.data, error = EXCLUDED.error`,
        [
          report.id,
          module.id,
          module.title,
          module.score,
          module.weight,
          module.dataStatus,
          module.counts.passed,
          module.counts.warnings,
          module.counts.errors,
          module.counts.notConfigured,
          module.durationMs,
          module.data === null || module.data === undefined ? null : JSON.stringify(module.data),
          module.error ?? null,
        ],
      );

      for (const item of module.items) {
        await client.query(
          `INSERT INTO audit_items (audit_id, module_id, item_id, label, status, message, weight, recommendation, details)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
          [
            report.id,
            module.id,
            item.id,
            item.label,
            item.status,
            item.message,
            item.weight ?? 1,
            item.recommendation ?? null,
            item.details ? JSON.stringify(item.details) : null,
          ],
        );
      }
    }
  });
}

export async function markAuditFailed(id: string, error: string): Promise<void> {
  await query(
    `UPDATE audits SET status = 'failed', error = $2, message = $2, completed_at = NOW() WHERE id = $1`,
    [id, error],
  );
}

export async function getProgress(auditId: string): Promise<{
  status: AuditStatus;
  progress: number;
  currentModule: string | null;
  message: string;
  score: number | null;
  error: string | null;
  events: AuditProgressEvent[];
} | null> {
  const audit = await getAudit(auditId);
  if (!audit) return null;
  const { rows: events } = await query<{
    status: string;
    progress: number;
    current_module: string | null;
    message: string | null;
    created_at: Date;
  }>(
    `SELECT status, progress, current_module, message, created_at
     FROM audit_events WHERE audit_id = $1 ORDER BY id ASC LIMIT 500`,
    [auditId],
  );

  const completedModules = new Set<ModuleId>();
  const titleToId = new Map(Object.entries(MODULE_TITLES).map(([id, title]) => [title, id as ModuleId]));
  const snapshots: ModuleId[][] = [];

  for (const e of events) {
    // Progress messages for finished modules look like "<Module title> complete"
    const match = e.message?.match(/^(.+) complete$/);
    if (match && match[1]) {
      const id = titleToId.get(match[1]);
      if (id) completedModules.add(id);
    }
    snapshots.push([...completedModules]);
  }
  // If no per-module events were recorded (e.g. throttled), fall back to the
  // modules present in the stored report for the final state only.
  if (audit.report && completedModules.size === 0) {
    const all = Object.values(audit.report.modules)
      .filter((m): m is NonNullable<typeof m> => Boolean(m))
      .map((m) => m.id);
    for (let i = 0; i < snapshots.length; i++) snapshots[i] = all;
  }

  return {
    status: audit.status,
    progress: audit.progress,
    currentModule: audit.current_module,
    message: audit.message ?? '',
    score: audit.score,
    error: audit.error,
    events: events.map((e, i) => ({
      auditId,
      status: e.status as AuditStatus,
      progress: e.progress,
      currentModule: e.current_module as ModuleId | null,
      completedModules: snapshots[i] ?? [],
      message: e.message ?? '',
      timestamp: e.created_at.toISOString(),
    })),
  };
}

/** Deletes audits older than N days (called by a maintenance job/cron). */
export async function pruneOldAudits(days = 30): Promise<number> {
  const res = await pool.query(`DELETE FROM audits WHERE created_at < NOW() - ($1 || ' days')::interval`, [String(days)]);
  return res.rowCount ?? 0;
}
