// site.revalidate: drops the right cache tags, and only that (SITE-BUILDER.md#publishing-and-caching).
import { randomUUID } from 'node:crypto';
import { pino } from 'pino';
import { describe, expect, it, vi } from 'vitest';
import { siteRevalidate } from '../src/jobs/site.js';
import type { JobContext } from '../src/jobs/types.js';

function ctx(revalidate: JobContext['revalidate']): JobContext {
  return { log: pino({ level: 'silent' }), email: { send: vi.fn() }, enqueue: vi.fn(), appUrl: 'http://app.test', storage: null, revalidate, jobId: 'j', attempt: 1 };
}

describe('site.revalidate', () => {
  it('drops the whole site after a site publish, or one post and the list', async () => {
    const revalidate = vi.fn(async () => undefined);
    const tenantId = randomUUID();
    const postId = randomUUID();
    await siteRevalidate({ tenantId }, ctx(revalidate));
    await siteRevalidate({ tenantId, postId }, ctx(revalidate));
    expect(revalidate.mock.calls).toEqual([[[`tenant:${tenantId}`]], [[`tenant:${tenantId}:posts`, `tenant:${tenantId}:post:${postId}`]]]);
  });

  it('drops product pages and the product lists after a product change or a sale', async () => {
    const revalidate = vi.fn(async () => undefined);
    const tenantId = randomUUID();
    const [a, b] = [randomUUID(), randomUUID()];
    await siteRevalidate({ tenantId, productIds: [a, b] }, ctx(revalidate));
    expect(revalidate.mock.calls).toEqual([[[`tenant:${tenantId}:products`, `tenant:${tenantId}:product:${a}`, `tenant:${tenantId}:product:${b}`]]]);
  });

  it('is skipped when web is not configured, and fails (to retry) when web errors', async () => {
    await expect(siteRevalidate({ tenantId: randomUUID() }, ctx(null))).resolves.toBeUndefined();
    const failing = vi.fn(async () => {
      throw new Error('web revalidate answered 500');
    });
    await expect(siteRevalidate({ tenantId: randomUUID() }, ctx(failing))).rejects.toThrow('500');
  });
});
