# Multi-Tenancy

**Model:** one database, shared tables, every tenant-owned row has a `tenantId`. Isolation is enforced **twice**:

1. **Application layer** — a tenant-scoped Prisma client that every request uses.
2. **Database layer** — Postgres Row-Level Security (RLS), so even a buggy query can't read another tenant's rows.

Background: [ADR-0004](../adr/0004-shared-db-tenant-scoping.md).

---

## 1. Resolving the tenant

| Host | Resolves to | Context |
|---|---|---|
| `brandloomia.com`, `www.brandloomia.com` | Marketing site | No tenant |
| `app.brandloomia.com` | Tenant dashboard | Tenant from **session** (the user's active tenant) |
| `admin.brandloomia.com` | Admin app | No tenant (admin can act across tenants, audited) |
| `{slug}.brandloomia.com` | Tenant public site | Tenant from **slug** |
| Any other host | Tenant public site | Tenant from verified **custom domain** |

### Resolution steps (public sites)

```
host = request Host header, lowercased, port stripped
if host in PLATFORM_HOSTS → platform route
if host ends with ".brandloomia.com":
    slug = first label
    tenant = Domain where host = host AND type = subdomain
    if none: check SlugRedirect (renamed slugs) → 301 to new host
else:
    tenant = Domain where host = host AND type = custom AND status = verified
if no tenant or tenant.status != active → 404 page (no info leak about why)
```

- Cache the host → tenant lookup in memory for 60 seconds; bust it on domain/slug changes.
- **Never** take `tenantId` from the request body, query string or a client header. Only from the resolved host or the server-side session.

### Reserved slugs

Defined in `packages/shared/src/constants/reserved-slugs.ts`. Includes at least:
`www, app, admin, api, api-hooks, mail, smtp, status, docs, help, support, blog, cdn, static, assets, media, dashboard, billing, login, signup, auth, account, brandloomia`, and offensive/brand-impersonation words as needed.

Slug rules: `^[a-z0-9](?:[a-z0-9-]{1,38}[a-z0-9])$` (3–40 chars, no leading/trailing hyphen).

---

## 2. Application-layer scoping

Every API request that touches tenant data gets a **tenant context** early (Fastify `preHandler`):

```ts
// apps/api/src/plugins/tenant-context.ts (sketch)
request.tenant = await resolveTenant(request); // from host or session
request.db = forTenant(request.tenant.id);     // tenant-scoped Prisma client
```

Route handlers use `request.db`, **never** the raw client.

### The tenant-scoped client

```ts
// packages/db/src/tenant-client.ts (sketch — follow current Prisma docs)
import { Prisma } from '@prisma/client';
import { prisma } from './client';

export function forTenant(tenantId: string) {
  return prisma.$extends({
    query: {
      $allModels: {
        async $allOperations({ model, args, query }) {
          if (!TENANT_MODELS.has(model)) return query(args);

          // Run the query in a transaction that first sets the tenant for RLS.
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
```

- `TENANT_MODELS` is generated from the schema (every model with a `tenantId` field, minus the platform tables below) by `packages/db/scripts/generate-tenant-models.ts` during `pnpm generate`, so it can't go out of date.
- **Platform tables with a `tenantId`** — `Domain`, `TenantMember`, `StaffInvitation`, `AuditLog`, `SlugRedirect`, `WebhookEvent` — are deliberately *not* RLS-scoped ([DATA-MODEL.md](./DATA-MODEL.md#entity-groups)): they're read before a tenant is known or span tenants. They're listed in `packages/db/src/platform-tables.ts`; adding to that list is a security decision that needs review.
- On `create`, services still set `tenantId` explicitly; RLS's `WITH CHECK` rejects a wrong one.
- For multi-step work, use an interactive transaction that sets `app.tenant_id` once at the start.

### Platform-level access

Some code legitimately works across tenants: admin panel, membership expiry job, platform analytics, and the platform billing webhook (it finds the invoice by reference before the tenant is known). It uses a **separate client** (`prismaAdmin`) that connects as a database role with `BYPASSRLS`. Rules:

- `apps/admin` (Next.js) never touches the database. Its endpoints live in `apps/api/src/modules/admin/`, behind admin-session auth (AUTH-6).
- `prismaAdmin` is importable only from `apps/api/src/modules/admin/**`, the platform webhook handler in `apps/api/src/modules/webhooks/**`, `apps/worker`, and test code (to seed tenants A and B) — enforced by an ESLint `no-restricted-imports` rule.
- Use it for the cross-tenant lookup only. Once the tenant is known, switch to `forTenant(tenantId)` for the rest of the work.
- Every write through it creates an `AuditLog` row.

---

## 3. Database-layer scoping (RLS)

### Database roles

| Role | Used by | Rights |
|---|---|---|
| `brandloomia_owner` | Migrations only | Owns tables |
| `brandloomia_app` | `api` | CRUD, **subject to RLS** (no `BYPASSRLS`) |
| `brandloomia_admin` | `api` admin module + platform webhook, worker | CRUD with `BYPASSRLS` |

Because tables are owned by `brandloomia_owner` and RLS is **forced**, the app role can't skip policies.

### RLS policy template

Add this in the migration for every new tenant-owned table:

```sql
ALTER TABLE "Product" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Product" FORCE ROW LEVEL SECURITY;

CREATE POLICY tenant_isolation ON "Product"
  USING      ("tenantId" = NULLIF(current_setting('app.tenant_id', TRUE), '')::uuid)
  WITH CHECK ("tenantId" = NULLIF(current_setting('app.tenant_id', TRUE), '')::uuid);
```

If `app.tenant_id` isn't set, the expression is `NULL`, the comparison is never true, and **no rows are visible**. Failing closed is what we want.

> **Why `NULLIF`:** after a pooled connection has run a transaction with `set_config('app.tenant_id', …, TRUE)`, Postgres keeps the setting defined on that connection with the value `''` (not `NULL`). Without `NULLIF`, an unscoped query on that connection fails with `invalid input syntax for type uuid: ""` instead of returning no rows. Found by `packages/db/test/rls.int.test.ts`.

### CI guard

A script in `packages/db/scripts/check-rls.ts` (`pnpm --filter @brandloomia/db check-rls`) queries `pg_policies` and `information_schema.columns` and fails the build if any table with a `tenantId` column (other than the platform tables) lacks RLS, isn't **forced**, or lacks a `tenant_isolation` policy with both `USING` and `WITH CHECK` on `app.tenant_id`. It also fails if the generated `TENANT_MODELS` list and the database disagree, or if `brandloomia_app` can bypass RLS.

Table grants for the app and admin roles live in the first Prisma migration (so every database the migrations run against gets them); the roles themselves are cluster-level and created outside migrations (`infra/docker/postgres-init/01-roles.sql` for dev/CI). `AuditLog` is append-only: the app and admin roles have no `UPDATE`/`DELETE` on it.

---

## 4. Testing isolation

Required tests (run in CI on every PR), using two seeded tenants A and B:

| Test | Expectation |
|---|---|
| Logged in as A, `GET /api/products/:idOfB` | 404 |
| Logged in as A, `PATCH`/`DELETE` B's resource | 404, row unchanged |
| A creates a product with `tenantId` of B in the body | Ignored/rejected; product belongs to A |
| Raw query via `forTenant(A)` on every tenant model | Returns 0 rows belonging to B |
| Query with `brandloomia_app` role and **no** `app.tenant_id` | Returns 0 rows |
| Storefront on A's host requests B's product slug | 404 |
| Customer of A logs in on B's host | Fails (customers are per tenant) |

See [TESTING.md](../engineering/TESTING.md#tenant-isolation-tests). Implemented so far: `packages/db/test/rls.int.test.ts` (forTenant/RLS for every tenant model) and `apps/api/test/isolation/` (tenant resolution from Host and session).

---

## 5. Caching per tenant

- Next.js cache tags: `tenant:<tenantId>`, `tenant:<tenantId>:page:<pageId>`, `tenant:<tenantId>:product:<productId>`.
- Publish → `revalidateTag('tenant:<id>')`. Product edit → its product tag + listing tags.
- Never include user-specific data (cart, account) in cached HTML; load it client-side.
