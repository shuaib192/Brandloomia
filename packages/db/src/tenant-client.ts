import { getPrisma } from './client.js';
import type { Prisma } from './generated/prisma/client.js';
import { TENANT_MODEL_NAMES } from './generated/tenant-models.js';

// docs/architecture/MULTI-TENANCY.md#2-application-layer-scoping
export const TENANT_MODELS: ReadonlySet<string> = new Set(TENANT_MODEL_NAMES);

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function assertTenantId(tenantId: string): void {
  if (!UUID.test(tenantId)) throw new Error('forTenant: tenantId must be a UUID');
}

/**
 * Tenant-scoped Prisma client. Every query on a tenant-owned model runs in a transaction
 * that first sets `app.tenant_id`, so Postgres RLS only exposes this tenant's rows.
 * Services still set `tenantId` explicitly on create; RLS `WITH CHECK` rejects a wrong one.
 *
 * Don't call this inside `withTenantTransaction` — use the `tx` it gives you instead.
 */
export function forTenant(tenantId: string) {
  assertTenantId(tenantId);
  const prisma = getPrisma();
  return prisma.$extends({
    name: 'tenant-scope',
    query: {
      $allModels: {
        async $allOperations({ model, args, query }) {
          if (!TENANT_MODELS.has(model)) return query(args);
          const [, result] = await prisma.$transaction([
            prisma.$executeRaw`SELECT set_config('app.tenant_id', ${tenantId}, TRUE)`,
            query(args),
          ]);
          return result;
        },
      },
    },
  });
}

export type TenantDb = ReturnType<typeof forTenant>;

/** Multi-step work for one tenant: sets `app.tenant_id` once, then runs `fn` in the same transaction. */
export async function withTenantTransaction<T>(
  tenantId: string,
  fn: (tx: Prisma.TransactionClient) => Promise<T>,
): Promise<T> {
  assertTenantId(tenantId);
  return getPrisma().$transaction(async (tx) => {
    await tx.$executeRaw`SELECT set_config('app.tenant_id', ${tenantId}, TRUE)`;
    return fn(tx);
  });
}
