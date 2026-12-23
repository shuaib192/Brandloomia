// Enqueue background jobs (BullMQ, ADR-0006). Validate payloads with the shared schemas so
// api and worker always agree. Enqueue only AFTER the database transaction commits.
import { DEFAULT_JOB_OPTIONS, JobPayloads, QUEUE_NAME, type JobName, type JobPayload } from '@brandloomia/shared';
import { Queue } from 'bullmq';
import { Redis } from 'ioredis';

let connection: Redis | undefined;
let queue: Queue | undefined;

export function getRedis(): Redis {
  // Producer connection: fail fast instead of queueing commands while Redis is down.
  connection ??= new Redis(process.env.REDIS_URL ?? 'redis://localhost:6379', {
    maxRetriesPerRequest: 1,
    lazyConnect: true,
  });
  return connection;
}

function getQueue(): Queue {
  queue ??= new Queue(QUEUE_NAME, { connection: getRedis(), defaultJobOptions: DEFAULT_JOB_OPTIONS });
  return queue;
}

export async function enqueue<N extends JobName>(
  name: N,
  payload: JobPayload<N>,
  options: { jobId?: string; delayMs?: number; removeOnComplete?: boolean } = {},
): Promise<string | undefined> {
  const data = JobPayloads[name].parse(payload);
  const job = await getQueue().add(name, data, {
    ...(options.jobId ? { jobId: options.jobId } : {}), // dedupe key
    ...(options.delayMs ? { delay: options.delayMs } : {}),
    // true for jobs carrying one-time links, so they don't linger in Redis after sending
    ...(options.removeOnComplete ? { removeOnComplete: true } : {}),
  });
  return job.id;
}

export interface FailedJob {
  id: string;
  name: string;
  data: unknown;
  failedReason: string;
  attemptsMade: number;
  timestamp: number;
  finishedOn: number | null;
}

/**
 * Failed jobs of one name, newest first (NOT-4). BullMQ pages over every failed job, so this
 * scans in batches and returns `limit` matches after skipping `offset`.
 */
export async function listFailedJobs(name: JobName, offset: number, limit: number): Promise<{ jobs: FailedJob[]; more: boolean }> {
  const q = getQueue();
  const total = await q.getFailedCount();
  const matches: FailedJob[] = [];
  const BATCH = 200;
  for (let start = 0; start < total && matches.length <= offset + limit; start += BATCH) {
    const jobs = await q.getFailed(start, start + BATCH - 1);
    for (const j of jobs) {
      if (j.name !== name || !j.id) continue;
      matches.push({
        id: j.id,
        name: j.name,
        data: j.data,
        failedReason: j.failedReason,
        attemptsMade: j.attemptsMade,
        timestamp: j.timestamp,
        finishedOn: j.finishedOn ?? null,
      });
    }
  }
  return { jobs: matches.slice(offset, offset + limit), more: matches.length > offset + limit };
}

/** Puts a failed job back on the queue. False when it isn't a failed job of that name. */
export async function retryFailedJob(name: JobName, id: string): Promise<boolean> {
  const job = await getQueue().getJob(id);
  if (!job || job.name !== name || !(await job.isFailed())) return false;
  await job.retry('failed');
  return true;
}

export async function closeQueue(): Promise<void> {
  await queue?.close();
  connection?.disconnect();
  queue = undefined;
  connection = undefined;
}
