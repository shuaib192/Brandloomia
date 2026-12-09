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

export async function closeQueue(): Promise<void> {
  await queue?.close();
  connection?.disconnect();
  queue = undefined;
  connection = undefined;
}
