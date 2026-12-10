import { randomInt } from 'node:crypto';
import { QUEUE_NAME } from '@brandloomia/shared';
import { Queue } from 'bullmq';
import type { FastifyInstance, LightMyRequestResponse } from 'fastify';
import { getRedis } from '../../src/lib/queue.js';
import { DASHBOARD, ROOT } from './app.js';

export const ORIGIN = `http://${DASHBOARD}`;
export const ADMIN_HOST = `admin.${ROOT}`;

export interface ClientOptions {
  /** Default: the dashboard host. */
  host?: string;
  /** Session cookie this client keeps: bl_session (dashboard), bl_admin, bl_cust. */
  cookieName?: string;
}

/** A browser-like client on one host with its own IP and cookie jar (one session cookie). */
export function client(app: FastifyInstance, { host = DASHBOARD, cookieName = 'bl_session' }: ClientOptions = {}) {
  const ip = `10.${randomInt(255)}.${randomInt(255)}.${randomInt(1, 255)}`;
  const origin = `http://${host}`;
  let cookie: string | undefined;

  async function send(
    method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE',
    url: string,
    payload?: unknown,
  ): Promise<LightMyRequestResponse> {
    const res = await app.inject({
      method,
      url,
      headers: {
        host,
        origin,
        'x-forwarded-for': ip,
        ...(cookie ? { cookie } : {}),
        ...(payload !== undefined ? { 'content-type': 'application/json' } : {}),
      },
      ...(payload !== undefined ? { payload: JSON.stringify(payload) } : {}),
    });
    const set = res.cookies.find((c) => c.name === cookieName);
    if (set) cookie = set.value ? `${cookieName}=${set.value}` : undefined;
    return res;
  }

  return {
    ip,
    host,
    get cookie() {
      return cookie;
    },
    /** Replace the cookie jar (e.g. to replay a cookie on another host). */
    setCookie(value: string | undefined) {
      cookie = value;
    },
    get: (url: string) => send('GET', url),
    post: (url: string, payload?: unknown) => send('POST', url, payload ?? {}),
    put: (url: string, payload?: unknown) => send('PUT', url, payload ?? {}),
    patch: (url: string, payload?: unknown) => send('PATCH', url, payload ?? {}),
    delete: (url: string) => send('DELETE', url),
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

/** Creates an admin directly (the CLI path) and returns its credentials. */
export async function makeAdmin(): Promise<{ id: string; email: string; password: string }> {
  const { createAdmin } = await import('../../src/modules/admin/service.js');
  const email = uniqueEmail();
  const created = await createAdmin({ email, name: 'Test Admin', password: GOOD_PASSWORD }, null);
  return { id: created.id, email, password: GOOD_PASSWORD };
}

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
