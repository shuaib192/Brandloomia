// Database-level tenant isolation (docs/engineering/TESTING.md#tenant-isolation-tests).
// Runs against Postgres as brandloomia_app, exactly like production.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { getPrismaAdmin, disconnectPrismaAdmin } from '../src/admin.js';
import { disconnectPrisma, getPrisma } from '../src/client.js';
import { TENANT_MODEL_NAMES, type TenantModelName } from '../src/generated/tenant-models.js';
import { forTenant, withTenantTransaction, type TenantDb } from '../src/tenant-client.js';
import { createTenantFixture, type TenantFixture } from '../src/testing.js';

interface Delegate {
  findMany(args?: object): Promise<{ id: string; tenantId: string }[]>;
  findUnique(args: object): Promise<{ id: string } | null>;
  updateMany(args: object): Promise<{ count: number }>;
  deleteMany(args: object): Promise<{ count: number }>;
}

function delegate(db: unknown, model: TenantModelName): Delegate {
  const key = model.charAt(0).toLowerCase() + model.slice(1);
  return (db as Record<string, Delegate>)[key]!;
}

let A: TenantFixture;
let B: TenantFixture;
let dbA: TenantDb;

beforeAll(async () => {
  const admin = getPrismaAdmin();
  A = await createTenantFixture(admin, { slug: 'tenant-a' });
  B = await createTenantFixture(admin, { slug: 'tenant-b' });
  dbA = forTenant(A.id);
});

afterAll(async () => {
  await disconnectPrisma();
  await disconnectPrismaAdmin();
});

describe('TENANT_MODELS', () => {
  it('is generated from the schema and not empty', () => {
    expect(TENANT_MODEL_NAMES.length).toBeGreaterThan(0);
  });
});

describe.each(TENANT_MODEL_NAMES)('%s isolation', (model) => {
  it('forTenant(A) lists only A rows', async () => {
    const rows = await delegate(dbA, model).findMany();
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.every((r) => r.tenantId === A.id)).toBe(true);
  });

  it("forTenant(A) cannot read B's row by id", async () => {
    await expect(delegate(dbA, model).findUnique({ where: { id: B.ids[model] } })).resolves.toBeNull();
  });

  it("forTenant(A) cannot update or delete B's row", async () => {
    const where = { where: { id: B.ids[model] } };
    await expect(delegate(dbA, model).updateMany({ ...where, data: { updatedAt: new Date() } })).resolves.toEqual({ count: 0 });
    await expect(delegate(dbA, model).deleteMany(where)).resolves.toEqual({ count: 0 });
    await expect(delegate(getPrismaAdmin(), model).findUnique(where)).resolves.not.toBeNull();
  });

  it('the app role with no app.tenant_id sees zero rows', async () => {
    await expect(delegate(getPrisma(), model).findMany()).resolves.toEqual([]);
  });
});

describe('RLS WITH CHECK', () => {
  it("rejects writing B's tenantId through forTenant(A)", async () => {
    const admin = getPrismaAdmin();
    const lonely = await admin.tenant.create({ data: { slug: 'tenant-c', name: 'C' } });
    await expect(dbA.site.create({ data: { tenantId: lonely.id } })).rejects.toThrow();
    await expect(admin.site.findUnique({ where: { tenantId: lonely.id } })).resolves.toBeNull();
  });
});

describe('withTenantTransaction', () => {
  it('scopes every query in the transaction to the tenant', async () => {
    const sites = await withTenantTransaction(B.id, (tx) => tx.site.findMany());
    expect(sites.map((s) => s.tenantId)).toEqual([B.id]);
  });

  it('rejects a non-UUID tenant id before touching the database', () => {
    expect(() => forTenant("x' OR 1=1 --")).toThrow(/UUID/);
  });
});
