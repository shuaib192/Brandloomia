import { JobPayloads, type JobName } from '@brandloomia/shared';
import type { Job } from 'bullmq';
import { handlers } from './jobs/index.js';
import type { JobHandler, WorkerDeps } from './jobs/types.js';

function isJobName(name: string): name is JobName {
  return Object.hasOwn(JobPayloads, name);
}

/** Validates the payload with the shared schema, then runs the registered handler. */
export function createProcessor(deps: WorkerDeps) {
  return async function process(job: Job): Promise<void> {
    if (!isJobName(job.name)) throw new Error(`Unknown job "${job.name}"`);
    const handler = handlers[job.name] as JobHandler<JobName> | undefined;
    if (!handler) throw new Error(`No handler registered for job "${job.name}"`);

    const payload = JobPayloads[job.name].parse(job.data);
    const log = deps.log.child({ jobId: job.id, job: job.name, attempt: job.attemptsMade + 1 });
    await handler(payload, { ...deps, log, jobId: job.id, attempt: job.attemptsMade + 1 });
  };
}
