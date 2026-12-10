// AUTH-9: staff invitations and permissions, owner-only management, tenant isolation.
import { getPrismaAdmin } from '@brandloomia/db/admin';
import type { InvitationPreviewResponse, MeResponse, StaffInvitationSummary, StaffMember } from '@brandloomia/shared';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildTestApp } from './helpers/app.js';
import { client, GOOD_PASSWORD, latestEmail, uniqueEmail, uniqueSlug } from './helpers/auth.js';
import { givePlan, type PlanShape } from './helpers/plans.js';

let app: FastifyInstance;
beforeAll(async () => {
  app = await buildTestApp();
});
afterAll(() => app.close());

const STAFF_PLAN: PlanShape = { features: { staff: true }, limits: { staffSeats: 5 } };

async function owner(plan: PlanShape | null = STAFF_PLAN) {
  const c = client(app);
  const email = uniqueEmail();
  const res = await c.post('/auth/signup', { email, password: GOOD_PASSWORD, tenant: { name: 'Team Shop', slug: uniqueSlug() } });
  expect(res.statusCode).toBe(201);
  const me = res.json<MeResponse>();
  if (plan) await givePlan(me.activeTenantId!, plan);
  return { c, email, userId: me.user.id, tenantId: me.activeTenantId! };
}

async function invite(o: Awaited<ReturnType<typeof owner>>, email = uniqueEmail(), permissions = ['site.edit', 'orders.view']) {
  const res = await o.c.post('/staff-invitations', { email, permissions });
  expect(res.statusCode).toBe(201);
  const { token } = await latestEmail(email);
  return { email, token: token!, invitation: res.json<StaffInvitationSummary>() };
}

describe('inviting a new person', () => {
  it('previews, then creates the account and joins as staff with the invited permissions', async () => {
    const o = await owner();
    const { email, token } = await invite(o);
    expect((await latestEmail(email)).text).toContain('/accept-invite?token=');

    const preview = await client(app).get(`/staff-invitations/preview?token=${encodeURIComponent(token)}`);
    expect(preview.statusCode).toBe(200);
    expect(preview.json<InvitationPreviewResponse>()).toMatchObject({ email, tenantName: 'Team Shop', accountExists: false });

    const staff = client(app);
    expect((await staff.post('/staff-invitations/accept', { token })).statusCode).toBe(400); // password needed
    const accepted = await staff.post('/staff-invitations/accept', { token, name: 'Bola', password: GOOD_PASSWORD });
    expect(accepted.statusCode).toBe(200);
    const me = accepted.json<MeResponse>();
    expect(me).toMatchObject({ activeTenantId: o.tenantId, user: { email, emailVerified: true } });
    expect(me.tenants).toEqual([expect.objectContaining({ id: o.tenantId, role: 'staff' })]);

    const member = await getPrismaAdmin().tenantMember.findFirstOrThrow({ where: { tenantId: o.tenantId, user: { email } } });
    expect(member.permissions).toEqual(['orders.view', 'site.edit']);

    // Single use.
    expect((await client(app).post('/staff-invitations/accept', { token, password: GOOD_PASSWORD })).statusCode).toBe(400);
  });
});

describe('inviting someone who already has an account', () => {
  it('must be accepted while logged in as the invited email', async () => {
    const o = await owner();
    const invitee = await owner(); // owns another tenant
    const stranger = await owner();
    const { token } = await invite(o, invitee.email);

    const preview = await client(app).get(`/staff-invitations/preview?token=${encodeURIComponent(token)}`);
    expect(preview.json<InvitationPreviewResponse>().accountExists).toBe(true);

    expect((await client(app).post('/staff-invitations/accept', { token })).statusCode).toBe(401);
    expect((await stranger.c.post('/staff-invitations/accept', { token })).statusCode).toBe(403);
    const accepted = await invitee.c.post('/staff-invitations/accept', { token });
    expect(accepted.statusCode).toBe(200);
    const me = accepted.json<MeResponse>();
    expect(me.activeTenantId).toBe(o.tenantId);
    expect(me.tenants.map((t) => t.role).sort()).toEqual(['owner', 'staff']);
  });
});

describe('managing the team (owner only)', () => {
  async function teamWithStaff() {
    const o = await owner();
    const { token } = await invite(o);
    const staff = client(app);
    const me = (await staff.post('/staff-invitations/accept', { token, password: GOOD_PASSWORD })).json<MeResponse>();
    return { o, staff, staffUserId: me.user.id };
  }

  it('lists the team, updates permissions and removes staff', async () => {
    const { o, staff, staffUserId } = await teamWithStaff();
    const list = await o.c.get('/staff');
    expect(list.json<{ items: StaffMember[] }>().items.map((m) => m.role)).toEqual(['owner', 'staff']);

    const patched = await o.c.patch(`/staff/${staffUserId}`, { permissions: ['products.manage'] });
    expect(patched.statusCode).toBe(200);
    expect(patched.json<StaffMember>().permissions).toEqual(['products.manage']);

    expect((await o.c.delete(`/staff/${staffUserId}`)).statusCode).toBe(204);
    expect((await staff.get('/auth/me')).json<MeResponse>().activeTenantId).toBeNull();
    await expect(getPrismaAdmin().auditLog.findFirst({ where: { action: 'staff.removed', targetId: staffUserId } })).resolves.not.toBeNull();
  });

  it("staff can't manage the team", async () => {
    const { staff } = await teamWithStaff();
    expect((await staff.get('/staff')).statusCode).toBe(403);
    expect((await staff.post('/staff-invitations', { email: uniqueEmail(), permissions: [] })).statusCode).toBe(403);
  });

  it("the owner's own access can't be edited, and members can't be re-invited", async () => {
    const { o } = await teamWithStaff();
    expect((await o.c.patch(`/staff/${o.userId}`, { permissions: [] })).statusCode).toBe(422);
    expect((await o.c.post('/staff-invitations', { email: o.email, permissions: [] })).statusCode).toBe(409);
  });

  it('rejects unknown permissions', async () => {
    const o = await owner();
    expect((await o.c.post('/staff-invitations', { email: uniqueEmail(), permissions: ['billing.manage'] })).statusCode).toBe(400);
  });

  it('revoked invitations stop working, and re-inviting replaces the old one', async () => {
    const o = await owner();
    const email = uniqueEmail();
    const first = await invite(o, email);
    const second = await invite(o, email);
    expect((await client(app).get(`/staff-invitations/preview?token=${encodeURIComponent(first.token)}`)).statusCode).toBe(400);
    const pending = await o.c.get('/staff-invitations');
    expect(pending.json<{ items: StaffInvitationSummary[] }>().items.map((i) => i.id)).toEqual([second.invitation.id]);

    expect((await o.c.delete(`/staff-invitations/${second.invitation.id}`)).statusCode).toBe(204);
    expect((await client(app).post('/staff-invitations/accept', { token: second.token, password: GOOD_PASSWORD })).statusCode).toBe(400);
  });
});

describe('tenant isolation', () => {
  it("another tenant's invitations and staff are 404", async () => {
    const a = await owner();
    const b = await owner();
    const { invitation, token } = await invite(a);
    const staff = client(app);
    const staffId = (await staff.post('/staff-invitations/accept', { token, password: GOOD_PASSWORD })).json<MeResponse>().user.id;
    const { invitation: pendingA } = await invite(a);

    expect((await b.c.delete(`/staff-invitations/${pendingA.id}`)).statusCode).toBe(404);
    expect((await b.c.patch(`/staff/${staffId}`, { permissions: [] })).statusCode).toBe(404);
    expect((await b.c.delete(`/staff/${staffId}`)).statusCode).toBe(404);
    expect((await b.c.get('/staff-invitations')).json<{ items: unknown[] }>().items).toEqual([]);
    expect(invitation.id).not.toBe(pendingA.id);
  });

  describe('plan gating (PLANS-AND-GATING.md)', () => {
    it('needs the staff feature', async () => {
      const o = await owner({ limits: { staffSeats: 5 } });
      const res = await o.c.post('/staff-invitations', { email: uniqueEmail(), permissions: [] });
      expect(res.statusCode).toBe(403);
      expect(res.json()).toMatchObject({ error: { code: 'PLAN_FEATURE_UNAVAILABLE', details: { feature: 'staff' } } });
    });

    it('pending invitations hold a seat; re-inviting the same email does not take another', async () => {
      const o = await owner({ features: { staff: true }, limits: { staffSeats: 2 } });
      const first = await invite(o);
      await invite(o, first.email); // replaces the first: still one seat
      await invite(o);
      const res = await o.c.post('/staff-invitations', { email: uniqueEmail(), permissions: [] });
      expect(res.statusCode).toBe(403);
      expect(res.json()).toMatchObject({ error: { code: 'PLAN_LIMIT_REACHED', details: { limit: 'staffSeats', max: 2, current: 2 } } });

      // Revoking frees the seat.
      const pending = (await o.c.get('/staff-invitations')).json<{ items: StaffInvitationSummary[] }>().items;
      expect((await o.c.delete(`/staff-invitations/${pending[0]!.id}`)).statusCode).toBe(204);
      await invite(o);
    });

    it('parallel invites cannot overshoot the limit', async () => {
      const o = await owner({ features: { staff: true }, limits: { staffSeats: 1 } });
      const results = await Promise.all(
        [1, 2, 3].map(() => o.c.post('/staff-invitations', { email: uniqueEmail(), permissions: [] })),
      );
      expect(results.map((r) => r.statusCode).sort()).toEqual([201, 403, 403]);
    });
  });
});
