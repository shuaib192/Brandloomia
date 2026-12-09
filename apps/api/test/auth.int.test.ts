// AUTH-1/2/3/5/10 and TEN-1 against real Postgres + Redis.
import { getPrisma } from '@brandloomia/db';
import { getPrismaAdmin } from '@brandloomia/db/admin';
import { ErrorResponse, type MeResponse } from '@brandloomia/shared';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildTestApp, ROOT } from './helpers/app.js';
import { client, GOOD_PASSWORD, latestEmail, uniqueEmail, uniqueSlug } from './helpers/auth.js';

let app: FastifyInstance;
beforeAll(async () => {
  app = await buildTestApp();
});
afterAll(() => app.close());

function signupBody(overrides: Record<string, unknown> = {}) {
  return { email: uniqueEmail(), password: GOOD_PASSWORD, name: 'Ada', tenant: { name: 'Ada Bakery', slug: uniqueSlug() }, ...overrides };
}
const errorOf = (res: { json: () => unknown }) => ErrorResponse.parse(res.json()).error;

async function signedUp() {
  const c = client(app);
  const body = signupBody();
  const res = await c.post('/auth/signup', body);
  expect(res.statusCode).toBe(201);
  return { c, body, me: res.json<MeResponse>() };
}

describe('signup (AUTH-1, TEN-1)', () => {
  it('creates user, tenant, subdomain, site and owner membership, and logs in', async () => {
    const { c, body, me } = await signedUp();
    expect(me.user).toMatchObject({ email: body.email, emailVerified: false });
    expect(me.tenants).toEqual([expect.objectContaining({ slug: body.tenant.slug, role: 'owner' })]);
    expect(me.activeTenantId).toBe(me.tenants[0]!.id);
    expect(c.cookie).toMatch(/^bl_session=/);

    const admin = getPrismaAdmin();
    const tenantId = me.activeTenantId!;
    await expect(admin.domain.findUnique({ where: { host: `${body.tenant.slug}.${ROOT}` } })).resolves.toMatchObject({
      tenantId,
      type: 'subdomain',
      status: 'verified',
    });
    await expect(admin.site.findUnique({ where: { tenantId } })).resolves.not.toBeNull();
    await expect(admin.auditLog.findFirst({ where: { tenantId, action: 'tenant.created' } })).resolves.not.toBeNull();
    const user = await admin.user.findUniqueOrThrow({ where: { email: body.email } });
    expect(user.passwordHash).toMatch(/^\$argon2id\$/);
  });

  it('emails a verification link that verifies once', async () => {
    const { c, body } = await signedUp();
    const { token, subject } = await latestEmail(body.email);
    expect(subject).toMatch(/verify/i);
    expect((await c.post('/auth/email/verify', { token })).statusCode).toBe(200);
    expect((await c.get('/auth/me')).json<MeResponse>().user.emailVerified).toBe(true);
    const again = await c.post('/auth/email/verify', { token });
    expect(again.statusCode).toBe(400);
  });

  it('rejects a taken email, taken slug, reserved slug and common password with field errors', async () => {
    const { body } = await signedUp();
    const dupEmail = await client(app).post('/auth/signup', signupBody({ email: body.email }));
    expect(dupEmail.statusCode).toBe(409);
    expect(errorOf(dupEmail).details).toMatchObject({ fieldErrors: { email: [expect.any(String)] } });

    const dupSlug = await client(app).post('/auth/signup', signupBody({ tenant: { name: 'Xy Shop', slug: body.tenant.slug } }));
    expect(dupSlug.statusCode).toBe(409);
    expect(errorOf(dupSlug).details).toMatchObject({ fieldErrors: { 'tenant.slug': [expect.any(String)] } });

    const reserved = await client(app).post('/auth/signup', signupBody({ tenant: { name: 'Xy Shop', slug: 'admin' } }));
    expect(reserved.statusCode).toBe(400);

    const common = await client(app).post('/auth/signup', signupBody({ password: 'password123' }));
    expect(common.statusCode).toBe(400);
    expect(errorOf(common).details).toMatchObject({ fieldErrors: { password: [expect.any(String)] } });
    // Nothing half-created by the failures:
    await expect(getPrisma().tenant.count({ where: { slug: 'admin' } })).resolves.toBe(0);
  });

  it('only exists on the dashboard host', async () => {
    const res = await app.inject({ method: 'POST', url: '/auth/signup', headers: { host: `x.${ROOT}` }, payload: signupBody() });
    expect(res.statusCode).toBe(404);
  });

  it('limits signups to 5 per hour per IP (AUTH-10)', async () => {
    const c = client(app);
    for (let i = 0; i < 5; i += 1) expect((await c.post('/auth/signup', signupBody())).statusCode).toBe(201);
    const res = await c.post('/auth/signup', signupBody());
    expect(res.statusCode).toBe(429);
    expect(errorOf(res).code).toBe('RATE_LIMITED');
  });
});

describe('login & sessions (AUTH-1, AUTH-5, AUTH-10)', () => {
  it('logs in, exposes /auth/me, and logs out', async () => {
    const { body } = await signedUp();
    const c = client(app);
    expect((await c.get('/auth/me')).statusCode).toBe(401);
    const res = await c.post('/auth/login', { email: body.email.toUpperCase(), password: GOOD_PASSWORD });
    expect(res.statusCode).toBe(200);
    expect(res.json<MeResponse>().activeTenantId).not.toBeNull();
    expect((await c.get('/auth/me')).statusCode).toBe(200);
    expect((await c.post('/auth/logout')).statusCode).toBe(200);
    expect((await c.get('/auth/me')).statusCode).toBe(401);
  });

  it('gives the same error for a wrong password and an unknown email', async () => {
    const { body } = await signedUp();
    const wrong = await client(app).post('/auth/login', { email: body.email, password: 'not-the-password' });
    const unknown = await client(app).post('/auth/login', { email: uniqueEmail(), password: 'whatever-123' });
    expect(wrong.statusCode).toBe(401);
    expect(unknown.statusCode).toBe(401);
    expect(errorOf(wrong).message).toBe(errorOf(unknown).message);
  });

  it('allows 5 attempts per email per 15 minutes', async () => {
    const { body } = await signedUp();
    const c = client(app);
    for (let i = 0; i < 5; i += 1) expect((await c.post('/auth/login', { email: body.email, password: 'nope-nope' })).statusCode).toBe(401);
    expect((await client(app).post('/auth/login', { email: body.email, password: GOOD_PASSWORD })).statusCode).toBe(429);
  });

  it('locks the account for 30 minutes after 10 failed logins', async () => {
    const { body } = await signedUp();
    await getPrisma().user.update({ where: { email: body.email }, data: { failedLoginCount: 9 } });
    expect((await client(app).post('/auth/login', { email: body.email, password: 'nope-nope' })).statusCode).toBe(401);
    const locked = await client(app).post('/auth/login', { email: body.email, password: GOOD_PASSWORD });
    expect(locked.statusCode).toBe(429);
    const user = await getPrisma().user.findUniqueOrThrow({ where: { email: body.email } });
    expect(user.lockedUntil!.getTime()).toBeGreaterThan(Date.now() + 29 * 60 * 1000);
  });

  it('logout-all ends every session for the user', async () => {
    const { c, body } = await signedUp();
    const other = client(app);
    await other.post('/auth/login', { email: body.email, password: GOOD_PASSWORD });
    expect((await c.post('/auth/logout-all')).statusCode).toBe(200);
    expect((await other.get('/auth/me')).statusCode).toBe(401);
  });
});

describe('password reset (AUTH-3)', () => {
  it('answers identically for known and unknown emails, but only emails real accounts', async () => {
    const { body } = await signedUp();
    const unknownEmail = uniqueEmail();
    const known = await client(app).post('/auth/password/forgot', { email: body.email });
    const unknown = await client(app).post('/auth/password/forgot', { email: unknownEmail });
    expect(known.statusCode).toBe(202);
    expect(unknown.statusCode).toBe(202);
    expect(known.json()).toEqual(unknown.json());
    expect((await latestEmail(body.email)).subject).toMatch(/reset/i);
    await expect(latestEmail(unknownEmail)).rejects.toThrow();
  });

  it('resets the password once, signs out everywhere and clears lockout', async () => {
    const { c, body } = await signedUp();
    await getPrisma().user.update({ where: { email: body.email }, data: { lockedUntil: new Date(Date.now() + 60_000) } });
    await client(app).post('/auth/password/forgot', { email: body.email });
    const { token } = await latestEmail(body.email);

    const weak = await client(app).post('/auth/password/reset', { token, password: 'password123' });
    expect(weak.statusCode).toBe(400);
    const res = await client(app).post('/auth/password/reset', { token, password: 'new-sunflower-77' });
    expect(res.statusCode).toBe(200);

    expect((await c.get('/auth/me')).statusCode).toBe(401); // old session gone
    expect((await client(app).post('/auth/login', { email: body.email, password: GOOD_PASSWORD })).statusCode).toBe(401);
    expect((await client(app).post('/auth/login', { email: body.email, password: 'new-sunflower-77' })).statusCode).toBe(200);
    expect((await client(app).post('/auth/password/reset', { token, password: 'another-pass-99' })).statusCode).toBe(400);
  });

  it('rejects expired reset tokens', async () => {
    const { body } = await signedUp();
    await client(app).post('/auth/password/forgot', { email: body.email });
    const { token } = await latestEmail(body.email);
    await getPrisma().userToken.updateMany({ where: { type: 'password_reset', usedAt: null }, data: { expiresAt: new Date(0) } });
    expect((await client(app).post('/auth/password/reset', { token, password: 'new-sunflower-77' })).statusCode).toBe(400);
  });

  it('change password keeps this session and ends the others', async () => {
    const { c, body } = await signedUp();
    const other = client(app);
    await other.post('/auth/login', { email: body.email, password: GOOD_PASSWORD });
    const wrong = await c.post('/auth/password/change', { currentPassword: 'nope-nope', newPassword: 'fresh-lemon-31' });
    expect(wrong.statusCode).toBe(400);
    expect((await c.post('/auth/password/change', { currentPassword: GOOD_PASSWORD, newPassword: 'fresh-lemon-31' })).statusCode).toBe(200);
    expect((await c.get('/auth/me')).statusCode).toBe(200);
    expect((await other.get('/auth/me')).statusCode).toBe(401);
  });
});

describe('tenants', () => {
  it('reports slug availability', async () => {
    const { body } = await signedUp();
    const check = async (slug: string) => (await client(app).get(`/tenants/slug-availability?slug=${slug}`)).json();
    expect(await check(body.tenant.slug)).toMatchObject({ available: false, reason: 'taken' });
    expect(await check('admin')).toMatchObject({ available: false, reason: 'reserved' });
    expect(await check('-bad-')).toMatchObject({ available: false, reason: 'invalid' });
    expect(await check(uniqueSlug())).toMatchObject({ available: true });
  });

  it("can't switch the active tenant to one the user doesn't belong to", async () => {
    const a = await signedUp();
    const b = await signedUp();
    const res = await a.c.post('/auth/active-tenant', { tenantId: b.me.activeTenantId });
    expect(res.statusCode).toBe(404);
    expect((await a.c.get('/auth/me')).json<MeResponse>().activeTenantId).toBe(a.me.activeTenantId);
  });
});
