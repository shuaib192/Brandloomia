import { randomInt } from 'node:crypto';
import { QUEUE_NAME } from '@brandloomia/shared';
import { Queue } from 'bullmq';
import type { FastifyInstance, LightMyRequestResponse } from 'fastify';
import { getRedis } from '../../src/lib/queue.js';
import { DASHBOARD } from './app.js';

export const ORIGIN = `http://${DASHBOARD}`;

/** A browser-like client on the dashboard host with its own IP and cookie jar. */
export function client(app: FastifyInstance) {
  const ip = `10.${randomInt(255)}.${randomInt(255)}.${randomInt(1, 255)}`;
  let cookie: string | undefined;

  async function send(method: 'GET' | 'POST', url: string, payload?: unknown): Promise<LightMyRequestResponse> {
    const res = await app.inject({
      method,
      url,
      headers: {
        host: DASHBOARD,
        origin: ORIGIN,
        'x-forwarded-for': ip,
        ...(cookie ? { cookie } : {}),
        ...(payload !== undefined ? { 'content-type': 'application/json' } : {}),
      },
      ...(payload !== undefined ? { payload: JSON.stringify(payload) } : {}),
    });
    const set = res.cookies.find((c) => c.name === 'bl_session');
    if (set) cookie = set.value ? `bl_session=${set.value}` : undefined;
    return res;
  }

  return {
    ip,
    get cookie() {
      return cookie;
    },
    get: (url: string) => send('GET', url),
    post: (url: string, payload?: unknown) => send('POST', url, payload ?? {}),
  };
}

let n = 0;
export function uniqueEmail(): string {
  n += 1;
  return `person${n}.${Date.now()}@example.test`;
}
export function uniqueSlug(): string {
  n += 1;
  return `shop-${n}-${Date.now().toString(36)}`;
}

export const GOOD_PASSWORD = 'tangerine-orbit-42';

/** Reads the newest queued email to `to` (the test "inbox") and extracts its token link. */
export async function latestEmail(to: string): Promise<{ subject: string; text: string; token: string | null }> {
  const queue = new Queue(QUEUE_NAME, { connection: getRedis() });
  const jobs = await queue.getJobs(['waiting', 'delayed', 'prioritized'], 0, 500);
  const mine = jobs
    .filter((j) => j.name === 'email.send' && (j.data as { to: string }).to === to)
    .sort((a, b) => b.timestamp - a.timestamp);
  const data = mine[0]?.data as { subject: string; text: string } | undefined;
  if (!data) throw new Error(`No email queued for ${to}`);
  const token = /token=([A-Za-z0-9_\-%]+)/.exec(data.text)?.[1];
  return { ...data, token: token ? decodeURIComponent(token) : null };
}
