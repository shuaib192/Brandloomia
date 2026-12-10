import type { JobName, JobPayload } from '@brandloomia/shared';
import type { Logger } from 'pino';
import type { EmailTransport } from '../email.js';
import type { Revalidator } from '../revalidate.js';
import type { WorkerStorage } from '../storage.js';

/** Adds a job to the queue. `jobId` dedupes: a second add with the same id is a no-op. */
export type Enqueue = <N extends JobName>(name: N, payload: JobPayload<N>, options?: { jobId?: string }) => Promise<void>;

export interface WorkerDeps {
  log: Logger;
  email: EmailTransport;
  enqueue: Enqueue;
  /** Dashboard origin for links in emails. */
  appUrl: string;
  /** Object storage, or null when STORAGE_PROVIDER=none (media jobs then fail and retry). */
  storage: WorkerStorage | null;
  /** Drops web's cache tags, or null when web isn't configured (revalidation is skipped). */
  revalidate: Revalidator | null;
}

export interface JobContext extends WorkerDeps {
  jobId: string | undefined;
  attempt: number;
}

/** Handlers receive an already-validated payload. They MUST be idempotent. */
export type JobHandler<N extends JobName> = (payload: JobPayload<N>, ctx: JobContext) => Promise<void>;
