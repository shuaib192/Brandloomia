// Integration-test helpers (docs/engineering/TESTING.md). Tests never touch the dev database:
// each package gets its own `<db>_test_<suffix>` database, recreated and migrated once per run,
// and tests connect as the same restricted roles as production.
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { createPrismaClient } from './client.js';
import type { PrismaClient } from './generated/prisma/client.js';
import type { TenantModelName } from './generated/tenant-models.js';

const DB_URL_VARS = ['DATABASE_URL', 'DATABASE_ADMIN_URL', 'DATABASE_MIGRATE_URL'] as const;
const ROOT_ENV = fileURLToPath(new URL('../../../.env', import.meta.url));
const ORIGINAL_MIGRATE_URL = 'BRANDLOOMIA_DEV_MIGRATE_URL';

function loadRootEnv(): void {
  // Never overrides variables that are already set (CI passes real env vars).
  if (existsSync(ROOT_ENV)) process.loadEnvFile(ROOT_ENV);
}

function toTestUrl(url: string, suffix: string): string {
  const parsed = new URL(url);
  const name = parsed.pathname.replace(/^\//, '').replace(/_test_\w+$/, '');
  if (!name) throw new Error(`Database URL has no database name: ${parsed.origin}`);
  parsed.pathname = `/${name}_test_${suffix}`;
  return parsed.toString();
}

/**
 * Points DATABASE_* at the test database for `suffix`. Call from a Vitest `setupFiles`
 * module so every test worker uses it.
 */
export function useTestDatabase(suffix: string): void {
  loadRootEnv();
  for (const name of DB_URL_VARS) {
    const value = process.env[name];
    if (!value) throw new Error(`Integration tests need ${name} (see .env.example)`);
    if (name === 'DATABASE_MIGRATE_URL' && !process.env[ORIGINAL_MIGRATE_URL]) {
      process.env[ORIGINAL_MIGRATE_URL] = value;
    }
    process.env[name] = toTestUrl(value, suffix);
  }
}

/**
 * Drops and recreates the test database for `suffix`, then applies all migrations.
 * Call from a Vitest `globalSetup` module (once per run).
 */
export async function prepareTestDatabase(suffix: string): Promise<void> {
  loadRootEnv();
  const devMigrateUrl = process.env[ORIGINAL_MIGRATE_URL] ?? process.env.DATABASE_MIGRATE_URL;
  if (!devMigrateUrl) throw new Error('Integration tests need DATABASE_MIGRATE_URL');
  const testMigrateUrl = toTestUrl(devMigrateUrl, suffix);
  const testDbName = new URL(testMigrateUrl).pathname.slice(1);

  // The owner role has CREATEDB in dev/CI (infra/docker/postgres-init/01-roles.sql).
  const owner = createPrismaClient(devMigrateUrl);
  try {
    await owner.$executeRawUnsafe(`DROP DATABASE IF EXISTS "${testDbName}" WITH (FORCE)`);
    await owner.$executeRawUnsafe(`CREATE DATABASE "${testDbName}"`);
  } finally {
    await owner.$disconnect();
  }

  const prismaCli = createRequire(import.meta.url).resolve('prisma/build/index.js');
  execFileSync(process.execPath, [prismaCli, 'migrate', 'deploy'], {
    cwd: fileURLToPath(new URL('..', import.meta.url)),
    env: { ...process.env, DATABASE_MIGRATE_URL: testMigrateUrl },
    stdio: 'pipe',
  });
}

export interface TenantFixture {
  id: string;
  slug: string;
  host: string;
  /** One row id per tenant-owned model. */
  ids: Record<TenantModelName, string>;
}

/**
 * Creates one row of every tenant-owned model for a tenant. Adding a model to the schema
 * without adding it here is a type error, so isolation tests can't silently skip it.
 */
export const TENANT_MODEL_FIXTURES: Record<
  TenantModelName,
  (db: PrismaClient, tenantId: string) => Promise<{ id: string }>
> = {
  Site: (db, tenantId) => db.site.create({ data: { tenantId } }),
};

/**
 * Creates an active tenant with a verified subdomain and one row of every tenant-owned
 * model. Pass an admin (BYPASSRLS) client.
 */
export async function createTenantFixture(
  admin: PrismaClient,
  { slug, rootDomain = 'localhost' }: { slug: string; rootDomain?: string },
): Promise<TenantFixture> {
  const host = `${slug}.${rootDomain}`;
  const tenant = await admin.tenant.create({
    data: {
      slug,
      name: `Tenant ${slug}`,
      domains: { create: { host, type: 'subdomain', status: 'verified', isPrimary: true } },
    },
  });
  const ids = {} as Record<TenantModelName, string>;
  for (const [model, create] of Object.entries(TENANT_MODEL_FIXTURES) as [
    TenantModelName,
    (typeof TENANT_MODEL_FIXTURES)[TenantModelName],
  ][]) {
    ids[model] = (await create(admin, tenant.id)).id;
  }
  return { id: tenant.id, slug, host, ids };
}
