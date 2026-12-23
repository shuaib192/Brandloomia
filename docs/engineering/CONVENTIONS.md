# Code Conventions

Formatting is automatic (Prettier). Most rules are enforced by ESLint and TypeScript. This page covers what tools can't.

## TypeScript

- `strict: true`, `noUncheckedIndexedAccess: true`. No `any` — use `unknown` and narrow.
- Prefer types inferred from Zod: `type ProductInput = z.infer<typeof ProductInput>`.
- No default exports except where a framework needs them (Next.js pages/layouts).

## Naming

| Thing | Style | Example |
|---|---|---|
| Files | kebab-case | `tenant-context.ts` |
| React components | PascalCase file + name | `ProductCard.tsx` |
| Variables, functions | camelCase | `assertWithinLimit` |
| Types, Zod schemas | PascalCase | `PlanLimits` |
| Constants | UPPER_SNAKE | `RESERVED_SLUGS` |
| DB models | PascalCase singular | `OrderItem` |
| API paths | kebab-case, plural nouns | `/api/shipping-methods/:id` |
| Env vars | UPPER_SNAKE, prefixed by area | `PAYSTACK_SECRET_KEY` |
| Requirement refs in code/PRs | PRD ID | `// SHOP-4: status workflow` |

## API design

- JSON over HTTP, REST-style resources under `/api/*` (through `web`) — the API itself serves them without the `/api` prefix.
- Validate every request body, query and params with Zod (`schemas.ts` in each module).
- Status codes: `200` OK, `201` created, `204` no content, `400` validation, `401` not logged in, `403` not allowed / plan feature missing, `404` not found **or belongs to another tenant**, `409` conflict, `422` business rule, `429` rate limited.
- Lists are paginated: `?cursor=<id>&limit=20` → `{ items, nextCursor }`.
- Every route declares a Zod `schema` with `tags` (one of `API_TAGS`: `system`, `auth`, `tenants`, `staff`, `customers`, `admin`, `billing`, `site`, `media`, `content`, `webhooks`, `marketing`, `shop`, `orders`, `storefront`, `internal`), a `summary`, and a `response` entry for each status it can return, errors included (`ErrorResponse`). This drives validation, response serialization and the OpenAPI docs at `/docs`. `/internal/*` routes are hidden from the docs automatically.
- Give reusable schemas an OpenAPI name with `.meta({ id: 'PascalCaseName' })` so the spec references one component instead of inlining copies.

### Error shape (always)

```json
{
  "error": {
    "code": "VALIDATION_FAILED",
    "message": "Human-readable summary",
    "details": { "fieldErrors": { "price": ["Must be positive"] } }
  }
}
```

Error codes are listed in `packages/shared/src/errors.ts`. The dashboard switches on `code`, never on `message`.

Several codes share `403`, so clients must look at `code`: `FORBIDDEN` (role or permission), `EMAIL_NOT_VERIFIED` (verify first), `PLAN_FEATURE_UNAVAILABLE` and `PLAN_LIMIT_REACHED` (upgrade dialog; `details` carries `feature` or `limit`/`max`/`current`, plus `upgradeTo` when a public plan would allow it).

Commerce `422` codes: `OUT_OF_STOCK` (cart or checkout asked for more than the stock; `details.available` or `details.items`) and `STORE_NOT_ACCEPTING_PAYMENTS` (the tenant has no verified payout account). Other business rules use `BUSINESS_RULE`.

## Module layout (api)

```
modules/products/
├── routes.ts      HTTP only: parse, call service, shape response
├── service.ts     business logic; receives (ctx, input); uses ctx.db (tenant-scoped)
├── schemas.ts     Zod input/output schemas
└── products.test.ts
```

- Services never read `request` directly; they get a `ctx` with `{ db, tenant, user, entitlement, log }` from `serviceContext(request)` (`apps/api/src/lib/context.ts`). `ctx.db` is `forTenant(tenant.id)`.
- Protect routes with the preHandlers in `apps/api/src/plugins/guards.ts`: `requireUser`, `requireTenant`, `requireMember`, `requireOwner`, `requirePermission('site.edit')`.
- Throw `new AppError('NOT_FOUND', '…')` (`apps/api/src/lib/errors.ts`) for expected failures; the error handler maps the code to the status and error shape.
- Background work: `enqueue('email.send', payload)` (`apps/api/src/lib/queue.ts`) **after** the transaction commits; payloads are validated against `JobPayloads` in `packages/shared`.
- Every service that creates tenant-limited resources calls `assertWithinLimit`.
- Every sensitive action writes an `AuditLog` row (see list in [SECURITY.md](../architecture/SECURITY.md)).

## Money

- Always integers in minor units: `priceMinor`, `totalMinor`.
- Never use floats for money math. Format only at display time.
- Helpers in `packages/shared/src/money.ts`: `toMinor('1500.50', 'NGN')`, `formatMoney(150050, 'NGN', 'en-NG')`.

## Dates

- Store UTC (`timestamptz`). Display in the tenant's/user's time zone (default `Africa/Lagos`).
- Cron schedules are written in WAT and documented.

## Logging

- Use the request logger (`ctx.log`), not `console.log`.
- Log IDs (`tenantId`, `orderId`), not personal data.
- Levels: `error` (needs action), `warn` (unexpected but handled), `info` (important events), `debug` (local only).

## Frontend

- Server Components by default; add `"use client"` only where needed.
- Forms: React Hook Form + the **same Zod schema** the API uses.
- All user-visible strings in dashboard go through the i18n helper (even if v1 is English only) so translation is easy later.
- Accessibility: every input has a label; buttons have text or `aria-label`; test keyboard navigation.

## Comments

Explain **why**, not what. Link to the doc or requirement when a rule comes from one:
```ts
// Accept the order even when over the monthly limit — see PLANS-AND-GATING.md (ordersPerMonth)
```
