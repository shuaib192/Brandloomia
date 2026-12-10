// Tells `web` to drop cached pages after a publish (SITE-BUILDER.md#publishing-and-caching).
// Proposed contract: POST <WEB_REVALIDATE_URL> { tags } with header x-revalidate-secret; web
// calls revalidateTag for each. Not configured (local dev without web): skipped and logged.
import type { RevalidateRequest } from '@brandloomia/shared';
import type { Logger } from 'pino';
import type { Env } from './config.js';

export type Revalidator = (tags: string[]) => Promise<void>;

const TIMEOUT_MS = 10_000;

export function createWebRevalidator(env: Env, log: Logger): Revalidator | null {
  const url = env.WEB_REVALIDATE_URL;
  const secret = env.REVALIDATE_SECRET;
  if (!url || !secret) {
    log.warn("WEB_REVALIDATE_URL/REVALIDATE_SECRET not set: published changes show when web's cache expires");
    return null;
  }
  return async (tags) => {
    const body: RevalidateRequest = { tags };
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-revalidate-secret': secret },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    // Throwing makes BullMQ retry with backoff.
    if (!res.ok) throw new Error(`web revalidate answered ${res.status}`);
  };
}
