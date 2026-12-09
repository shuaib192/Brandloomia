// Background job names shared by api (producer) and worker (consumer).
// See docs/architecture/TECH-STACK.md#background-jobs and ADR-0006.
// Payloads carry IDs only; handlers must be idempotent.
export const QUEUE_NAME = 'brandloomia';

export const JOB_NAMES = [
  'email.send',
  'membership.expiry-sweep',
  'membership.reminders',
  'media.process-image',
  'site.revalidate',
  'tenant.hard-delete',
  'domain.recheck',
] as const;

export type JobName = (typeof JOB_NAMES)[number];
