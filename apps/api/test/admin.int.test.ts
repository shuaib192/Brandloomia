// AUTH-6 (admin login, no 2FA yet) and ADM-1 (impersonation, password-reset trigger).
import { getPrismaAdmin } from '@brandloomia/db/admin';
import { ErrorResponse, type AdminMeResponse, type ImpersonationStartResponse, type MeResponse } from '@brandloomia/shared';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildTestApp, DASHBOARD, ROOT } from './helpers/app.js';
import { ADMIN_HOST, client, GOOD_PASSWORD, latestEmail, makeAdmin, uniqueEmail, uniqueSlug } from './helpers/auth.js';

let app: FastifyInstance;
beforeAll(async () => {
  app = await buildTestApp();
});
afterAll(() => app.close());

const errorOf = (res: { json: () => unknown }) => ErrorResponse.parse(res.json()).error;
const adminClient = () => client(app, { host: ADMIN_HOST, cookieName: 'bl_admin' });

async function loggedInAdmin() {
  const creds = await makeAdmin();
  const c = adminClient();
  const res = await c.post('/admin/auth/login', { email: creds.email, password: creds.password });
  expect(res.statusCode).toBe(200);
  return { c, ...creds };
}

async function tenantWithOwner() {
  const owner = client(app);
  const email = uniqueEmail();
  const res = await owner.post('/auth/signup', {
    email,
    password: GOOD_PASSWORD,
    tenant: { name: 'Owner Shop', slug: uniqueSlug() },
  });
  expect(res.statusCode).toBe(201);
  const me = res.json<MeResponse>();
  return { owner, email, userId: me.user.id, tenantId: me.activeTenantId! };
}

describe('admin login (AUTH-6)', () => {
  it('logs in with a host-only bl_admin cookie and reports the admin', async () => {
    const { c, email } = await loggedInAdmin();
    expect(c.cookie).toMatch(/^bl_admin=/);
    const me = await c.get('/admin/auth/me');
    expect(me.statusCode).toBe(200);
    expect(me.json<AdminMeResponse>().admin.email).toBe(email);
  });

  it('rejects a wrong password and unknown emails with the same error', async () => {
    const { email } = await makeAdmin();
    const a = await adminClient().post('/admin/auth/login', { email, password: 'wrong-password-1' });
    const b = await adminClient().post('/admin/auth/login', { email: uniqueEmail(), password: 'wrong-password-1' });
    expect([a.statusCode, b.statusCode]).toEqual([401, 401]);
    expect(errorOf(a).message).toBe(errorOf(b).message);
  });

  it('locks the account after 5 failures', async () => {
    const { email, password } = await makeAdmin();
    for (let i = 0; i < 5; i += 1) {
      expect((await adminClient().post('/admin/auth/login', { email, password: 'wrong-password-1' })).statusCode).toBe(401);
    }
    const locked = await adminClient().post('/admin/auth/login', { email, password });
    expect(locked.statusCode).toBe(429);
  });

  it('serves admin routes only on the admin host', async () => {
    const dashboard = await client(app).post('/admin/auth/login', { email: 'x@example.test', password: 'whatever-1' });
    expect(dashboard.statusCode).toBe(404);
    const site = await client(app, { host: `someone.${ROOT}` }).get('/admin/auth/me');
    expect(site.statusCode).toBe(404);
  });

  it('requires an admin session; a bl_admin cookie means nothing on the dashboard', async () => {
    expect((await adminClient().get('/admin/admins')).statusCode).toBe(401);
    const { c } = await loggedInAdmin();
    const dashboard = client(app);
    dashboard.setCookie(c.cookie!.replace('bl_admin', 'bl_session'));
    expect((await dashboard.get('/auth/me')).statusCode).toBe(401);
  });

  it('logs out', async () => {
    const { c } = await loggedInAdmin();
    expect((await c.post('/admin/auth/logout')).statusCode).toBe(200);
    expect((await c.get('/admin/auth/me')).statusCode).toBe(401);
  });
});

describe('managing admins', () => {
  it('creates admins (409 on duplicates) and lists them', async () => {
    const { c } = await loggedInAdmin();
    const email = uniqueEmail();
    const created = await c.post('/admin/admins', { email, name: 'New Admin', password: GOOD_PASSWORD });
    expect(created.statusCode).toBe(201);
    expect((await c.post('/admin/admins', { email, name: 'Again', password: GOOD_PASSWORD })).statusCode).toBe(409);
    const list = await c.get('/admin/admins');
    expect(list.json<{ items: { email: string }[] }>().items.map((a) => a.email)).toContain(email);
    const audit = await getPrismaAdmin().auditLog.findFirst({ where: { action: 'admin.created', targetId: created.json<{ id: string }>().id } });
    expect(audit?.actorType).toBe('admin');
  });

  it('deactivating an admin ends their session; you cannot deactivate yourself', async () => {
    const first = await loggedInAdmin();
    const second = await loggedInAdmin();
    const res = await first.c.patch(`/admin/admins/${second.id}`, { isActive: false });
    expect(res.statusCode).toBe(200);
    expect((await second.c.get('/admin/auth/me')).statusCode).toBe(401);
    expect((await first.c.patch(`/admin/admins/${first.id}`, { isActive: false })).statusCode).toBe(422);
  });

  it('changes the admin password and ends their other sessions', async () => {
    const { c, email, password } = await loggedInAdmin();
    const other = adminClient();
    await other.post('/admin/auth/login', { email, password });
    const res = await c.post('/admin/auth/password/change', { currentPassword: password, newPassword: 'velvet-harbor-77' });
    expect(res.statusCode).toBe(200);
    expect((await c.get('/admin/auth/me')).statusCode).toBe(200);
    expect((await other.get('/admin/auth/me')).statusCode).toBe(401);
  });
});

describe('impersonation (ADM-1)', () => {
  it('needs a reason, and 404s for unknown tenants', async () => {
    const { c } = await loggedInAdmin();
    const { tenantId } = await tenantWithOwner();
    expect((await c.post(`/admin/tenants/${tenantId}/impersonations`, { reason: 'short' })).statusCode).toBe(400);
    const unknown = await c.post('/admin/tenants/00000000-0000-4000-8000-000000000000/impersonations', {
      reason: 'Customer asked for help with their shop',
    });
    expect(unknown.statusCode).toBe(404);
  });

  it('opens a 30-minute dashboard session as the owner, with sensitive actions blocked', async () => {
    const admin = await loggedInAdmin();
    const { tenantId, userId } = await tenantWithOwner();
    const reason = 'Customer asked for help with their shop';
    const start = await admin.c.post(`/admin/tenants/${tenantId}/impersonations`, { reason });
    expect(start.statusCode).toBe(201);
    const { url } = start.json<ImpersonationStartResponse>();
    expect(url.startsWith(`http://${DASHBOARD}/impersonate?token=`)).toBe(true);
    const token = decodeURIComponent(new URL(url).searchParams.get('token')!);

    const viewer = client(app);
    const opened = await viewer.post('/auth/impersonation', { token });
    expect(opened.statusCode).toBe(200);
    expect(opened.json<MeResponse>()).toMatchObject({ impersonated: true, activeTenantId: tenantId, user: { id: userId } });

    const session = await getPrismaAdmin().session.findFirstOrThrow({ where: { userId, impersonatedBy: admin.id } });
    expect(session.expiresAt.getTime() - Date.now()).toBeLessThanOrEqual(30 * 60 * 1000);

    // Blocked while viewing as the owner.
    const change = await viewer.post('/auth/password/change', { currentPassword: GOOD_PASSWORD, newPassword: 'velvet-harbor-77' });
    expect(change.statusCode).toBe(403);
    expect((await viewer.post('/auth/logout-all')).statusCode).toBe(403);

    // Single use.
    expect((await client(app).post('/auth/impersonation', { token })).statusCode).toBe(400);

    const started = await getPrismaAdmin().auditLog.findFirstOrThrow({
      where: { action: 'admin.impersonation.started', tenantId, actorId: admin.id },
    });
    expect(started.metadata).toEqual({ reason });

    expect((await viewer.post('/auth/impersonation/end')).statusCode).toBe(200);
    expect((await viewer.get('/auth/me')).statusCode).toBe(401);
    await expect(
      getPrismaAdmin().auditLog.findFirst({ where: { action: 'admin.impersonation.ended', tenantId, actorId: admin.id } }),
    ).resolves.not.toBeNull();
  });

  it('ending is only for impersonation sessions', async () => {
    const { owner } = await tenantWithOwner();
    expect((await owner.post('/auth/impersonation/end')).statusCode).toBe(404);
  });
});

describe('password reset trigger (ADM-1)', () => {
  it('emails the user a reset link and audits it', async () => {
    const admin = await loggedInAdmin();
    const { email, userId } = await tenantWithOwner();
    const res = await admin.c.post(`/admin/users/${userId}/password-reset`);
    expect(res.statusCode).toBe(202);
    expect((await latestEmail(email)).subject).toMatch(/reset/i);
    await expect(
      getPrismaAdmin().auditLog.findFirst({ where: { action: 'admin.user.password-reset-sent', targetId: userId } }),
    ).resolves.not.toBeNull();
  });
});
