# 0004 — Shared database with tenantId scoping + RLS

- **Status:** Accepted
- **Date:** 2026-12-08
- **Deciders:** Brandloomia founding team

## Context
We expect many small tenants. Each needs its data isolated, but separate databases per tenant would multiply migrations, connections and backups.

## Decision
One Postgres database, shared tables. Every tenant-owned row has a `tenantId`. Isolation is enforced by (1) a tenant-scoped Prisma client used by all request handlers and (2) **forced Row-Level Security** policies on every tenant-owned table, keyed on a per-transaction `app.tenant_id` setting. Cross-tenant work uses a separate DB role with `BYPASSRLS`, restricted to admin and worker code.

## Options considered
| Option | Pros | Cons |
|---|---|---|
| **Shared tables + tenantId + RLS** | One schema, one migration path, cheap per tenant, DB-level safety net | Must be disciplined; RLS adds some query overhead |
| Schema per tenant | Strong separation | Thousands of schemas; slow migrations; Prisma support awkward |
| Database per tenant | Strongest separation | Expensive, complex ops, connection limits |
| Shared tables, app scoping only | Simplest | One missed `where` leaks data |

## Consequences
- All tenant tables need `tenantId` indexed and an RLS policy (enforced by CI).
- Requests that touch tenant data run in a transaction that sets `app.tenant_id`.
- Isolation tests are mandatory in CI.
- If a very large tenant ever needs it, it can be moved to its own database later because all its rows are identifiable by `tenantId`.
