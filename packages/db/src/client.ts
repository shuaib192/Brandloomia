import { PrismaPg } from '@prisma/adapter-pg';
import { requireEnv } from './env.js';
import { PrismaClient } from './generated/prisma/client.js';

export function createPrismaClient(connectionString: string): PrismaClient {
  return new PrismaClient({ adapter: new PrismaPg({ connectionString }) });
}

let appClient: PrismaClient | undefined;

/**
 * Raw client for the `brandloomia_app` role (subject to RLS). Use it only for platform
 * tables (User, Session, Tenant, Domain, TenantMember, AuditLog). Tenant-owned data goes
 * through `forTenant()` — on its own this client sees zero tenant-owned rows.
 */
export function getPrisma(): PrismaClient {
  appClient ??= createPrismaClient(requireEnv('DATABASE_URL'));
  return appClient;
}

export async function disconnectPrisma(): Promise<void> {
  await appClient?.$disconnect();
  appClient = undefined;
}
