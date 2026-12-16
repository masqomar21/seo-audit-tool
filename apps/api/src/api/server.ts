import '../env.js';
import Fastify, { type FastifyInstance, type FastifyReply, type FastifyRequest } from 'fastify';
import cors from '@fastify/cors';
import { z } from 'zod';
import { loadRules, normalizeInputUrl, validateTargetUrl, buildSsrfOptionsFromRules, renderAuditMarkdown } from '@seo-audit/core';
import {
  createAudit,
  getAudit,
  getProgress,
  listAudits,
  pruneOldAudits,
} from '../db/auditRepo.js';
import { pool } from '../db/client.js';
import { closeQueue, enqueueAudit } from '../queue/queue.js';
import { toListItem } from '../types.js';

const PORT = Number(process.env.API_PORT ?? 4000);
const HOST = process.env.API_HOST ?? '0.0.0.0';

/**
 * Comma-separated allowlist. `*` allows any origin (dev only). When unset we
 * accept any localhost/127.0.0.1 origin so `next dev` can pick any free port,
 * and fall back to the documented default.
 */
const CORS_ORIGIN = process.env.CORS_ORIGIN ?? 'http://localhost:3001';
const CORS_ALLOWLIST = CORS_ORIGIN.split(',')
  .map((s) => s.trim())
  .filter(Boolean);

function isOriginAllowed(origin: string | undefined): boolean {
  if (!origin) return true; // same-origin / curl
  if (CORS_ALLOWLIST.includes('*')) return true;
  if (CORS_ALLOWLIST.includes(origin)) return true;
  if (process.env.NODE_ENV !== 'production') {
    try {
      const { hostname } = new URL(origin);
      if (hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '[::1]') return true;
    } catch { /* malformed origin */ }
  }
  return false;
}

const rules = loadRules();

const createAuditSchema = z.object({
  url: z.string().min(1, 'URL is required').max(2048),
});

const listQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(20),
  offset: z.coerce.number().int().min(0).default(0),
});

export function buildServer(): FastifyInstance {
  const app = Fastify({
    logger: {
      level: process.env.LOG_LEVEL ?? 'info',
      transport: process.env.NODE_ENV === 'production' ? undefined : undefined,
    },
    bodyLimit: 64 * 1024,
  });

  app.register(cors, {
    origin: (origin, callback) => {
      callback(null, isOriginAllowed(origin));
    },
    methods: ['GET', 'POST', 'DELETE', 'OPTIONS'],
    credentials: false,
  });

  /* ── Health ── */
  app.get('/health', async () => {
    let db = false;
    try {
      await pool.query('SELECT 1');
      db = true;
    } catch { /* db down */ }
    return { status: 'ok', db, rulesVersion: rules.version, timestamp: new Date().toISOString() };
  });

  app.get('/api/config', async () => ({
    rulesVersion: rules.version,
    weights: rules.scoring.weights,
    bands: rules.scoring.bands,
    allowInternalTargets: buildSsrfOptionsFromRules(rules, process.env).allowInternalTargets,
    integrations: {
      pageSpeed: Boolean(process.env.PAGESPEED_API_KEY),
      serpApi: Boolean(process.env.SERPAPI_KEY),
      gsc: Boolean(
        process.env.GSC_SERVICE_ACCOUNT_JSON?.trim() ||
          process.env.GSC_SERVICE_ACCOUNT_FILE?.trim() ||
          process.env.GSC_OAUTH_JSON?.trim() ||
          (process.env.GSC_OAUTH_CLIENT_ID?.trim() &&
            process.env.GSC_OAUTH_CLIENT_SECRET?.trim() &&
            process.env.GSC_OAUTH_REFRESH_TOKEN?.trim()) ||
          process.env.GSC_ACCESS_TOKEN?.trim(),
      ),
      whois: Boolean(process.env.WHOIS_API_KEY && process.env.WHOIS_API_URL),
    },
  }));

  /* ── POST /api/audits — create + enqueue ── */
  app.post('/api/audits', async (request: FastifyRequest, reply: FastifyReply) => {
    const parsed = createAuditSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({
        error: 'VALIDATION_ERROR',
        message: 'A valid "url" field is required.',
        details: parsed.error.flatten(),
      });
    }

    const normalized = normalizeInputUrl(parsed.data.url);
    if (!normalized.ok || !normalized.url) {
      return reply.code(400).send({ error: 'INVALID_URL', message: normalized.error ?? 'Invalid URL' });
    }

    const ssrf = buildSsrfOptionsFromRules(rules, process.env);
    const check = validateTargetUrl(normalized.url, ssrf);
    if (!check.allowed) {
      return reply.code(400).send({ error: 'BLOCKED_TARGET', message: check.reason ?? 'Target is blocked by SSRF policy' });
    }

    const domain = new URL(normalized.url).hostname;
    const row = await createAudit({ inputUrl: parsed.data.url.trim(), normalizedUrl: normalized.url, domain });
    await enqueueAudit({ auditId: row.id, url: normalized.url });

    return reply.code(202).send({
      auditId: row.id,
      url: normalized.url,
      status: row.status,
      progressUrl: `/api/audits/${row.id}/progress`,
      reportUrl: `/api/audits/${row.id}`,
    });
  });

  /* ── GET /api/audits — list recent ── */
  app.get('/api/audits', async (request) => {
    const parsed = listQuerySchema.safeParse(request.query);
    const { limit, offset } = parsed.success ? parsed.data : { limit: 20, offset: 0 };
    const items = await listAudits(limit, offset);
    return { items, limit, offset };
  });

  /* ── GET /api/audits/:id — full report (or status) ── */
  app.get('/api/audits/:id', async (request: FastifyRequest<{ Params: { id: string } }>, reply) => {
    const { id } = request.params;
    if (!isUuid(id)) return reply.code(400).send({ error: 'INVALID_ID', message: 'Audit id must be a UUID' });

    const row = await getAudit(id);
    if (!row) return reply.code(404).send({ error: 'NOT_FOUND', message: 'Audit not found' });

    if (row.status !== 'completed' || !row.report) {
      return reply.code(200).send({
        auditId: row.id,
        status: row.status,
        progress: row.progress,
        score: row.score,
        error: row.error,
        message: row.message,
        report: null,
      });
    }

    return reply.code(200).send({ ...row.report, auditId: row.id, status: row.status });
  });

  /* ── GET /api/audits/:id/progress — polling ── */
  app.get('/api/audits/:id/progress', async (request: FastifyRequest<{ Params: { id: string } }>, reply) => {
    const { id } = request.params;
    if (!isUuid(id)) return reply.code(400).send({ error: 'INVALID_ID', message: 'Audit id must be a UUID' });
    const progress = await getProgress(id);
    if (!progress) return reply.code(404).send({ error: 'NOT_FOUND', message: 'Audit not found' });
    return reply.send({ auditId: id, ...progress });
  });

  /* ── GET /api/audits/:id/events — Server-Sent Events ── */
  app.get('/api/audits/:id/events', async (request: FastifyRequest<{ Params: { id: string } }>, reply) => {
    const { id } = request.params;
    if (!isUuid(id)) return reply.code(400).send({ error: 'INVALID_ID', message: 'Audit id must be a UUID' });

    const row = await getAudit(id);
    if (!row) return reply.code(404).send({ error: 'NOT_FOUND', message: 'Audit not found' });

    reply.hijack();
    const requestOrigin = request.headers.origin;
    const sseCorsHeaders: Record<string, string> =
      requestOrigin && isOriginAllowed(requestOrigin)
        ? { 'Access-Control-Allow-Origin': requestOrigin, Vary: 'Origin' }
        : {};
    reply.raw.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
      ...sseCorsHeaders,
    });

    const send = (event: string, data: unknown) => {
      reply.raw.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    };

    let closed = false;
    request.raw.on('close', () => { closed = true; });

    let lastProgress = -1;
    let lastStatus = '';
    const started = Date.now();

    // Poll the database every 500ms and stream changes until terminal state.
    const interval = setInterval(async () => {
      if (closed) {
        clearInterval(interval);
        return;
      }
      try {
        const p = await getProgress(id);
        if (!p) {
          send('error', { message: 'Audit not found' });
          clearInterval(interval);
          reply.raw.end();
          return;
        }
        if (p.progress !== lastProgress || p.status !== lastStatus) {
          lastProgress = p.progress;
          lastStatus = p.status;
          send('progress', {
            auditId: id,
            status: p.status,
            progress: p.progress,
            currentModule: p.currentModule,
            message: p.message,
            score: p.score,
            timestamp: new Date().toISOString(),
          });
        }
        if (p.status === 'completed' || p.status === 'failed') {
          send(p.status === 'completed' ? 'complete' : 'failed', {
            auditId: id,
            status: p.status,
            score: p.score,
            error: p.error,
          });
          clearInterval(interval);
          reply.raw.end();
          return;
        }
        // Safety valve: 5 minutes max stream duration
        if (Date.now() - started > 5 * 60 * 1000) {
          send('timeout', { auditId: id, message: 'Stream timed out — poll /progress instead' });
          clearInterval(interval);
          reply.raw.end();
        }
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Stream error';
        send('error', { message });
        clearInterval(interval);
        reply.raw.end();
      }
    }, 500);

    // Initial heartbeat
    send('progress', {
      auditId: id,
      status: row.status,
      progress: row.progress,
      currentModule: row.current_module,
      message: row.message ?? '',
      score: row.score,
      timestamp: new Date().toISOString(),
    });
  });

  /* ── GET /api/audits/:id/export — JSON or Markdown download ── */
  app.get(
    '/api/audits/:id/export',
    async (
      request: FastifyRequest<{ Params: { id: string }; Querystring: { format?: string; passed?: string } }>,
      reply,
    ) => {
      const { id } = request.params;
      if (!isUuid(id)) return reply.code(400).send({ error: 'INVALID_ID', message: 'Audit id must be a UUID' });
      const row = await getAudit(id);
      if (!row || row.status !== 'completed' || !row.report) {
        return reply.code(404).send({ error: 'NOT_FOUND', message: 'Completed audit report not found' });
      }

      const format = (request.query.format ?? 'json').toLowerCase();
      const base = `seo-audit-${row.domain ?? 'report'}-${id.slice(0, 8)}`;

      if (format === 'md' || format === 'markdown') {
        const markdown = renderAuditMarkdown(row.report, {
          includePassed: request.query.passed === '1' || request.query.passed === 'true',
        });
        reply.header('Content-Type', 'text/markdown; charset=utf-8');
        reply.header('Content-Disposition', `attachment; filename="${base}.md"`);
        return reply.send(markdown);
      }

      if (format !== 'json') {
        return reply.code(400).send({
          error: 'UNSUPPORTED_FORMAT',
          message: 'Supported export formats: json (default), md.',
        });
      }

      reply.header('Content-Type', 'application/json; charset=utf-8');
      reply.header('Content-Disposition', `attachment; filename="${base}.json"`);
      return reply.send(JSON.stringify(row.report, null, 2));
    },
  );

  /* ── GET /api/audits/:id/modules/:moduleId — single module slice ── */
  app.get(
    '/api/audits/:id/modules/:moduleId',
    async (request: FastifyRequest<{ Params: { id: string; moduleId: string } }>, reply) => {
      const { id, moduleId } = request.params;
      if (!isUuid(id)) return reply.code(400).send({ error: 'INVALID_ID', message: 'Audit id must be a UUID' });
      const row = await getAudit(id);
      if (!row || !row.report) return reply.code(404).send({ error: 'NOT_FOUND', message: 'Audit not found' });
      const mod = (row.report.modules as Record<string, unknown>)[moduleId];
      if (!mod) return reply.code(404).send({ error: 'NOT_FOUND', message: `Module "${moduleId}" not found` });
      return reply.send(mod);
    },
  );

  /* ── DELETE /api/audits/:id ── */
  app.delete('/api/audits/:id', async (request: FastifyRequest<{ Params: { id: string } }>, reply) => {
    const { id } = request.params;
    if (!isUuid(id)) return reply.code(400).send({ error: 'INVALID_ID', message: 'Audit id must be a UUID' });
    const res = await pool.query('DELETE FROM audits WHERE id = $1', [id]);
    if ((res.rowCount ?? 0) === 0) return reply.code(404).send({ error: 'NOT_FOUND', message: 'Audit not found' });
    return reply.code(204).send();
  });

  /* ── POST /api/maintenance/prune ── */
  app.post('/api/maintenance/prune', async (request) => {
    const body = (request.body ?? {}) as { days?: number };
    const days = Number(body.days ?? 30);
    const removed = await pruneOldAudits(Number.isFinite(days) ? days : 30);
    return { removed };
  });

  app.setErrorHandler((rawErr, request, reply) => {
    request.log.error(rawErr);
    const err = rawErr as { statusCode?: number; message?: string };
    const statusCode = typeof err.statusCode === 'number' && err.statusCode >= 400 ? err.statusCode : 500;
    reply.code(statusCode).send({
      error: statusCode === 500 ? 'INTERNAL_ERROR' : 'REQUEST_ERROR',
      message: statusCode === 500 ? 'An unexpected error occurred.' : (err.message ?? 'Request error'),
    });
  });

  return app;
}

function isUuid(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
}

async function main(): Promise<void> {
  const app = buildServer();
  try {
    await app.listen({ port: PORT, host: HOST });
    console.log(`[api] listening on http://${HOST}:${PORT}`);
  } catch (err) {
    console.error('[api] failed to start:', err);
    process.exit(1);
  }

  const shutdown = async (signal: string) => {
    console.log(`[api] received ${signal}, shutting down…`);
    await app.close();
    await closeQueue();
    await pool.end();
    process.exit(0);
  };
  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
}

if (process.argv[1] && /server\.(ts|js)$/.test(process.argv[1])) {
  void main();
}

export { toListItem };
