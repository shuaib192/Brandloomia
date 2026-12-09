import type { JobName, JobPayload } from '@brandloomia/shared';
import type { Logger } from 'pino';
import type { EmailTransport } from '../email.js';

export interface JobContext {
  log: Logger;
  email: EmailTransport;
  jobId: string | undefined;
  attempt: number;
}

/** Handlers receive an already-validated payload. They MUST be idempotent. */
export type JobHandler<N extends JobName> = (payload: JobPayload<N>, ctx: JobContext) => Promise<void>;
