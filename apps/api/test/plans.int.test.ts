// Plans and limits engine: entitlement + fallback, usage, public plans, admin plan CRUD (ADM-2)
// and manual assignment (BILL-6). docs/architecture/PLANS-AND-GATING.md
import { getPrisma } from '@brandloomia/db';
import { getPrismaAdmin } from '@brandloomia/db/admin';
import {
  ErrorResponse,
  type AdminPlan,
  type MeResponse,
  type MembershipSummary,
  type PublicPlan,
  type UsageResponse,
} from '@brandloomia/shared';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { invalidateEntitlement } from '../src/lib/entitlement.js';
import { buildTestApp } from './helpers/app.js';
import { TEST_TRIAL_PLAN } from './helpers/constants.js';
import { ADMIN_HOST, client, GOOD_PASSWORD, makeAdmin, uniqueEmail, uniqueSlug } from './helpers/auth.js';
import { givePlan } from './helpers/plans.js';

let app: FastifyInstance;
beforeAll(async () => {
  app = await buildTestApp();
});
afterAll(() => app.close());

const errorOf = (res: { json: () => unknown }) => ErrorResponse.parse(res.json()).error;

async function owner() {
  const c = client(app);
  const res = await c.post('/auth/signup', {
    email: uniqueEmail(),
    password: GOOD_PASSWORD,
    tenant: { name: 'Plan Shop', slug: uniqueSlug() },
  });
  expect(res.statusCode).toBe(201);
  return { c, tenantId: res.json<MeResponse>().activeTenantId! };
}

async function loggedInAdmin() {
  const creds = await makeAdmin();
  const c = client(app, { host: ADMIN_HOST, cookieName: 'bl_admin' });
  expect((await c.post('/admin/auth/login', { email: creds.email, password: creds.password })).statusCode).toBe(200);
  return { c, id: creds.id };
}

function planBody(key: string, overrides: Record<string, unknown> = {}) {
  return {
    key,
    name: `Plan ${key}`,
    priceMinor: 500_000,
    currency: 'NGN',
    term: 'monthly',
    features: { ecommerce: true, staff: true },
    limits: { pages: 10, products: 50, staffSeats: 3, storageMb: 1024 },
    ...overrides,
  };
}

describe('entitlement and usage', () => {
  it('a new business is on a trial; once it ends unpaid there is no plan at all (no free plan)', async () => {
    const o = await owner();
    const trial = (await o.c.get('/usage')).json<UsageResponse>().entitlement;
    expect(trial).toMatchObject({ status: 'trialing', planKey: TEST_TRIAL_PLAN });
    const days = (Date.parse(trial.expiresAt!) - Date.now()) / 86_400_000;
    expect(days).toBeGreaterThan(29.9);
    expect(days).toBeLessThanOrEqual(30);

    await getPrismaAdmin().membership.updateMany({ where: { tenantId: o.tenantId }, data: { expiresAt: new Date(Date.now() - 1000) } });
    invalidateEntitlement(o.tenantId);
    const res = await o.c.get('/usage');
    expect(res.statusCode).toBe(200);
    const body = res.json<UsageResponse>();
    expect(body.entitlement).toMatchObject({ status: 'none', planKey: null, features: { staff: false } });
    expect(body.usage.pages).toEqual({ current: 0, max: 0 });
  });

  it('reports the current plan and usage (pending invitations count as seats)', async () => {
    const o = await owner();
    const key = await givePlan(o.tenantId, { features: { staff: true }, limits: { staffSeats: 3, pages: null } });
    expect((await o.c.post('/staff-invitations', { email: uniqueEmail(), permissions: [] })).statusCode).toBe(201);
    const body = (await o.c.get('/usage')).json<UsageResponse>();
    expect(body.entitlement).toMatchObject({ planKey: key, status: 'active', features: { staff: true } });
    expect(body.usage.staffSeats).toEqual({ current: 1, max: 3 });
    expect(body.usage.pages).toEqual({ current: 0, max: null });
  });

  it('needs a logged-in member', async () => {
    expect((await client(app).get('/usage')).statusCode).toBe(401);
  });

  it('ignores a lapsed membership the sweep has not caught yet', async () => {
    const o = await owner();
    await givePlan(o.tenantId, { features: { staff: true } });
    // Expired 4 days ago: past the 3-day grace.
    await getPrismaAdmin().membership.updateMany({
      where: { tenantId: o.tenantId },
      data: { expiresAt: new Date(Date.now() - 4 * 24 * 60 * 60 * 1000) },
    });
    invalidateEntitlement(o.tenantId);
    expect((await o.c.get('/usage')).json<UsageResponse>().entitlement.status).toBe('none');
  });
});

describe('admin plans (ADM-2) and public plans', () => {
  it('creates, lists and edits plans; only active public plans are public', async () => {
    const { c } = await loggedInAdmin();
    const pub = `pub-${Date.now().toString(36)}`;
    const hidden = `hid-${Date.now().toString(36)}`;
    const created = await c.post('/admin/plans', planBody(pub, { sortOrder: -100 }));
    expect(created.statusCode).toBe(201);
    const plan = created.json<AdminPlan>();
    expect(plan).toMatchObject({ key: pub, isPublic: true, features: { ecommerce: true, blog: false }, limits: { vcards: 0 } });
    expect((await c.post('/admin/plans', planBody(hidden, { isPublic: false }))).statusCode).toBe(201);

    expect(errorOf(await c.post('/admin/plans', planBody(pub))).code).toBe('CONFLICT');

    const keys = (await client(app).get('/billing/plans')).json<{ items: PublicPlan[] }>().items.map((p) => p.key);
    expect(keys).toContain(pub);
    expect(keys).not.toContain(hidden);
    expect((await c.get('/admin/plans')).json<{ items: AdminPlan[] }>().items.map((p) => p.key)).toContain(hidden);

    const edited = await c.patch(`/admin/plans/${plan.id}`, { isActive: false, limits: { pages: 5 } });
    expect(edited.statusCode).toBe(200);
    // Fields not sent keep their values (sortOrder was -100; .partial() used to reset it to 0).
    expect(edited.json<AdminPlan>()).toMatchObject({ isActive: false, sortOrder: -100, isPublic: true, limits: { pages: 5, products: 0 } });
    expect((await client(app).get('/billing/plans')).json<{ items: PublicPlan[] }>().items.map((p) => p.key)).not.toContain(pub);

    const audit = await getPrisma().auditLog.findMany({ where: { targetId: plan.id }, orderBy: { createdAt: 'asc' } });
    expect(audit.map((a) => a.action)).toEqual(['admin.plan.created', 'admin.plan.updated']);
  });

  it('validates plan input and needs an admin', async () => {
    const { c } = await loggedInAdmin();
    expect((await c.post('/admin/plans', planBody('Bad Key'))).statusCode).toBe(400);
    expect((await c.post('/admin/plans', planBody(`neg-${Date.now()}`, { limits: { pages: -1 } }))).statusCode).toBe(400);
    expect((await client(app, { host: ADMIN_HOST, cookieName: 'bl_admin' }).get('/admin/plans')).statusCode).toBe(401);
    expect((await client(app).get('/admin/plans')).statusCode).toBe(404);
  });

  it('plan edits reach tenants on the plan straight away', async () => {
    const { c } = await loggedInAdmin();
    const o = await owner();
    const key = `live-${Date.now().toString(36)}`;
    const plan = (await c.post('/admin/plans', planBody(key))).json<AdminPlan>();
    expect((await c.post(`/admin/tenants/${o.tenantId}/memberships`, { planKey: key })).statusCode).toBe(201);
    expect((await o.c.get('/usage')).json<UsageResponse>().usage.pages.max).toBe(10);

    await c.patch(`/admin/plans/${plan.id}`, { limits: { pages: 20 } });
    expect((await o.c.get('/usage')).json<UsageResponse>().usage.pages.max).toBe(20);
  });
});

describe('manual assignment (BILL-6)', () => {
  it('puts a tenant on a plan, replacing the current membership, and audits it', async () => {
    const { c, id: adminId } = await loggedInAdmin();
    const o = await owner();
    await givePlan(o.tenantId, {});
    const key = `bank-${Date.now().toString(36)}`;
    await c.post('/admin/plans', planBody(key, { term: 'yearly' }));

    const res = await c.post(`/admin/tenants/${o.tenantId}/memberships`, { planKey: key, note: 'Bank transfer ref 123' });
    expect(res.statusCode).toBe(201);
    const m = res.json<MembershipSummary>();
    expect(m).toMatchObject({ planKey: key, status: 'active', source: 'admin' });
    const days = (Date.parse(m.expiresAt) - Date.parse(m.startsAt)) / 86_400_000;
    expect(days).toBeGreaterThanOrEqual(365);

    const all = await getPrismaAdmin().membership.findMany({ where: { tenantId: o.tenantId }, select: { status: true } });
    // The trial and givePlan's membership are both ended.
    expect(all.map((x) => x.status).sort()).toEqual(['active', 'cancelled', 'cancelled']);
    expect((await o.c.get('/usage')).json<UsageResponse>().entitlement).toMatchObject({ planKey: key, features: { ecommerce: true } });

    const audit = await getPrisma().auditLog.findFirst({ where: { action: 'admin.membership.assigned', targetId: m.id } });
    expect(audit).toMatchObject({ actorId: adminId, tenantId: o.tenantId });
  });

  it('404s an unknown tenant and rejects unknown plans or past dates', async () => {
    const { c } = await loggedInAdmin();
    const o = await owner();
    expect((await c.post('/admin/tenants/00000000-0000-4000-8000-000000000000/memberships', { planKey: 'starter' })).statusCode).toBe(404);
    expect(errorOf(await c.post(`/admin/tenants/${o.tenantId}/memberships`, { planKey: 'no-such-plan' })).code).toBe('VALIDATION_FAILED');
    const key = `past-${Date.now().toString(36)}`;
    await c.post('/admin/plans', planBody(key));
    const past = await c.post(`/admin/tenants/${o.tenantId}/memberships`, { planKey: key, expiresAt: '2020-01-01T00:00:00Z' });
    expect(errorOf(past).code).toBe('VALIDATION_FAILED');
  });
});

describe('trial plan (PLANS-AND-GATING.md#trials)', () => {
  it('admins see and set the plan new businesses trial; it must be active with trial days', async () => {
    const { c } = await loggedInAdmin();
    expect((await c.get('/admin/trial-plan')).json()).toEqual({ planKey: TEST_TRIAL_PLAN, planName: 'Test trial', trialDays: 30 });
    const noTrial = `nt-${Date.now().toString(36)}`;
    await c.post('/admin/plans', planBody(noTrial));
    expect(errorOf(await c.put('/admin/trial-plan', { planKey: noTrial })).code).toBe('VALIDATION_FAILED');
    expect(errorOf(await c.put('/admin/trial-plan', { planKey: 'does-not-exist' })).code).toBe('VALIDATION_FAILED');
    // Setting the same plan again (other files run in parallel, so the value never changes here).
    expect((await c.put('/admin/trial-plan', { planKey: TEST_TRIAL_PLAN })).json<{ planKey: string }>().planKey).toBe(TEST_TRIAL_PLAN);
    expect(await getPrisma().auditLog.count({ where: { action: 'admin.trial_plan.updated' } })).toBeGreaterThanOrEqual(1);
    expect((await client(app).get('/admin/trial-plan')).statusCode).toBe(404);
  });
});
