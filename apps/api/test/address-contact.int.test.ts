// TEN-3 (changing the web address) and the contact form on tenant sites.
import { getPrisma } from '@brandloomia/db';
import { ErrorResponse, type ContactMessageList, type MeResponse, type PublicSiteResponse } from '@brandloomia/shared';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildTestApp, member, ROOT, sessionCookie, user } from './helpers/app.js';
import { client, GOOD_PASSWORD, latestEmail, uniqueEmail, uniqueSlug } from './helpers/auth.js';
import { givePlan } from './helpers/plans.js';

let app: FastifyInstance;
beforeAll(async () => {
  app = await buildTestApp();
});
afterAll(() => app.close());

const errorOf = (res: { json: () => unknown }) => ErrorResponse.parse(res.json()).error;

async function owner({ verified = true, publish = true } = {}) {
  const c = client(app);
  const slug = uniqueSlug();
  const email = uniqueEmail();
  const me = (await c.post('/auth/signup', { email, password: GOOD_PASSWORD, tenant: { name: 'Ada Bakery', slug } })).json<MeResponse>();
  await givePlan(me.activeTenantId!, { features: { blog: true }, limits: { pages: 10 } });
  await getPrisma().user.update({ where: { id: me.user.id }, data: { emailVerifiedAt: new Date() } });
  expect((await c.post('/onboarding', { templateKey: 'classic' })).statusCode).toBe(200);
  if (publish) expect((await c.post('/site/publish', {})).statusCode).toBe(200);
  if (!verified) await getPrisma().user.update({ where: { id: me.user.id }, data: { emailVerifiedAt: null } });
  return { c, slug, email, tenantId: me.activeTenantId!, visitor: () => client(app, { host: `${slug}.${ROOT}` }) };
}
async function visit(slug: string) {
  const res = await app.inject({ method: 'GET', url: `/internal/sites/resolve?host=${slug}.${ROOT}`, headers: { host: 'api:4000' } });
  return res.statusCode === 200 ? res.json<PublicSiteResponse>() : null;
}

describe('changing the web address (TEN-3)', () => {
  it('moves the site, redirects the old address and keeps it from others', async () => {
    const o = await owner();
    const next = uniqueSlug();
    await visit(o.slug); // both hosts in the cache
    await visit(next);
    expect((await o.c.patch('/tenants/slug', { slug: next })).json()).toEqual({ slug: next });

    expect(await visit(next)).toMatchObject({ state: 'live', tenant: { slug: next } });
    expect(await visit(o.slug)).toEqual({ state: 'moved', host: `${next}.${ROOT}` });
    const host = (slug: string) => app.inject({ method: 'GET', url: `/internal/sites/host?host=${slug}.${ROOT}`, headers: { host: 'api:4000' } });
    expect((await host(o.slug)).json()).toEqual({ movedTo: `${next}.${ROOT}` });
    expect((await host(next)).json()).toEqual({ movedTo: null });
    expect((await host(uniqueSlug())).statusCode).toBe(404);
    expect((await o.c.get('/auth/me')).json<MeResponse>().tenants[0]!.slug).toBe(next);

    const available = await client(app).get(`/tenants/slug-availability?slug=${o.slug}`);
    expect(available.json()).toMatchObject({ available: false, reason: 'taken' });
    const thief = await client(app).post('/auth/signup', { email: uniqueEmail(), password: GOOD_PASSWORD, tenant: { name: 'Thief', slug: o.slug } });
    expect(thief.statusCode).toBe(409);
    expect((await (await owner({ publish: false })).c.patch('/tenants/slug', { slug: o.slug })).statusCode).toBe(409);
  });

  it('can go back to its own old address', async () => {
    const o = await owner();
    const next = uniqueSlug();
    await o.c.patch('/tenants/slug', { slug: next });
    expect((await o.c.patch('/tenants/slug', { slug: o.slug })).statusCode).toBe(200);
    expect(await visit(o.slug)).toMatchObject({ state: 'live' });
    expect(await visit(next)).toEqual({ state: 'moved', host: `${o.slug}.${ROOT}` });
  });

  it('frees the old address after 90 days', async () => {
    const o = await owner();
    await o.c.patch('/tenants/slug', { slug: uniqueSlug() });
    await getPrisma().slugRedirect.update({ where: { slug: o.slug }, data: { expiresAt: new Date(Date.now() - 1000) } });
    expect(await visit(o.slug)).toBeNull();
    const other = await owner({ publish: false });
    expect((await other.c.patch('/tenants/slug', { slug: o.slug })).statusCode).toBe(200);
  });

  it('refuses taken, reserved and badly formed addresses, staff, and too many changes', async () => {
    const [a, b] = [await owner({ publish: false }), await owner({ publish: false })];
    const taken = await a.c.patch('/tenants/slug', { slug: b.slug });
    expect(taken.statusCode).toBe(409);
    expect(errorOf(taken).details).toMatchObject({ fieldErrors: { slug: [expect.any(String)] } });
    expect((await a.c.patch('/tenants/slug', { slug: 'admin' })).statusCode).toBe(400);
    expect((await a.c.patch('/tenants/slug', { slug: 'a b' })).statusCode).toBe(400);

    const staff = await user();
    await member(staff.id, a.tenantId, 'staff', ['site.edit']);
    const s = client(app);
    s.setCookie(await sessionCookie(staff.id, a.tenantId));
    expect((await s.patch('/tenants/slug', { slug: uniqueSlug() })).statusCode).toBe(403);

    for (let i = 0; i < 3; i++) expect((await a.c.patch('/tenants/slug', { slug: uniqueSlug() })).statusCode).toBe(200);
    expect((await a.c.patch('/tenants/slug', { slug: uniqueSlug() })).statusCode).toBe(429);
  });
});

const hello = { name: 'Chidi', email: 'chidi@example.test', message: 'Do you make wedding cakes?' };
const inbox = async (c: ReturnType<typeof client>, query = '') => (await c.get(`/contact-messages${query}`)).json<ContactMessageList>().items;

describe('contact form', () => {
  it('saves the message, emails the owner, and can be read and deleted', async () => {
    const o = await owner();
    expect((await o.visitor().post('/storefront/contact-messages', { ...hello, phone: '0801' })).statusCode).toBe(201);
    const [message] = await inbox(o.c);
    expect(message).toMatchObject({ ...hello, phone: '0801', status: 'new' });
    const mail = await latestEmail(o.email);
    expect(mail.subject).toBe('New message on your Ada Bakery website');
    expect(mail.text).toContain(hello.message);

    expect((await o.c.patch(`/contact-messages/${message!.id}`, { status: 'read' })).json()).toMatchObject({ status: 'read' });
    expect(await inbox(o.c, '?status=new')).toEqual([]);
    expect((await o.c.delete(`/contact-messages/${message!.id}`)).statusCode).toBe(204);
    expect(await inbox(o.c)).toEqual([]);
  });

  it("never shows, changes or deletes another tenant's messages", async () => {
    const [a, b] = [await owner(), await owner()];
    await a.visitor().post('/storefront/contact-messages', hello);
    const [message] = await inbox(a.c);
    expect(await inbox(b.c)).toEqual([]);
    expect((await b.c.patch(`/contact-messages/${message!.id}`, { status: 'spam' })).statusCode).toBe(404);
    expect((await b.c.delete(`/contact-messages/${message!.id}`)).statusCode).toBe(404);
    expect(await inbox(a.c)).toHaveLength(1);
  });

  it('drops bots quietly, checks fields, limits visitors and needs a published site', async () => {
    const o = await owner();
    const v = o.visitor();
    expect((await v.post('/storefront/contact-messages', { ...hello, website: 'http://spam.test' })).statusCode).toBe(201);
    expect((await v.post('/storefront/contact-messages', { ...hello, email: 'nope' })).statusCode).toBe(400);
    expect(await inbox(o.c)).toEqual([]);
    for (let i = 0; i < 5; i++) expect((await v.post('/storefront/contact-messages', hello)).statusCode).toBe(201);
    expect((await v.post('/storefront/contact-messages', hello)).statusCode).toBe(429);

    const draft = await owner({ publish: false });
    expect((await draft.visitor().post('/storefront/contact-messages', hello)).statusCode).toBe(404);
    expect((await o.c.post('/storefront/contact-messages', hello)).statusCode).toBe(404); // dashboard host
  });

  it("doesn't email an unconfirmed owner, and needs permission to read", async () => {
    const o = await owner({ verified: false });
    expect((await o.visitor().post('/storefront/contact-messages', hello)).statusCode).toBe(201);
    expect((await latestEmail(o.email)).subject).not.toContain('New message');
    const staff = await user();
    await member(staff.id, o.tenantId, 'staff', ['orders.view']);
    const s = client(app);
    s.setCookie(await sessionCookie(staff.id, o.tenantId));
    expect((await s.get('/contact-messages')).statusCode).toBe(403);
  });
});
