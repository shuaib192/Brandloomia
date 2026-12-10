// Account maintenance: profile, email change (users and customers), the verified-email guard,
// admins setting each other's passwords, and staff leaving a team.
import { ErrorResponse, type CustomerMeResponse, type MeResponse } from '@brandloomia/shared';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { requireVerifiedEmail } from '../src/plugins/guards.js';
import { ROOT, tenant } from './helpers/app.js';
import { ADMIN_HOST, client, GOOD_PASSWORD, latestEmail, makeAdmin, uniqueEmail, uniqueSlug } from './helpers/auth.js';

let app: FastifyInstance;
beforeAll(async () => {
  app = await buildApp({ logLevel: 'silent', rootDomain: ROOT, rateLimit: false });
  // Probe for the guard, which real routes (publish, checkout, payouts) will use.
  app.post('/__test/verified-only', { preHandler: [requireVerifiedEmail] }, async () => ({ ok: true }));
});
afterAll(() => app.close());

const errorOf = (res: { json: () => unknown }) => ErrorResponse.parse(res.json()).error;

async function owner() {
  const c = client(app);
  const email = uniqueEmail();
  const res = await c.post('/auth/signup', { email, password: GOOD_PASSWORD, tenant: { name: 'Acct Shop', slug: uniqueSlug() } });
  expect(res.statusCode).toBe(201);
  return { c, email, me: res.json<MeResponse>() };
}

describe('profile', () => {
  it('updates the name', async () => {
    const { c } = await owner();
    const res = await c.patch('/auth/me', { name: 'Ngozi' });
    expect(res.statusCode).toBe(200);
    expect(res.json<MeResponse>().user.name).toBe('Ngozi');
  });
});

describe('requireVerifiedEmail', () => {
  it('blocks unverified users with EMAIL_NOT_VERIFIED, then allows them once verified', async () => {
    const { c, email } = await owner();
    const blocked = await c.post('/__test/verified-only');
    expect(blocked.statusCode).toBe(403);
    expect(errorOf(blocked).code).toBe('EMAIL_NOT_VERIFIED');
    await c.post('/auth/email/verify', { token: (await latestEmail(email)).token });
    expect((await c.post('/__test/verified-only')).statusCode).toBe(200);
  });
});

describe('email change (users)', () => {
  it('needs the password and a free address, then switches when the new inbox confirms', async () => {
    const { c, email } = await owner();
    const other = await owner();
    const newEmail = uniqueEmail();

    expect((await c.post('/auth/email/change', { newEmail, currentPassword: 'wrong-password-1' })).statusCode).toBe(400);
    expect((await c.post('/auth/email/change', { newEmail: other.email, currentPassword: GOOD_PASSWORD })).statusCode).toBe(409);
    expect((await c.post('/auth/email/change', { newEmail, currentPassword: GOOD_PASSWORD })).statusCode).toBe(202);
    expect((await c.get('/auth/me')).json<MeResponse>().user.email).toBe(email); // not yet

    const { token, text } = await latestEmail(newEmail);
    expect(text).toContain('/confirm-email-change?token=');
    expect((await client(app).post('/auth/email/change/confirm', { token })).statusCode).toBe(200);

    const me = (await c.get('/auth/me')).json<MeResponse>();
    expect(me.user).toMatchObject({ email: newEmail, emailVerified: true });
    expect((await latestEmail(email)).subject).toMatch(/email address was changed/i);
    expect((await client(app).post('/auth/login', { email: newEmail, password: GOOD_PASSWORD })).statusCode).toBe(200);
    expect((await client(app).post('/auth/email/change/confirm', { token })).statusCode).toBe(400);
  });
});

describe('email change (customers)', () => {
  it('switches the customer email on this store only', async () => {
    const shop = await tenant(uniqueSlug());
    const c = client(app, { host: shop.host, cookieName: 'bl_cust' });
    const email = uniqueEmail();
    await c.post('/storefront/account/signup', { email, password: GOOD_PASSWORD });
    const newEmail = uniqueEmail();
    expect((await c.post('/storefront/account/email/change', { newEmail, currentPassword: GOOD_PASSWORD })).statusCode).toBe(202);
    const { token, text } = await latestEmail(newEmail);
    expect(text).toContain(`http://${shop.host}/account/confirm-email?token=`);
    expect((await c.post('/storefront/account/email/change/confirm', { token })).statusCode).toBe(200);
    expect((await c.get('/storefront/account/me')).json<CustomerMeResponse>().customer.email).toBe(newEmail);
  });
});

describe('admins setting passwords', () => {
  it("sets another admin's password, clears lockout and ends their sessions; not for yourself", async () => {
    const a = await makeAdmin();
    const b = await makeAdmin();
    const ca = client(app, { host: ADMIN_HOST, cookieName: 'bl_admin' });
    const cb = client(app, { host: ADMIN_HOST, cookieName: 'bl_admin' });
    await ca.post('/admin/auth/login', { email: a.email, password: a.password });
    await cb.post('/admin/auth/login', { email: b.email, password: b.password });

    expect((await ca.post(`/admin/admins/${b.id}/password`, { newPassword: 'velvet-harbor-77' })).statusCode).toBe(200);
    expect((await cb.get('/admin/auth/me')).statusCode).toBe(401);
    const relogin = client(app, { host: ADMIN_HOST, cookieName: 'bl_admin' });
    expect((await relogin.post('/admin/auth/login', { email: b.email, password: 'velvet-harbor-77' })).statusCode).toBe(200);
    expect((await ca.post(`/admin/admins/${a.id}/password`, { newPassword: 'velvet-harbor-77' })).statusCode).toBe(422);
  });
});

describe('staff leaving', () => {
  it('lets staff leave, but not the owner', async () => {
    const o = await owner();
    // Staff need a plan with the `staff` feature; give this tenant one directly.
    const { givePlan } = await import('./helpers/plans.js');
    await givePlan(o.me.activeTenantId!, { features: { staff: true }, limits: { staffSeats: 5 } });

    const staffEmail = uniqueEmail();
    expect((await o.c.post('/staff-invitations', { email: staffEmail, permissions: [] })).statusCode).toBe(201);
    const s = client(app);
    await s.post('/staff-invitations/accept', { token: (await latestEmail(staffEmail)).token, password: GOOD_PASSWORD });

    expect((await o.c.post('/staff/leave')).statusCode).toBe(422);
    expect((await s.post('/staff/leave')).statusCode).toBe(200);
    expect((await s.get('/auth/me')).json<MeResponse>()).toMatchObject({ activeTenantId: null, tenants: [] });
    expect((await o.c.get('/staff')).json<{ items: unknown[] }>().items).toHaveLength(1);
  });
});
