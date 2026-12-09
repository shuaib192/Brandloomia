import { JOB_NAMES, QUEUE_NAME, type JobName } from '@brandloomia/shared';
import { Worker, type Job } from 'bullmq';
import { Redis } from 'ioredis';
import { pino } from 'pino';
import { loadEnv } from './config.js';

// Background job runner — BullMQ on Redis (ADR-0006).
// Handlers go in src/jobs/<job-name>.ts and must be idempotent.
const env = loadEnv();
const log = pino({ level: env.LOG_LEVEL, base: { app: 'worker' } });

const connection = new Redis(env.REDIS_URL, { maxRetriesPerRequest: null });

type JobHandler = (job: Job, logger: typeof log) => Promise<void>;

// Registered handlers by job name. Empty until the first job is built.
const handlers: Partial<Record<JobName, JobHandler>> = {};

const worker = new Worker(
  QUEUE_NAME,
  async (job) => {
    const handler = handlers[job.name as JobName];
    if (!handler) throw new Error(`No handler registered for job "${job.name}"`);
    await handler(job, log.child({ jobId: job.id, job: job.name }));
  },
  // BullMQ needs maxRetriesPerRequest: null on worker connections.
  { connection },
);

worker.on('ready', () => {
  log.info({ queue: QUEUE_NAME, knownJobs: JOB_NAMES.length }, 'worker ready');
});
worker.on('failed', (job, err) => {
  log.error({ err, jobId: job?.id, job: job?.name }, 'job failed');
});
worker.on('error', (err) => {
  log.error({ err }, 'worker error');
});

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => {
    log.info({ signal }, 'shutting down');
    void worker
      .close()
      .then(() => connection.quit())
      .then(() => process.exit(0));
  });
}
