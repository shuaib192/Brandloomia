import type { JobName } from '@brandloomia/shared';
import { emailSend } from './email-send.js';
import type { JobHandler } from './types.js';

/** One handler per job name. Unregistered jobs fail loudly (and are retried, then kept as failed). */
export const handlers: { [N in JobName]?: JobHandler<N> } = {
  'email.send': emailSend,
};

/**
 * Repeatable jobs (crons are in WAT — CONVENTIONS.md#dates). Add an entry when its handler exists:
 *   { name: 'membership.expiry-sweep', pattern: '0 2 * * *' },   // 02:00 WAT
 *   { name: 'membership.reminders',    pattern: '0 9 * * *' },   // 09:00 WAT
 */
export const schedules: { name: JobName; pattern: string }[] = [];
export const SCHEDULE_TIMEZONE = 'Africa/Lagos';
