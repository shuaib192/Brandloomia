// prismaAdmin connects as `brandloomia_admin` (BYPASSRLS) and sees every tenant's rows.
// Importable only from apps/api/src/modules/{admin,webhooks}/** and apps/worker (ESLint).
// Use it for the cross-tenant lookup only, then switch to forTenant(). Every write through
// it must create an AuditLog row. See docs/architecture/MULTI-TENANCY.md#platform-level-access.
import { createPrismaClient } from './client.js';
import { requireEnv } from './env.js';
import type { PrismaClient } from './generated/prisma/client.js';

let adminClient: PrismaClient | undefined;

export function getPrismaAdmin(): PrismaClient {
  adminClient ??= createPrismaClient(requireEnv('DATABASE_ADMIN_URL'));
  return adminClient;
}

export async function disconnectPrismaAdmin(): Promise<void> {
  await adminClient?.$disconnect();
  adminClient = undefined;
}
