import { z } from 'zod';

// Background jobs shared by api (producer) and worker (consumer).
// docs/architecture/TECH-STACK.md#background-jobs and ADR-0006.
//
// Rules: payloads carry IDs (no secrets, no more personal data than strictly needed);
// handlers must be idempotent; enqueue only after the DB transaction commits.
export const QUEUE_NAME = 'brandloomia';

const Id = z.uuid();

export const JobPayloads = {
  'email.send': z.object({
    to: z.email(),
    subject: z.string().min(1).max(200),
    text: z.string().min(1),
    html: z.string().optional(),
    // Tenant-branded emails (orders) carry the tenant so the worker can load logo/colour.
    tenantId: Id.optional(),
  }),
  'membership.expiry-sweep': z.object({}),
  'membership.reminders': z.object({}),
  'media.process-image': z.object({ tenantId: Id, mediaAssetId: Id }),
  'media.cleanup': z.object({}),
  // No postId: the whole site (publish, unpublish). With postId: that post and the post list.
  // No postId/productIds: the whole site. postId: that post and the post list. productIds: those
  // products and the product lists (saved, or stock changed on payment).
  'site.revalidate': z.object({ tenantId: Id, postId: Id.optional(), productIds: z.array(Id).min(1).max(50).optional() }),
  'tenant.hard-delete': z.object({ tenantId: Id }),
  'domain.recheck': z.object({ domainId: Id }),
} as const;

export type JobName = keyof typeof JobPayloads;
export type JobPayload<N extends JobName> = z.infer<(typeof JobPayloads)[N]>;
export const JOB_NAMES = Object.keys(JobPayloads) as JobName[];

/** Default retry/retention policy for every job (BullMQ JobsOptions-compatible). */
export const DEFAULT_JOB_OPTIONS = {
  attempts: 5,
  backoff: { type: 'exponential', delay: 10_000 },
  removeOnComplete: { age: 24 * 60 * 60 },
  removeOnFail: { age: 7 * 24 * 60 * 60 },
} as const;

/**
 * A dedupe job id from parts: BullMQ rejects custom ids containing ':' (and integers), so
 * always build them here. jobId('membership', id, 'past_due') → "membership_<id>_past_due".
 */
export function jobId(...parts: string[]): string {
  return parts.map((p) => p.replaceAll(':', '-')).join('_');
}
