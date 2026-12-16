import { Queue, type JobsOptions } from 'bullmq';
import IORedis from 'ioredis';

export const REDIS_URL = process.env.REDIS_URL ?? 'redis://localhost:6379';

/** Shared ioredis connection factory (BullMQ requires maxRetriesPerRequest: null). */
export function createRedisConnection(): IORedis {
  return new IORedis(REDIS_URL, {
    maxRetriesPerRequest: null,
    enableReadyCheck: false,
    lazyConnect: false,
  });
}

export const AUDIT_QUEUE_NAME = 'seo-audit';

export interface AuditJobData {
  auditId: string;
  url: string;
}

let queueSingleton: Queue<AuditJobData> | null = null;

export function getAuditQueue(): Queue<AuditJobData> {
  if (!queueSingleton) {
    queueSingleton = new Queue<AuditJobData>(AUDIT_QUEUE_NAME, {
      connection: createRedisConnection(),
      defaultJobOptions: {
        attempts: 2,
        backoff: { type: 'exponential', delay: 3000 },
        removeOnComplete: { age: 3600, count: 200 },
        removeOnFail: { age: 86400, count: 500 },
      },
    });
  }
  return queueSingleton;
}

export async function enqueueAudit(data: AuditJobData, options?: JobsOptions): Promise<string> {
  const queue = getAuditQueue();
  const job = await queue.add('audit', data, {
    jobId: data.auditId,
    ...options,
  });
  return job.id ?? data.auditId;
}

export async function closeQueue(): Promise<void> {
  if (queueSingleton) {
    await queueSingleton.close();
    queueSingleton = null;
  }
}
