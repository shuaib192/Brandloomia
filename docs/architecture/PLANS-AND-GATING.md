# Plans & Feature Gating

Plans control **what** a tenant can use (features) and **how much** (limits). Enforcement happens **on the server**. The dashboard only hides things for a nicer experience.

---

## Plan shape

Defined as Zod schemas in `packages/shared/src/plans.ts` and stored as JSONB on `Plan`. Every key has a default (features `false`, limits `0`), so a plan missing a key gets the safe value and keys added later don't break existing plans. The block below is abridged.

```ts
export const PlanFeatures = z.object({
  ecommerce:       z.boolean(),
  blog:            z.boolean(),
  customDomain:    z.boolean(),
  removeBranding:  z.boolean(),
  staff:           z.boolean(),
  analytics:       z.boolean(),
  // later releases
  bookings:        z.boolean().default(false),
  donations:       z.boolean().default(false),
  courses:         z.boolean().default(false),
  vcards:          z.boolean().default(false),
});

export const PlanLimits = z.object({
  pages:           z.number().int().nullable(), // null = unlimited
  products:        z.number().int().nullable(),
  categories:      z.number().int().nullable(),
  subcategories:   z.number().int().nullable(),
  ordersPerMonth:  z.number().int().nullable(),
  storageMb:       z.number().int().nullable(),
  staffSeats:      z.number().int().nullable(),
  vcards:          z.number().int().nullable(),
  maxVideoMb:      z.number().int().nullable(),
});
```

Adding a feature or limit = add it to the schema with a default, add a migration/seed update for existing plans, then use it.

---

## The entitlement

For each request we compute the tenant's **entitlement** once:

```
membership = latest Membership where status in (trialing, active, past_due)
plan       = membership?.plan ?? nothing
entitlement = { planKey, planName, features, limits, status, expiresAt }
```

- Implemented in `apps/api/src/lib/entitlement.ts`; loaded in the request context whenever a tenant is resolved (`request.entitlement`, `ctx.entitlement`).
- `status` is the membership status, or `none` (no current membership, e.g. the trial ended unpaid: every feature off, every limit 0). There is **no free plan** (see Trials).
- Cached in memory per tenant for 60 seconds. Admin plan edits and assignments invalidate it at once (in that API instance); the worker's lifecycle job can't, so its transitions take effect within 60 s.
- `past_due` keeps features during a **grace period** (proposed: 3 days, `PAST_DUE_GRACE_MS` in shared), then the sweep job sets `expired`. Trials get no grace. If the sweep hasn't run yet, the entitlement already ignores a membership past these points.

## Trials

**Decided 2026-12-10:** trials, not a free plan.

- Every new business starts a trial at signup: a `trialing` membership (`source: trial`) on the plan the platform setting `billing.trialPlanKey` names, for that plan's `trialDays`. Demo: **Business, 30 days** (seed). Admins change it with `PUT /admin/trial-plan`; it must be an active plan with `trialDays` > 0, `null` turns trials off, and running trials keep their plan and end date. Code: `apps/api/src/lib/trial.ts`, called when the tenant is created. A business an admin creates (`POST /admin/tenants`) also starts on the trial, unless the admin gives a `planKey`, which replaces the trial with an `active` membership (BILL-6).
- The trial gives that paid plan's features and limits, so the owner sees what they'd buy.
- Paying for the trial plan during the trial: the paid term starts when the trial ends. Paying for another plan: the trial ends now (PAYMENTS.md#implemented-platform-billing).
- Reminders go out 7 days and 1 day before the end (`membership.reminders`). At the end, the sweep sets `expired`.
- Trial over and unpaid: entitlement `none`. The public site shows "temporarily unavailable"; the dashboard stays open so the owner can see their work and pay. Nothing is deleted, and paying brings the site back without a republish.
- One trial per business. Someone could create several businesses to get several trials; limiting that per user isn't built (see D-7).

---

## Enforcement helpers

```ts
// Route-level: module on/off
app.post('/products', { preHandler: [requireFeature('ecommerce')] }, createProduct);

// Inside create services: count limit, in the same transaction as the insert
await withTenantTransaction(ctx.tenant.id, async (tx) => {
  await assertWithinLimit(tx, ctx, 'products'); // throws 403 PLAN_LIMIT_REACHED
  return tx.product.create({ ... });
});
```

`assertWithinLimit` (`apps/api/src/lib/plan-limits.ts`) counts current usage and compares it with the limit; `null` means unlimited. To stop two parallel requests both slipping under the limit, it takes a transaction-scoped advisory lock per `(tenantId, limitKey)`, so the count and the insert must be **in one transaction**. For `storageMb`, pass the new file's size in bytes as `adding`.

### Error format

```json
{
  "error": {
    "code": "PLAN_LIMIT_REACHED",
    "message": "Your plan allows 50 products.",
    "details": { "limit": "products", "max": 50, "current": 50, "upgradeTo": "business" }
  }
}
```

Feature missing → `403` with `code: "PLAN_FEATURE_UNAVAILABLE"` and `details: { feature, upgradeTo? }`. The dashboard uses these codes to show an upgrade dialog. `upgradeTo` is the cheapest active public plan that would allow it (omitted if none).

### Where each limit is checked

| Limit | Checked on |
|---|---|
| `pages` | Create page |
| `products` | Create product, restore archived product, duplicate product. Counts `draft` and `active` products that aren't deleted. |
| `categories` / `subcategories` | Create category (by whether `parentId` is set) |
| `ordersPerMonth` | Storefront checkout (counts paid orders this calendar month). **On hitting it, still accept the order** and notify the tenant — failing a customer's checkout hurts the tenant's business. Show an upgrade warning in the dashboard. |
| `storageMb` | Upload signing (sum of `MediaAsset.bytes` + new file size). Pending uploads count (they hold their space until confirmed or cleaned up); failed and deleted ones don't. After resizing, `bytes` includes the WebP copies, so usage can end slightly above the limit — the next upload is then refused. |
| `staffSeats` | Send staff invite. Counts staff members **plus pending invitations**, so accepting an invite never needs a check. Re-inviting the same email replaces the old invite and doesn't take a second seat. |
| `customDomain` (feature) | Add domain; TLS `ask` endpoint also checks it |
| `removeBranding` (feature) | Template renders "Made with Brandloomia" unless true |

---

## Usage meters

`GET /api/usage` (any team member) returns `{ entitlement, usage: { limitKey: { current, max } } }` for the dashboard. Show a meter at 80% and a banner at 100%. `ordersPerMonth` counts paid orders since the start of the month in the tenant's timezone.

## Plan API (implemented)

| Endpoint | Notes |
|---|---|
| `GET /billing/plans` | Public. Active public plans in `sortOrder`, for the pricing page and upgrade dialog. |
| `GET /usage` | Dashboard, any member. |
| `GET /admin/plans`, `POST /admin/plans`, `PATCH /admin/plans/:planId` | ADM-2. The key can't change. Edits reach every tenant on the plan; lowering a limit never deletes anything. Audited. |
| `GET /admin/trial-plan`, `PUT /admin/trial-plan` `{ planKey \| null }` | Which plan new businesses trial (see Trials). Audited. |
| `POST /admin/tenants/:tenantId/memberships` `{ planKey, expiresAt?, note? }` | BILL-6 manual assignment (e.g. bank transfer). Cancels the current membership and starts an `active` one for one plan term unless `expiresAt` is given. Audited. |

The seed (`packages/db/prisma/seed.ts`) creates `starter`, `business` and `pro` from the D-3 draft, sets Business as the trial plan (30 days) and starts the demo tenants on it. **Prices and limits are placeholders** until D-3 is decided. Older dev databases keep their `free` row, made inactive.

---

## Downgrades and expiry

Nothing is ever deleted because of a plan change.

| Situation | Behavior |
|---|---|
| Over a numeric limit after downgrade | Existing items stay and stay visible on the site; **creating** new ones is blocked until under the limit. |
| Feature removed (e.g. `ecommerce`) | Module hidden from the public site and its dashboard area becomes read-only with an upgrade prompt. Data kept. |

**E-commerce as implemented:** catalog, shipping and payout writes need `requireFeature('ecommerce')` (plus `products.manage`; payout is owner-only); reads stay open to members so a downgraded tenant can still see its data. Order and customer handling (`/orders`, `/customers`) is **not** gated on the feature, so paid orders can still be shipped after a downgrade. The storefront (`/storefront/*` catalog, cart, checkout) answers 404 unless the tenant has an entitlement, the `ecommerce` feature and a published site. Restoring an archived product counts toward `products` again.
| `customDomain` removed | Custom domain stops being served (redirects to subdomain); `Domain` row kept so re-upgrading restores it. |
| Membership `expired` (including a trial that ended unpaid) | No plan (`none`). The public site shows a neutral "temporarily unavailable" page; the dashboard stays accessible so the owner can pay. |

---

## Lifecycle job

Implemented in `apps/worker/src/jobs/membership.ts` (prismaAdmin, every change audited as `membership.status.changed` with `actorType: system`).

`membership.expiry-sweep` (daily, 02:00 WAT):

1. `trialing` with `expiresAt < now` → `expired`. (Paying for the plan moves it to `active` through the billing webhook first; see PAYMENTS.md#implemented-platform-billing.)
2. `active` with `expiresAt < now` and no renewal → `past_due`.
3. `past_due` older than the grace period → `expired`.
4. Log every transition to `AuditLog`; invalidate entitlement caches; enqueue emails.

Emails go to the tenant's owners after each transition (not to suspended or deleted tenants), deduped by job id. Entitlement caches aren't reachable from the worker; see the 60 s note above.

`membership.reminders` (daily, 09:00 WAT): emails 7 days and 1 day before `expiresAt` for `trialing` and `active` memberships. Each run looks at a one-day window, so each reminder goes out once.
