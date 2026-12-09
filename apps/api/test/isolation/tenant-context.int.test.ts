// Tenant resolution isolation — docs/architecture/MULTI-TENANCY.md#4-testing-isolation.
// The tenant comes ONLY from the Host or the server-side session.
import { getPrisma } from '@brandloomia/db';
import { getPrismaAdmin } from '@brandloomia/db/admin';
import type { TenantFixture } from '@brandloomia/db/testing';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { invalidateHostCache } from '../../src/lib/tenant-resolver.js';
import { buildTestApp, DASHBOARD, member, sessionCookie, tenant, user } from '../helpers/app.js';

let app: FastifyInstance;
let A: TenantFixture;
let B: TenantFixture;

beforeAll(async () => {
  app = await buildTestApp();
  A = await tenant('iso-a');
  B = await tenant('iso-b');
});
afterAll(() => app.close());

async function whoami(headers: Record<string, string>) {
  const res = await app.inject({ method: 'GET', url: '/__test/whoami', headers });
  return res.json<{ tenantId: string | null; userId: string | null; role: string | null }>();
}

describe('public site hosts', () => {
  it("resolves each tenant's own subdomain", async () => {
    expect((await whoami({ host: A.host })).tenantId).toBe(A.id);
    expect((await whoami({ host: B.host })).tenantId).toBe(B.id);
  });

  it('honours X-Forwarded-Host from the web rewrite', async () => {
    expect((await whoami({ host: 'api:4000', 'x-forwarded-host': A.host })).tenantId).toBe(A.id);
  });

  it('ignores tenant hints in client headers and query strings', async () => {
    const res = await app.inject({
      method: 'GET',
      url: `/__test/whoami?tenantId=${B.id}`,
      headers: { host: A.host, 'x-tenant-id': B.id },
    });
    expect(res.json<{ tenantId: string }>().tenantId).toBe(A.id);
  });

  it('unknown hosts resolve to no tenant', async () => {
    expect((await whoami({ host: 'nobody.brandloomia.test' })).tenantId).toBeNull();
    expect((await whoami({ host: 'unverified-custom.example' })).tenantId).toBeNull();
  });

  it('suspended tenants resolve to no tenant', async () => {
    const S = await tenant('iso-suspended');
    await getPrismaAdmin().tenant.update({ where: { id: S.id }, data: { status: 'suspended' } });
    invalidateHostCache(S.host);
    expect((await whoami({ host: S.host })).tenantId).toBeNull();
  });

  it('unverified custom domains resolve to no tenant', async () => {
    await getPrismaAdmin().domain.create({
      data: { tenantId: A.id, host: 'pending.example', type: 'custom', status: 'pending' },
    });
    expect((await whoami({ host: 'pending.example' })).tenantId).toBeNull();
  });
});

describe('dashboard sessions', () => {
  it('uses the active tenant from the session when the user is a member', async () => {
    const owner = await user();
    await member(owner.id, A.id, 'owner');
    const ctx = await whoami({ host: DASHBOARD, cookie: await sessionCookie(owner.id, A.id) });
    expect(ctx).toEqual(expect.objectContaining({ tenantId: A.id, userId: owner.id, role: 'owner' }));
  });

  it("never grants a tenant the user isn't a member of", async () => {
    const owner = await user();
    await member(owner.id, A.id, 'owner');
    const ctx = await whoami({ host: DASHBOARD, cookie: await sessionCookie(owner.id, B.id) });
    expect(ctx.userId).toBe(owner.id);
    expect(ctx.tenantId).toBeNull();
  });

  it('ignores the dashboard session cookie on tenant sites', async () => {
    const owner = await user();
    await member(owner.id, A.id, 'owner');
    const ctx = await whoami({ host: B.host, cookie: await sessionCookie(owner.id, A.id) });
    expect(ctx).toEqual(expect.objectContaining({ tenantId: B.id, userId: null }));
  });

  it('ignores expired and unknown sessions', async () => {
    const owner = await user();
    const cookie = await sessionCookie(owner.id);
    await getPrisma().session.updateMany({ where: { userId: owner.id }, data: { expiresAt: new Date(0) } });
    expect((await whoami({ host: DASHBOARD, cookie })).userId).toBeNull();
    expect((await whoami({ host: DASHBOARD, cookie: 'bl_session=forged' })).userId).toBeNull();
  });
});
