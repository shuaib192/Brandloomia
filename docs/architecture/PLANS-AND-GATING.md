# Plans & Feature Gating

Plans control **what** a tenant can use (features) and **how much** (limits). Enforcement happens **on the server**. The dashboard only hides things for a nicer experience.

---

## Plan shape

Defined as Zod schemas in `packages/shared/src/plans.ts` and stored as JSONB on `Plan`.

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
plan       = membership?.plan ?? FREE_FALLBACK_PLAN
entitlement = { planKey, features, limits, status, expiresAt }
```

- Cached in memory per tenant for 60 seconds; invalidated on membership change.
- `past_due` keeps features during a **grace period** (proposed: 3 days), then the sweep job sets `expired`.

---

## Enforcement helpers

```ts
// Route-level: module on/off
app.post('/products', { preHandler: [requireFeature('ecommerce')] }, createProduct);

// Inside create services: count limit
await assertWithinLimit(request, 'products'); // throws PlanLimitError
```

`assertWithinLimit` counts current usage with a tenant-scoped `count()` and compares it with the limit. To avoid two parallel requests both slipping under the limit, do the count and insert **in one transaction** with an advisory lock per `(tenantId, limitKey)`.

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

Feature missing → `403` with `code: "PLAN_FEATURE_UNAVAILABLE"`. The dashboard uses these codes to show an upgrade dialog.

### Where each limit is checked

| Limit | Checked on |
|---|---|
| `pages` | Create page |
| `products` | Create product, restore archived product, duplicate product |
| `categories` / `subcategories` | Create category (by whether `parentId` is set) |
| `ordersPerMonth` | Storefront checkout (counts paid orders this calendar month). **On hitting it, still accept the order** and notify the tenant — failing a customer's checkout hurts the tenant's business. Show an upgrade warning in the dashboard. |
| `storageMb` | Upload signing (sum of `MediaAsset.bytes` + new file size) |
| `staffSeats` | Send staff invite |
| `customDomain` (feature) | Add domain; TLS `ask` endpoint also checks it |
| `removeBranding` (feature) | Template renders "Made with Brandloomia" unless true |

---

## Usage meters

`GET /api/usage` returns `{ limitKey: { current, max } }` for the dashboard. Show a meter at 80% and a banner at 100%.

---

## Downgrades and expiry

Nothing is ever deleted because of a plan change.

| Situation | Behavior |
|---|---|
| Over a numeric limit after downgrade | Existing items stay and stay visible on the site; **creating** new ones is blocked until under the limit. |
| Feature removed (e.g. `ecommerce`) | Module hidden from the public site and its dashboard area becomes read-only with an upgrade prompt. Data kept. |
| `customDomain` removed | Custom domain stops being served (redirects to subdomain); `Domain` row kept so re-upgrading restores it. |
| Membership `expired` | Tenant falls back to the free/fallback plan rules. If there's no free plan, the public site shows a neutral "temporarily unavailable" page; the dashboard stays accessible so the owner can pay. |

---

## Lifecycle job

`membership.expiry-sweep` (daily):

1. `trialing` with `expiresAt < now` → `expired` (or `active` if a payment came in).
2. `active` with `expiresAt < now` and no renewal → `past_due`.
3. `past_due` older than the grace period → `expired`.
4. Log every transition to `AuditLog`; invalidate entitlement caches; enqueue emails.

`membership.reminders` (daily): emails 7 days and 1 day before `expiresAt`.
