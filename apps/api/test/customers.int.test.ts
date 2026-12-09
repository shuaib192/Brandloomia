// AUTH-8: customer accounts per tenant site, guest claims, and isolation between tenants.
import { forTenant } from '@brandloomia/db';
import { getPrismaAdmin } from '@brandloomia/db/admin';
import { ErrorResponse, type CustomerMeResponse } from '@brandloomia/shared';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { findOrCreateGuestCustomer } from '../src/modules/customers/service.js';
import { buildTestApp, tenant } from './helpers/app.js';
import { client, GOOD_PASSWORD, latestEmail, uniqueEmail, uniqueSlug } from './helpers/auth.js';

let app: FastifyInstance;
let A: Awaited<ReturnType<typeof tenant>>;
let B: Awaited<ReturnType<typeof tenant>>;

beforeAll(async () => {
  app = await buildTestApp();
  A = await tenant(uniqueSlug());
  B = await tenant(uniqueSlug());
});
afterAll(() => app.close());

const errorOf = (res: { json: () => unknown }) => ErrorResponse.parse(res.json()).error;
const shopper = (host: string) => client(app, { host, cookieName: 'bl_cust' });

async function signedUpAt(host: string) {
  const c = shopper(host);
  const email = uniqueEmail();
  const res = await c.post('/storefront/account/signup', { email, password: GOOD_PASSWORD, name: 'Chidi' });
  expect(res.statusCode).toBe(201);
  return { c, email, me: res.json<CustomerMeResponse>() };
}

describe('customer signup and login', () => {
  it('signs up on the tenant site, logs in with bl_cust and emails a branded verification link', async () => {
    const { c, email, me } = await signedUpAt(A.host);
    expect(me.customer).toMatchObject({ email, name: 'Chidi', emailVerified: false });
    expect(c.cookie).toMatch(/^bl_cust=/);

    const mail = await latestEmail(email);
    expect(mail.subject).toContain(`Tenant ${A.slug}`);
    expect(mail.text).toContain(`http://${A.host}/account/verify-email?token=`);

    expect((await c.post('/storefront/account/email/verify', { token: mail.token })).statusCode).toBe(200);
    expect((await c.get('/storefront/account/me')).json<CustomerMeResponse>().customer.emailVerified).toBe(true);
  });

  it('logs in and out', async () => {
    const { email } = await signedUpAt(A.host);
    const c = shopper(A.host);
    expect((await c.post('/storefront/account/login', { email, password: 'wrong-password-1' })).statusCode).toBe(401);
    expect((await c.post('/storefront/account/login', { email, password: GOOD_PASSWORD })).statusCode).toBe(200);
    expect((await c.get('/storefront/account/me')).statusCode).toBe(200);
    expect((await c.post('/storefront/account/logout')).statusCode).toBe(200);
    expect((await c.get('/storefront/account/me')).statusCode).toBe(401);
  });

  it('rejects a second account for the same email with 409', async () => {
    const { email } = await signedUpAt(A.host);
    const res = await shopper(A.host).post('/storefront/account/signup', { email, password: GOOD_PASSWORD });
    expect(res.statusCode).toBe(409);
    expect(errorOf(res).details?.fieldErrors).toHaveProperty('email');
  });

  it('updates the profile', async () => {
    const { c } = await signedUpAt(A.host);
    const res = await c.patch('/storefront/account/me', { phone: '+234 801 234 5678', acceptsMarketing: true });
    expect(res.statusCode).toBe(200);
    expect(res.json<CustomerMeResponse>().customer).toMatchObject({ phone: '+234 801 234 5678', acceptsMarketing: true });
  });

  it('only exists on tenant sites', async () => {
    expect((await client(app).post('/storefront/account/login', { email: 'a@b.test', password: 'x' })).statusCode).toBe(404);
    expect((await shopper('nobody-here.brandloomia.test').get('/storefront/account/me')).statusCode).toBe(404);
  });
});

describe('isolation between tenants (AUTH.md#end-customers)', () => {
  it("a customer of A can't log in at B, and the same email can sign up separately at B", async () => {
    const { email } = await signedUpAt(A.host);
    expect((await shopper(B.host).post('/storefront/account/login', { email, password: GOOD_PASSWORD })).statusCode).toBe(401);
    const atB = await shopper(B.host).post('/storefront/account/signup', { email, password: 'other-password-9' });
    expect(atB.statusCode).toBe(201);
    expect(atB.json<CustomerMeResponse>().customer.id).not.toBe((await getPrismaAdmin().customer.findFirstOrThrow({ where: { tenantId: A.id, email } })).id);
  });

  it("A's session cookie means nothing on B's site", async () => {
    const { c } = await signedUpAt(A.host);
    const atB = shopper(B.host);
    atB.setCookie(c.cookie);
    expect((await atB.get('/storefront/account/me')).statusCode).toBe(401);
  });

  it("A's emailed tokens don't work on B's site", async () => {
    const { email } = await signedUpAt(A.host);
    const { token } = await latestEmail(email);
    expect((await shopper(B.host).post('/storefront/account/email/verify', { token })).statusCode).toBe(400);
  });
});

describe('passwords', () => {
  it('resets by email: same answer for unknown emails, signs out every device', async () => {
    const { c, email } = await signedUpAt(A.host);
    const unknown = await shopper(A.host).post('/storefront/account/password/forgot', { email: uniqueEmail() });
    const known = await shopper(A.host).post('/storefront/account/password/forgot', { email });
    expect([unknown.statusCode, known.statusCode]).toEqual([202, 202]);
    expect(unknown.json()).toEqual(known.json());

    const { token, text } = await latestEmail(email);
    expect(text).toContain(`http://${A.host}/account/reset-password?token=`);
    expect((await shopper(A.host).post('/storefront/account/password/reset', { token, password: 'velvet-harbor-77' })).statusCode).toBe(200);
    expect((await c.get('/storefront/account/me')).statusCode).toBe(401);
    expect((await shopper(A.host).post('/storefront/account/login', { email, password: 'velvet-harbor-77' })).statusCode).toBe(200);
  });

  it('changes the password and keeps only this session', async () => {
    const { c, email } = await signedUpAt(A.host);
    const other = shopper(A.host);
    await other.post('/storefront/account/login', { email, password: GOOD_PASSWORD });
    const res = await c.post('/storefront/account/password/change', { currentPassword: GOOD_PASSWORD, newPassword: 'velvet-harbor-77' });
    expect(res.statusCode).toBe(200);
    expect((await c.get('/storefront/account/me')).statusCode).toBe(200);
    expect((await other.get('/storefront/account/me')).statusCode).toBe(401);
  });

  it('locks the account after 10 failures', async () => {
    const { email } = await signedUpAt(A.host);
    const customer = await getPrismaAdmin().customer.findFirstOrThrow({ where: { tenantId: A.id, email } });
    await getPrismaAdmin().customer.update({ where: { id: customer.id }, data: { failedLoginCount: 9 } });
    expect((await shopper(A.host).post('/storefront/account/login', { email, password: 'wrong-password-1' })).statusCode).toBe(401);
    expect((await shopper(A.host).post('/storefront/account/login', { email, password: GOOD_PASSWORD })).statusCode).toBe(429);
  });
});

describe('guest checkout accounts', () => {
  it('a guest who signs up gets a claim link, then sets a password', async () => {
    const email = uniqueEmail();
    const guest = await findOrCreateGuestCustomer(forTenant(A.id), A.id, { email, name: 'Guest' });
    expect(guest.isNew).toBe(true);
    expect((await findOrCreateGuestCustomer(forTenant(A.id), A.id, { email })).id).toBe(guest.id);

    const signup = await shopper(A.host).post('/storefront/account/signup', { email, password: GOOD_PASSWORD });
    expect(signup.statusCode).toBe(202);
    const { token, subject } = await latestEmail(email);
    expect(subject).toMatch(/finish setting up/i);

    expect((await shopper(A.host).post('/storefront/account/password/reset', { token, password: GOOD_PASSWORD })).statusCode).toBe(200);
    const login = await shopper(A.host).post('/storefront/account/login', { email, password: GOOD_PASSWORD });
    expect(login.statusCode).toBe(200);
    expect(login.json<CustomerMeResponse>().customer).toMatchObject({ id: guest.id, emailVerified: true });
  });

  it('forgot-password for a guest also sends a claim link', async () => {
    const email = uniqueEmail();
    await findOrCreateGuestCustomer(forTenant(A.id), A.id, { email });
    await shopper(A.host).post('/storefront/account/password/forgot', { email });
    expect((await latestEmail(email)).subject).toMatch(/finish setting up/i);
  });
});
