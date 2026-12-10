// site.revalidate: enqueued by the api after a site publish/unpublish or a post publish,
// unpublish, archive or delete, never after a plain edit (SITE-BUILDER.md#draft-vs-live).
// Idempotent: dropping a cache tag twice is harmless.
import { revalidationTags } from '@brandloomia/shared';
import type { JobHandler } from './types.js';

export const siteRevalidate: JobHandler<'site.revalidate'> = async (payload, ctx) => {
  const tags = revalidationTags(payload);
  if (!ctx.revalidate) {
    ctx.log.info({ tenantId: payload.tenantId, tags }, 'revalidation skipped: web not configured');
    return;
  }
  await ctx.revalidate(tags);
  ctx.log.info({ tenantId: payload.tenantId, tags }, 'site revalidated');
};
