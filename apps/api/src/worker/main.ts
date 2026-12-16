import '../env.js';
import { Worker, type Job } from 'bullmq';
import {
  loadRules,
  runAudit,
  type AuditDependencies,
  type AuditProgressEvent,
  type AuditReport,
  type SeoRules,
} from '@seo-audit/core';
import { createRedisConnection, AUDIT_QUEUE_NAME, type AuditJobData } from '../queue/queue.js';
import {
  getAudit,
  markAuditFailed,
  markAuditRunning,
  recordProgress,
  saveAuditReport,
} from '../db/auditRepo.js';
import { pool } from '../db/client.js';
import { createPlaywrightAxeProvider, closeBrowser } from '../providers/playwrightAxe.js';

const WORKER_CONCURRENCY = Number(process.env.WORKER_CONCURRENCY ?? 2);
const rules: SeoRules = loadRules();

function buildDependencies(): AuditDependencies {
  return {
    axe: createPlaywrightAxeProvider(Number(process.env.AXE_TIMEOUT_MS ?? 20000)),
    // pageSpeed: omitted — the core module calls the PSI API directly when
    // PAGESPEED_API_KEY is set and falls back transparently otherwise.
  };
}

function log(auditId: string, message: string): void {
  console.log(`[worker ${new Date().toISOString()}] [${auditId.slice(0, 8)}] ${message}`);
}

async function processAudit(job: Job<AuditJobData>): Promise<void> {
  const { auditId, url } = job.data;
  log(auditId, `processing ${url} (attempt ${job.attemptsMade + 1})`);

  const existing = await getAudit(auditId);
  if (!existing) {
    log(auditId, 'audit row not found — skipping');
    return;
  }
  if (existing.status === 'completed') {
    log(auditId, 'already completed — skipping');
    return;
  }

  await markAuditRunning(auditId);

  let lastPersist = 0;
  const onProgress = (event: AuditProgressEvent) => {
    // Throttle DB writes: at most one every 250ms or when progress changes by >=5.
    const now = Date.now();
    if (now - lastPersist < 250 && event.progress < 100) return;
    lastPersist = now;
    recordProgress(event).catch((err) => log(auditId, `progress persist failed: ${String(err)}`));
  };

  try {
    const { report } = await runAudit({
      auditId,
      url,
      rules,
      env: process.env,
      deps: buildDependencies(),
      onProgress,
      logger: (msg) => log(auditId, msg),
    });

    await saveAuditReport(report as AuditReport);
    log(auditId, `completed — score ${report.score ?? '—'}/100 in ${report.durationMs}ms`);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown audit failure';
    log(auditId, `failed: ${message}`);
    await markAuditFailed(auditId, message);
    throw err;
  }
}

async function main(): Promise<void> {
  console.log('┌──────────────────────────────────────────────┐');
  console.log('│  SEO Audit Worker                            │');
  console.log(`│  concurrency: ${WORKER_CONCURRENCY}   rules v${rules.version}                  │`);
  console.log('└──────────────────────────────────────────────┘');

  const worker = new Worker<AuditJobData>(AUDIT_QUEUE_NAME, processAudit, {
    connection: createRedisConnection(),
    concurrency: WORKER_CONCURRENCY,
    lockDuration: 120_000,
  });

  worker.on('ready', () => console.log('[worker] ready and listening for jobs'));
  worker.on('failed', (job, err) => {
    console.error(`[worker] job ${job?.id ?? '?'} failed: ${err.message}`);
  });
  worker.on('error', (err) => console.error('[worker] error:', err.message));

  const shutdown = async (signal: string) => {
    console.log(`[worker] received ${signal}, shutting down…`);
    await worker.close();
    await closeBrowser();
    await pool.end();
    process.exit(0);
  };
  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
}

main().catch((err) => {
  console.error('[worker] fatal:', err);
  process.exit(1);
});
