// CI guard: every table with a tenantId column (except documented platform tables) must
// have RLS enabled AND forced, plus a `tenant_isolation` policy with USING and WITH CHECK
// on app.tenant_id. Also checks the app role can't bypass RLS.
// docs/architecture/MULTI-TENANCY.md#ci-guard
import { createPrismaClient } from '../src/client.js';
import { TENANT_MODEL_NAMES } from '../src/generated/tenant-models.js';
import { PLATFORM_TABLES_WITH_TENANT_ID } from '../src/platform-tables.js';

interface TableRow {
  table: string;
  rls: boolean;
  forced: boolean;
  qual: string | null;
  withCheck: string | null;
}

const url = process.env.DATABASE_MIGRATE_URL;
if (!url) throw new Error('check-rls needs DATABASE_MIGRATE_URL');
const db = createPrismaClient(url);
const problems: string[] = [];

try {
  const tables = await db.$queryRaw<TableRow[]>`
    SELECT c.relname AS "table",
           c.relrowsecurity AS "rls",
           c.relforcerowsecurity AS "forced",
           p.qual AS "qual",
           p.with_check AS "withCheck"
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace AND n.nspname = 'public'
    JOIN information_schema.columns col
      ON col.table_schema = 'public' AND col.table_name = c.relname AND col.column_name = 'tenantId'
    LEFT JOIN pg_policies p
      ON p.schemaname = 'public' AND p.tablename = c.relname AND p.policyname = 'tenant_isolation'
    WHERE c.relkind = 'r'
    ORDER BY c.relname`;

  const platform = new Set<string>(PLATFORM_TABLES_WITH_TENANT_ID);
  const checked: string[] = [];

  for (const t of tables) {
    if (platform.has(t.table)) continue;
    checked.push(t.table);
    if (!t.rls) problems.push(`${t.table}: RLS is not enabled`);
    if (!t.forced) problems.push(`${t.table}: RLS is not forced`);
    if (!t.qual?.includes('app.tenant_id')) problems.push(`${t.table}: missing tenant_isolation USING (app.tenant_id)`);
    if (!t.withCheck?.includes('app.tenant_id')) problems.push(`${t.table}: missing tenant_isolation WITH CHECK (app.tenant_id)`);
  }

  // The generated TENANT_MODELS list (used by forTenant) must match the database.
  const inDb = new Set(checked);
  for (const model of TENANT_MODEL_NAMES) {
    if (!inDb.has(model)) problems.push(`${model}: tenant model in schema.prisma but no "${model}" table with tenantId — run migrations?`);
  }
  for (const table of checked) {
    if (!(TENANT_MODEL_NAMES as readonly string[]).includes(table)) {
      problems.push(`${table}: has tenantId + RLS in the DB but is not a tenant model in schema.prisma`);
    }
  }

  const [appRole] = await db.$queryRaw<{ bypass: boolean; superuser: boolean }[]>`
    SELECT rolbypassrls AS "bypass", rolsuper AS "superuser" FROM pg_roles WHERE rolname = 'brandloomia_app'`;
  if (!appRole) problems.push('role brandloomia_app does not exist');
  else if (appRole.bypass || appRole.superuser) problems.push('brandloomia_app must not have BYPASSRLS or SUPERUSER');

  if (problems.length) {
    process.stderr.write(`check-rls FAILED:\n${problems.map((p) => `  ✗ ${p}`).join('\n')}\n`);
    process.exitCode = 1;
  } else {
    process.stdout.write(`check-rls passed: ${checked.length} tenant table(s) protected (${checked.join(', ')}).\n`);
  }
} finally {
  await db.$disconnect();
}
