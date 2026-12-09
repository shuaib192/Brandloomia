// Cross-cutting plumbing: guards, CSRF, rate limiting, audit log, readiness, job queue.
import { getPrisma } from '@brandloomia/db';
import { ErrorResponse } from '@brandloomia/shared';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createSession, hashSessionToken } from '../src/auth/sessions.js';
import { writeAuditLog } from '../src/lib/audit.js';
import { enqueue } from '../src/lib/queue.js';
import { requireOwner, requirePermission } from '../src/plugins/guards.js';
import { buildTestApp, DASHBOARD, member, sessionCookie, tenant, user } from './helpers/app.js';

describe('guards', () => {
  let app: FastifyInstance;
  let tenantId: string;
  beforeAll(async () => {
    app = await buildTestApp();
    app.get('/__test/owner-only', { preHandler: [requireOwner] }, async () => ({ ok: true }));
    app.get('/__test/edit-site', { preHandler: [requirePermission('site.edit')] }, async () => ({ ok: true }));
    tenantId = (await tenant('guards')).id;
  });
  afterAll(() => app.close());

  const get = (url: string, cookie?: string) =>
    app.inject({ method: 'GET', url, headers: { host: DASHBOARD, ...(cookie ? { cookie } : {}) } });

  it('401 without a session', async () => {
    const res = await get('/__test/owner-only');
    expect(res.statusCode).toBe(401);
    expect(ErrorResponse.parse(res.json()).error.code).toBe('UNAUTHENTICATED');
  });

  it('owners pass owner-only and permission checks', async () => {
    const u = await user();
    await member(u.id, tenantId, 'owner');
    const cookie = await sessionCookie(u.id, tenantId);
    expect((await get('/__test/owner-only', cookie)).statusCode).toBe(200);
    expect((await get('/__test/edit-site', cookie)).statusCode).toBe(200);
  });

  it('staff need the specific permission and never pass owner-only', async () => {
    const withPerm = await user();
    const without = await user();
    await member(withPerm.id, tenantId, 'staff', ['site.edit']);
    await member(without.id, tenantId, 'staff', ['orders.view']);
    expect((await get('/__test/edit-site', await sessionCookie(withPerm.id, tenantId))).statusCode).toBe(200);
    expect((await get('/__test/edit-site', await sessionCookie(without.id, tenantId))).statusCode).toBe(403);
    expect((await get('/__test/owner-only', await sessionCookie(withPerm.id, tenantId))).statusCode).toBe(403);
  });
});

describe('sessions', () => {
  it('stores only the SHA-256 hash and sets a host-only, HttpOnly, SameSite=Lax cookie', async () => {
    const u = await user();
    const headers: string[] = [];
    const reply = {
      setCookie(name: string, value: string, opts: Record<string, unknown>) {
        headers.push(JSON.stringify({ name, value, opts }));
        return reply;
      },
    };
    await createSession(reply as never, { userId: u.id }, { secure: true });
    const { name, value, opts } = JSON.parse(headers[0]!) as { name: string; value: string; opts: Record<string, unknown> };
    expect(name).toBe('bl_session');
    expect(opts).toMatchObject({ httpOnly: true, secure: true, sameSite: 'lax', path: '/' });
    expect(opts).not.toHaveProperty('domain');
    const row = await getPrisma().session.findFirstOrThrow({ where: { userId: u.id } });
    expect(row.tokenHash).toBe(hashSessionToken(value));
    expect(row.tokenHash).not.toContain(value);
  });
});

describe('CSRF', () => {
  let app: FastifyInstance;
  beforeAll(async () => {
    app = await buildTestApp();
    app.post('/__test/mutate', async () => ({ ok: true }));
    app.post('/webhooks/__test', async () => ({ ok: true }));
  });
  afterAll(() => app.close());

  const post = (url: string, headers: Record<string, string>) =>
    app.inject({ method: 'POST', url, headers: { host: DASHBOARD, ...headers } });

  it('blocks cookie-bearing writes from another origin or with no Origin', async () => {
    expect((await post('/__test/mutate', { cookie: 'bl_session=x', origin: 'https://evil.example' })).statusCode).toBe(403);
    expect((await post('/__test/mutate', { cookie: 'bl_session=x' })).statusCode).toBe(403);
  });

  it('allows same-origin writes, cookie-less writes and webhooks', async () => {
    expect((await post('/__test/mutate', { cookie: 'bl_session=x', origin: `https://${DASHBOARD}` })).statusCode).toBe(200);
    expect((await post('/__test/mutate', {})).statusCode).toBe(200);
    expect((await post('/webhooks/__test', { cookie: 'x=y' })).statusCode).toBe(200);
  });
});

describe('rate limiting', () => {
  it('returns 429 RATE_LIMITED in the standard error shape', async () => {
    const app = await buildTestApp({ rateLimit: true });
    app.get('/__test/limited', { config: { rateLimit: { max: 2, timeWindow: '1 minute' } } }, async () => ({ ok: true }));
    const hit = () => app.inject({ method: 'GET', url: '/__test/limited' });
    await hit();
    await hit();
    const res = await hit();
    expect(res.statusCode).toBe(429);
    expect(ErrorResponse.parse(res.json()).error.code).toBe('RATE_LIMITED');
    expect((await app.inject({ method: 'GET', url: '/health' })).statusCode).toBe(200); // exempt
    await app.close();
  });
});

describe('audit log', () => {
  it('is append-only for the app role', async () => {
    await writeAuditLog({ action: 'test.audit.written', actorType: 'system' });
    const row = await getPrisma().auditLog.findFirstOrThrow({ where: { action: 'test.audit.written' } });
    await expect(getPrisma().auditLog.update({ where: { id: row.id }, data: { action: 'tampered' } })).rejects.toThrow();
    await expect(getPrisma().auditLog.delete({ where: { id: row.id } })).rejects.toThrow();
  });
});

describe('readiness and queue', () => {
  let app: FastifyInstance;
  beforeAll(async () => {
    app = await buildTestApp();
  });
  afterAll(() => app.close());

  it('GET /health/ready checks Postgres and Redis', async () => {
    const res = await app.inject({ method: 'GET', url: '/health/ready' });
    expect(res.json()).toEqual({ status: 'ok', checks: { postgres: 'ok', redis: 'ok' } });
  });

  it('enqueue validates payloads against the shared schema', async () => {
    await expect(enqueue('email.send', { to: 'not-an-email', subject: 's', text: 't' })).rejects.toThrow();
    await expect(enqueue('email.send', { to: 'a@example.test', subject: 'Hi', text: 'Hello' })).resolves.toBeTruthy();
  });
});
