import type { AuditProgressEvent, AuditReport, AuditStatus } from '@seo-audit/core';

export interface AuditRow {
  id: string;
  input_url: string;
  normalized_url: string;
  final_url: string | null;
  domain: string | null;
  status: AuditStatus;
  progress: number;
  current_module: string | null;
  message: string | null;
  score: number | null;
  grade: string | null;
  report: AuditReport | null;
  error: string | null;
  rules_version: string | null;
  user_agent: string | null;
  duration_ms: number | null;
  created_at: Date;
  started_at: Date | null;
  completed_at: Date | null;
  updated_at: Date;
}

/** Summary shape returned by GET /api/audits */
export interface AuditListItem {
  id: string;
  url: string;
  domain: string | null;
  status: AuditStatus;
  progress: number;
  score: number | null;
  grade: string | null;
  createdAt: string;
  completedAt: string | null;
  durationMs: number | null;
}

export interface CreateAuditResponse {
  auditId: string;
  url: string;
  status: AuditStatus;
  progressUrl: string;
  reportUrl: string;
}

export interface ProgressResponse {
  auditId: string;
  status: AuditStatus;
  progress: number;
  currentModule: string | null;
  completedModules: string[];
  message: string;
  score: number | null;
  error: string | null;
  events?: AuditProgressEvent[];
}

export interface ApiError {
  error: string;
  message: string;
  details?: unknown;
}

export function toListItem(row: AuditRow): AuditListItem {
  return {
    id: row.id,
    url: row.normalized_url,
    domain: row.domain,
    status: row.status,
    progress: row.progress,
    score: row.score,
    grade: row.grade,
    createdAt: row.created_at.toISOString(),
    completedAt: row.completed_at ? row.completed_at.toISOString() : null,
    durationMs: row.duration_ms,
  };
}
