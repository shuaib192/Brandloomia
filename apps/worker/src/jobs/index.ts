import type { JobName } from '@brandloomia/shared';
import { emailSend } from './email-send.js';
import { mediaCleanup, mediaProcessImage } from './media.js';
import { membershipExpirySweep, membershipReminders } from './membership.js';
import { siteRevalidate } from './site.js';
import type { JobHandler } from './types.js';

/** One handler per job name. Unregistered jobs fail loudly (and are retried, then kept as failed). */
export const handlers: { [N in JobName]?: JobHandler<N> } = {
  'email.send': emailSend,
  'membership.expiry-sweep': membershipExpirySweep,
  'membership.reminders': membershipReminders,
  'media.process-image': mediaProcessImage,
  'media.cleanup': mediaCleanup,
  'site.revalidate': siteRevalidate,
};

/** Repeatable jobs (crons are in WAT — CONVENTIONS.md#dates). Add an entry when its handler exists. */
export const schedules: { name: JobName; pattern: string }[] = [
  { name: 'membership.expiry-sweep', pattern: '0 2 * * *' }, // 02:00 WAT
  { name: 'membership.reminders', pattern: '0 9 * * *' }, // 09:00 WAT
  { name: 'media.cleanup', pattern: '30 3 * * *' }, // 03:30 WAT
];
export const SCHEDULE_TIMEZONE = 'Africa/Lagos';
