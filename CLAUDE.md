# CLAUDE.md — Brandloomia

Multi-tenant, white-label SaaS website builder. `docs/` is the source of truth (start at `docs/README.md`).

## Working rules
- Before working on a feature, read the relevant doc in `docs/` (architecture, PRD requirement IDs, MVP-SCOPE). Only build what MVP-SCOPE marks **In** for v1 unless told otherwise.
- If code and docs disagree, or two docs disagree, **stop and tell me**. Do not guess or silently pick one.
- Items marked **Proposed** or **Open** (and `D-n` entries in `docs/product/OPEN-DECISIONS.md`) are not final. Flag them when your work depends on one.
- Changing behavior or architecture? Say which doc needs updating in the same change.

## Ownership
- I own the backend only: `apps/api`, `apps/worker`, `packages/db`, `packages/shared`, `infra/`.
- Do **not** build frontend UI in `apps/web` or `apps/admin` beyond minimal placeholders.

## Stack
TypeScript (strict, `noUncheckedIndexedAccess`), Node LTS, pnpm workspaces + Turborepo, Fastify, Prisma, PostgreSQL, Zod, BullMQ + Redis (jobs), pino, Vitest, Docker Compose, Caddy.
- Ask before adding any dependency or external service not listed in `docs/architecture/TECH-STACK.md`.
- No `any` (use `unknown` and narrow). No default exports. Files are kebab-case. Types are inferred from Zod.

## Tenant isolation (docs/architecture/MULTI-TENANCY.md)
- Every tenant-owned row has `tenantId`. Isolation is enforced twice: tenant-scoped Prisma client **and** Postgres RLS.
- **Never** take `tenantId` from the body, query string or a client header. Get it only from the resolved Host or the server-side session.
- Routes and services use `request.db` / `ctx.db` (`forTenant(tenantId)`), **never** the raw Prisma client.
- `apps/admin` never touches the DB; admin endpoints live in `apps/api/src/modules/admin/`.
- `prismaAdmin` (BYPASSRLS) is only for `modules/admin`, the platform webhook handler (`modules/webhooks`) and `apps/worker`. Use it only for cross-tenant lookups, then switch to `forTenant()`. Every write through it creates an `AuditLog` row.
- On create, still set `tenantId` explicitly. For multi-step work, use an interactive transaction that sets `app.tenant_id` once.
- Every new tenant-owned table's migration must enable **and force** RLS and add the `tenant_isolation` policy (USING + WITH CHECK). `check-rls.ts` must pass.
- Another tenant's resource returns **404** (not 403). An unknown or inactive host returns 404 without saying why.
- New tenant-data endpoints need isolation tests using tenants A and B (see MULTI-TENANCY.md §4). A new tenant-owned model also needs an entry in `TENANT_MODEL_FIXTURES` (`packages/db/src/testing.ts`). Never add to `PLATFORM_TABLES_WITH_TENANT_ID` without asking me.

## Payments: rules that are never broken (docs/architecture/PAYMENTS.md)
1. Never trust a client-side "payment successful". Only a verified webhook **plus** a server-side `verifyPayment` changes state.
2. Idempotency: `WebhookEvent` is unique on `(provider, eventId)` and `Payment` is unique on `(provider, providerRef)`. A re-delivered webhook does nothing.
3. Amounts are integers in minor units. Compare the verified amount and currency to what we expected. On a mismatch, don't fulfil and raise an alert.
4. Webhook routes receive the **raw body** for signature checks (use a Fastify content parser on those routes).
5. Gateway secrets are encrypted at rest (AES-256-GCM, `ENCRYPTION_KEY`) and **never** returned to the browser. Show only the last 4 characters.
6. Webhooks respond in < 5 s. Do slow work in BullMQ jobs.
7. Log every webhook, without secrets.
- All Paystack webhooks (billing and tenant sales) hit `/webhooks/paystack`; route by our reference prefix. Tenants sell through Paystack split payments, with no tenant gateways or secrets (ADR-0007).
- Jobs: IDs-only payloads, idempotent handlers, enqueue after the DB transaction commits.
- Also: re-price carts from the DB and never trust client prices. Decrement stock only on paid, with a `stock >= qty` check.

## API conventions (docs/engineering/CONVENTIONS.md)
- REST, JSON. Paths are kebab-case plural nouns. The API serves routes without the `/api` prefix (`web` rewrites `/api/*`).
- Validate every body, query and params with Zod. Every route sets `schema.tags`, `summary` and `response` (errors too); these feed `/docs` (dev/staging only).
- Status codes: 200, 201, 204, 400 validation, 401 unauthenticated, 403 forbidden or plan feature missing, 404 not found or other tenant's, 409 conflict, 422 business rule, 429 rate limited.
- Lists use `?cursor=<id>&limit=20` and return `{ items, nextCursor }`.
- Error shape is always:
  ```json
  { "error": { "code": "VALIDATION_FAILED", "message": "Human-readable summary", "details": { "fieldErrors": {} } } }
  ```
  Codes live in `packages/shared/src/errors.ts`. Clients switch on `code`, never `message`.
- Money: integer `*Minor` fields plus `currency`. Use the helpers in `packages/shared/src/money.ts` and never floats.
- Dates are stored in UTC (`timestamptz`). Cron schedules are written in WAT.
- Logging: use `ctx.log` (pino), never `console.log`. Log IDs, not personal data.
- Comments explain *why*, citing the doc or requirement ID (e.g. `// SHOP-4: ...`).

## Module layout (apps/api)
```
apps/api/src/modules/<name>/
├── routes.ts        HTTP only: parse, call service, shape response
├── service.ts       business logic; receives (ctx, input); ctx = { db, tenant, user, entitlement, log }
├── schemas.ts       Zod input/output schemas
└── <name>.test.ts
```
- Services never read `request` directly.
- Services that create plan-limited resources call `assertWithinLimit`.
- Sensitive actions write an `AuditLog` row (see SECURITY.md).

## Definition of done
Run `pnpm lint`, `pnpm typecheck` and `pnpm test`, and all must pass before saying a task is done. If any fail or can't run, say so and show the output.

## Git
- Never add a `Co-Authored-By: Claude` (or any Claude attribution) trailer to commit messages. To turn it off in Claude Code itself, set `"attribution": { "commit": "" }` in your user settings (`~/.claude/settings.json`).

## Secrets
- Never commit `.env`, keys, gateway credentials or any secret. Keep `.env.example` up to date with placeholder values only.
