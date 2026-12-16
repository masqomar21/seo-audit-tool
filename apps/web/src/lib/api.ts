import { API_URL, type AuditReport } from './format';

export interface CreateAuditResult {
  auditId: string;
  url: string;
  status: string;
  progressUrl: string;
  reportUrl: string;
}

export interface ProgressSnapshot {
  auditId: string;
  status: 'queued' | 'running' | 'completed' | 'failed';
  progress: number;
  currentModule: string | null;
  message: string;
  score: number | null;
  error: string | null;
}

export class ApiRequestError extends Error {
  constructor(message: string, readonly code: string, readonly status: number) {
    super(message);
    this.name = 'ApiRequestError';
  }
}

async function parseError(res: Response): Promise<ApiRequestError> {
  let message = `Request failed with HTTP ${res.status}`;
  let code = 'REQUEST_FAILED';
  try {
    const json = (await res.json()) as { error?: string; message?: string };
    if (json.message) message = json.message;
    if (json.error) code = json.error;
  } catch { /* ignore */ }
  return new ApiRequestError(message, code, res.status);
}

export async function createAudit(url: string): Promise<CreateAuditResult> {
  const res = await fetch(`${API_URL}/api/audits`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ url }),
    cache: 'no-store',
  });
  if (!res.ok) throw await parseError(res);
  return (await res.json()) as CreateAuditResult;
}

export async function fetchProgress(auditId: string): Promise<ProgressSnapshot> {
  const res = await fetch(`${API_URL}/api/audits/${auditId}/progress`, { cache: 'no-store' });
  if (!res.ok) throw await parseError(res);
  return (await res.json()) as ProgressSnapshot;
}

export async function fetchReport(auditId: string): Promise<AuditReport | null> {
  const res = await fetch(`${API_URL}/api/audits/${auditId}`, { cache: 'no-store' });
  if (!res.ok) throw await parseError(res);
  const json = (await res.json()) as AuditReport & { report?: AuditReport | null };
  if (json.report === null) return null;
  return json;
}

export async function fetchRecentAudits(limit = 8): Promise<Array<{ id: string; url: string; domain: string | null; status: string; score: number | null; createdAt: string }>> {
  const res = await fetch(`${API_URL}/api/audits?limit=${limit}`, { cache: 'no-store' });
  if (!res.ok) return [];
  const json = (await res.json()) as { items: Array<{ id: string; url: string; domain: string | null; status: string; score: number | null; createdAt: string }> };
  return json.items ?? [];
}

export interface AuditStreamHandlers {
  onProgress?: (snapshot: ProgressSnapshot) => void;
  onComplete?: (snapshot: ProgressSnapshot) => void;
  onFailed?: (message: string) => void;
}

/**
 * Subscribes to the SSE progress stream with automatic fallback to polling
 * if EventSource is unavailable or the stream errors out.
 * Returns a cleanup function.
 */
export function subscribeToAudit(auditId: string, handlers: AuditStreamHandlers): () => void {
  let closed = false;
  let pollTimer: ReturnType<typeof setInterval> | null = null;
  let source: EventSource | null = null;

  const stop = () => {
    closed = true;
    if (pollTimer) clearInterval(pollTimer);
    if (source) source.close();
  };

  const startPolling = () => {
    if (closed || pollTimer) return;
    pollTimer = setInterval(async () => {
      if (closed) return;
      try {
        const snapshot = await fetchProgress(auditId);
        handlers.onProgress?.(snapshot);
        if (snapshot.status === 'completed') {
          handlers.onComplete?.(snapshot);
          stop();
        } else if (snapshot.status === 'failed') {
          handlers.onFailed?.(snapshot.error ?? 'Audit failed');
          stop();
        }
      } catch (err) {
        handlers.onFailed?.(err instanceof Error ? err.message : 'Progress polling failed');
        stop();
      }
    }, 1200);
  };

  if (typeof window === 'undefined' || typeof EventSource === 'undefined') {
    startPolling();
    return stop;
  }

  try {
    source = new EventSource(`${API_URL}/api/audits/${auditId}/events`);

    source.addEventListener('progress', (event) => {
      try {
        const data = JSON.parse((event as MessageEvent).data) as ProgressSnapshot;
        handlers.onProgress?.(data);
      } catch { /* ignore malformed event */ }
    });

    source.addEventListener('complete', (event) => {
      try {
        const data = JSON.parse((event as MessageEvent).data) as ProgressSnapshot;
        handlers.onComplete?.({ ...data, status: 'completed', progress: 100 });
      } catch {
        handlers.onComplete?.({ auditId, status: 'completed', progress: 100, currentModule: null, message: '', score: null, error: null });
      }
      stop();
    });

    source.addEventListener('failed', (event) => {
      try {
        const data = JSON.parse((event as MessageEvent).data) as { error?: string };
        handlers.onFailed?.(data.error ?? 'Audit failed');
      } catch {
        handlers.onFailed?.('Audit failed');
      }
      stop();
    });

    source.onerror = () => {
      if (closed) return;
      // Stream dropped — fall back to polling rather than failing the UI.
      if (source) source.close();
      source = null;
      startPolling();
    };
  } catch {
    startPolling();
  }

  return stop;
}
