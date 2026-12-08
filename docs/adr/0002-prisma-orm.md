# 0002 — Prisma as the ORM

- **Status:** Accepted
- **Date:** 2026-12-08
- **Deciders:** Brandloomia founding team

## Context
We need a TypeScript-friendly way to define a large schema (40+ tables over time), run safe migrations, and enforce tenant scoping. The team includes a developer who is still learning, so readability and good errors matter.

## Decision
Use **Prisma** for schema, migrations and queries. Use a Prisma **client extension** for tenant scoping and Postgres **RLS** as a second layer. Use `$queryRaw` (tagged templates only) for complex reporting queries.

## Options considered
| Option | Pros | Cons |
|---|---|---|
| **Prisma** | Fully typed results, readable schema file, reliable migrations, large community | RLS needs a transaction-based workaround; JSON fields are loosely typed |
| TypeORM | Decorator-based entities, flexible | Weaker types for relations/partial selects, flaky migration generation, uneven maintenance history |
| Drizzle | Close to SQL, lightweight, good for RLS and complex queries | Younger ecosystem; more SQL knowledge needed |

## Consequences
- `schema.prisma` in `packages/db` is the source of truth for the data model.
- JSONB fields (`Section.data`, `Site.theme`, plan `features`/`limits`) must be validated with Zod before writing.
- RLS policies are added by hand in SQL migrations; `check-rls` CI script guards against missing ones.
- Revisit if RLS/transaction overhead becomes a measurable performance problem.
