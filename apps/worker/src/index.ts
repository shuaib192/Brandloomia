import './instrument.js'; // must be first
import { disconnectPrismaAdmin } from '@brandloomia/db/admin';
import { DEFAULT_JOB_OPTIONS, JobPayloads, QUEUE_NAME } from '@brandloomia/shared';
import * as Sentry from '@sentry/node';
import { Queue, Worker } from 'bullmq';
import { Redis } from 'ioredis';
import { pino } from 'pino';
import { appUrlOf, loadEnv } from './config.js';
import { createEmailTransport } from './email.js';
import { handlers, SCHEDULE_TIMEZONE, schedules } from './jobs/index.js';
import type { Enqueue } from './jobs/types.js';
import { createProcessor } from './processor.js';
import { createWebRevalidator } from './revalidate.js';
import { createS3Storage } from './storage.js';

// Background job runner — BullMQ on Redis (ADR-0006).
const env = loadEnv();
const log = pino({
  level: env.LOG_LEVEL,
  base: { app: 'worker' },
  redact: { paths: ['*.password', '*.token', '*.secret', 'to', '*.to'], censor: '[redacted]' },
});

// BullMQ needs maxRetriesPerRequest: null on worker connections.
const connection = new Redis(env.REDIS_URL, { maxRetriesPerRequest: null });

// Jobs enqueue follow-up jobs (e.g. emails) on the same queue; also registers the schedules.
const scheduler = new Queue(QUEUE_NAME, { connection, defaultJobOptions: DEFAULT_JOB_OPTIONS });
const enqueue: Enqueue = async (name, payload, options = {}) => {
  await scheduler.add(name, JobPayloads[name].parse(payload), options.jobId ? { jobId: options.jobId } : {});
};

const processor = createProcessor({
  log,
  email: createEmailTransport(env, log),
  enqueue,
  appUrl: appUrlOf(env),
  storage: createS3Storage(env),
  revalidate: createWebRevalidator(env, log),
});
const worker = new Worker(QUEUE_NAME, processor, {
  connection,
  concurrency: env.WORKER_CONCURRENCY,
});

worker.on('ready', () => {
  log.info({ queue: QUEUE_NAME, handlers: Object.keys(handlers), email: env.EMAIL_PROVIDER, storage: env.STORAGE_PROVIDER }, 'worker ready');
});
worker.on('failed', (job, err) => {
  const final = job ? job.attemptsMade >= (job.opts.attempts ?? 1) : true;
  log.error({ err, jobId: job?.id, job: job?.name, attempt: job?.attemptsMade, final }, 'job failed');
  if (final) Sentry.captureException(err, { tags: { job: job?.name } });
});
worker.on('error', (err) => {
  log.error({ err }, 'worker error');
});

// Register repeatable jobs (idempotent: upsert by name).
for (const { name, pattern } of schedules) {
  await scheduler.upsertJobScheduler(name, { pattern, tz: SCHEDULE_TIMEZONE }, { name, data: {} });
  log.info({ job: name, pattern, tz: SCHEDULE_TIMEZONE }, 'schedule registered');
}

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => {
    log.info({ signal }, 'shutting down');
    void Promise.all([worker.close(), scheduler.close()])
      .then(() => Promise.all([connection.quit(), disconnectPrismaAdmin()]))
      .then(() => process.exit(0));
  });
}
