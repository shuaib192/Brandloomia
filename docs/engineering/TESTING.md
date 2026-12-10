# Testing

## What we test, in priority order

1. **Tenant isolation** — a leak is the worst possible bug.
2. **Money** — billing webhooks, checkout totals, stock, idempotency.
3. **Plan gating** — features and limits enforced server-side.
4. **Auth** — login, sessions, permissions, rate limits.
5. **Builder** — section schemas, publish, rendering in each template.
6. Everything else.

## Test types

| Type | Tool | Location | Runs |
|---|---|---|---|
| Unit | Vitest | next to code: `*.test.ts` | Every PR |
| API integration (real Postgres) | Vitest + test DB | `apps/api/src/**/*.int.test.ts` | Every PR |
| Isolation suite | Vitest | `apps/api/test/isolation/` | Every PR (**required**) |
| RLS check | `check-rls` script | `packages/db/scripts/` | Every PR (**required**) |
| End-to-end | Playwright | `apps/web/e2e/` | Every PR (smoke) and nightly (full) |
| Performance | Lighthouse CI | `.github/workflows/lighthouse.yml` | PRs touching `packages/templates` |
| Accessibility | axe via Playwright | `apps/web/e2e/a11y/` | Nightly |

## Rules

- Integration tests use a **real Postgres** (the CI service container), not mocks, so RLS is actually exercised.
- Each package's tests run against their own database, `<db>_test_<package>` (e.g. `brandloomia_test_api`), which is dropped, recreated and migrated once per `pnpm test` run (`prepareTestDatabase` in `@brandloomia/db/testing`). Files in a package run one at a time and create their own uniquely named tenants. Tests never touch the dev database. API tests use Redis DB 15, so test jobs never reach the dev worker.
- `pnpm test` therefore needs the dev services running (`pnpm services:up`); CI provides Postgres and Redis service containers.
- Tests connect as `brandloomia_app` (the restricted role), just like production.
- External services (gateways, email, storage) are replaced with fakes in `apps/api/test/fakes/`.
- A bug fix comes with a test that fails without the fix.

## Tenant isolation tests

Seed: tenants **A** and **B**, each with one of every tenant-owned model, an owner each, a customer each. Use `createTenantFixture()` from `@brandloomia/db/testing`; it creates one row per model from `TENANT_MODEL_FIXTURES`, which is typed against the generated model list. **Adding a tenant-owned model without a fixture is a type error**, so the isolation suite can't silently skip it. Fixtures run in order and receive the ids created so far, so a fixture can reference rows created by the ones above it (`need(created, 'Page')`). Database constraints Prisma can't express (CHECKs, the booking exclusion constraint) are tested in `packages/db/test/constraints.int.test.ts`.

For every tenant-owned resource route, generated from a list so new routes can't be forgotten:

```ts
describe.each(TENANT_RESOURCE_ROUTES)('%s isolation', (route) => {
  it('A cannot read B', async () => {
    const res = await asOwner(A).get(route.item(B.ids[route.model]));
    expect(res.status).toBe(404);
  });
  it('A cannot update B', async () => { /* PATCH → 404, row unchanged */ });
  it('A cannot delete B', async () => { /* DELETE → 404, row still exists */ });
  it('A list never contains B rows', async () => { /* every item.tenantId === A */ });
});
```

Plus:
- `forTenant(A)` on every model in `TENANT_MODELS` returns no B rows.
- A raw query as `brandloomia_app` with **no** `app.tenant_id` returns 0 rows on every tenant table.
- Storefront: B's product slug on A's host → 404; A's customer cookie on B's host → not logged in.

## Payment tests

- Valid webhook → order/membership updated once.
- Same webhook delivered twice → no double update.
- Tampered signature → 401, nothing changes.
- Amount/currency mismatch → not fulfilled, alert logged.
- Webhook for tenant A's order arriving on tenant B's webhook URL → rejected.
- Stock race: two checkouts for the last item → only one decrements; the other is flagged.

## E2E smoke (every PR)

1. Sign up → verify (read email from Mailpit) → onboarding → publish → visit subdomain.
2. Add product → visit shop → add to cart → checkout with fake gateway → order appears in dashboard.
3. A plan hits its product limit → upgrade prompt.

## CI order

```
install → lint → typecheck → unit → check-rls → integration + isolation → build → e2e smoke
```

A PR can't merge unless all of these pass.
