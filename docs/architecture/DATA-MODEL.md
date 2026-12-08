# Data Model

The schema lives in `packages/db/prisma/schema.prisma`. This page explains the **shape and rules**; the Prisma file is the source of truth for exact columns.

---

## Conventions

| Rule | Example |
|---|---|
| Primary keys are UUIDs | `id String @id @default(uuid()) @db.Uuid` |
| Model names are singular PascalCase | `Product`, `OrderItem` |
| Every tenant-owned table has `tenantId` (UUID, not null) | `tenantId String @db.Uuid` |
| `tenantId` is the **first** column of composite indexes and unique constraints | `@@unique([tenantId, slug])` |
| Timestamps on every table | `createdAt DateTime @default(now())`, `updatedAt DateTime @updatedAt` |
| Soft delete only where needed (tenants, products, orders) | `deletedAt DateTime?` |
| Money is an integer in minor units + currency code | `priceMinor Int`, `currency String @db.Char(3)` |
| JSONB fields are validated with Zod before write | `Section.data`, `Site.theme`, `Plan.limits` |
| Enums for fixed status sets | `enum OrderStatus { pending paid … }` |
| Don't store derived totals you can compute, **except** order totals (snapshot at purchase time) | `Order.totalMinor` |

---

## Entity groups

### Platform (not tenant-scoped, no RLS)

| Model | Purpose |
|---|---|
| `User` | Platform login: owners, staff, admins |
| `Session` | Login sessions (hashed token, expiry, user agent, IP) |
| `AdminUser` | Admin accounts (separate from `User`) with 2FA secret |
| `Plan` | Plan definitions: price, term, trial, `features`, `limits` |
| `Tenant` | The business account itself |
| `TenantMember` | Links `User` ↔ `Tenant` with a role and permissions |
| `Domain` | Hostnames → tenant (needed *before* tenant is known, so not RLS-scoped) |
| `AuditLog` | Sensitive actions by admins/owners |
| `WebhookEvent` | Received gateway events, for idempotency |
| `PlatformSetting` | Key/value platform settings |

### Tenant-owned (scoped + RLS)

| Group | Models |
|---|---|
| Billing | `Membership`, `SubscriptionInvoice`, `TenantGateway` |
| Site | `Site`, `Page`, `Section`, `Menu`, `MenuItem`, `MediaAsset`, `SlugRedirect` |
| Content | `Post`, `PostCategory`, `PortfolioItem`, `PortfolioCategory`, `Service`, `Testimonial`, `TeamMember`, `Faq` |
| Shop | `Category`, `Product`, `ProductImage`, `Variant`, `Customer`, `CustomerSession`, `Cart`, `CartItem`, `Order`, `OrderItem`, `Payment`, `ShippingZone`, `ShippingMethod` |
| Analytics | `PageViewDaily` (aggregated counts per page per day) |
| Later | `Coupon`, `Review`, `Wishlist`, `VCard`, `DonationCause`, `Donation`, `Room…`, `Course…` |

---

## Relationship diagram (v1)

```
User ─< TenantMember >─ Tenant ─┬─ Site ─< Page ─< Section
                                ├─< Domain
                                ├─< Membership >─ Plan
                                ├─< SubscriptionInvoice
                                ├─< TenantGateway
                                ├─< MediaAsset
                                ├─< Menu ─< MenuItem
                                ├─< Post >─ PostCategory
                                ├─< Category ─< Category (parent/child = subcategory)
                                ├─< Product ─┬─< Variant
                                │            └─< ProductImage
                                ├─< Customer ─< Order ─┬─< OrderItem
                                │                      └─< Payment
                                └─< ShippingZone ─< ShippingMethod
```

Notes:
- **Subcategories** are `Category` rows with `parentId` set (one level deep in v1). The plan limits count top-level and child categories separately.
- **Draft vs live:** `Section` rows are the draft. Publishing writes a **snapshot** (`Site.liveSnapshot JSONB` or a `SiteVersion` table) that public pages read. See [SITE-BUILDER.md](./SITE-BUILDER.md#draft-vs-live).
- **Order items snapshot** the product name, variant, unit price and currency at purchase time, so editing a product later doesn't change old orders.

---

## Example: core models (illustrative Prisma)

> Generator and datasource blocks are omitted; follow the current Prisma docs for those.

```prisma
model Tenant {
  id           String       @id @default(uuid()) @db.Uuid
  slug         String       @unique
  name         String
  status       TenantStatus @default(active)
  currency     String       @default("NGN") @db.Char(3)
  defaultLocale String      @default("en")
  createdAt    DateTime     @default(now())
  updatedAt    DateTime     @updatedAt
  deletedAt    DateTime?

  members      TenantMember[]
  domains      Domain[]
  site         Site?
  memberships  Membership[]
  products     Product[]
}

enum TenantStatus { active suspended banned deleted }

model TenantMember {
  id          String     @id @default(uuid()) @db.Uuid
  tenantId    String     @db.Uuid
  userId      String     @db.Uuid
  role        MemberRole
  permissions String[]   // used when role = staff; see AUTH.md
  createdAt   DateTime   @default(now())

  tenant Tenant @relation(fields: [tenantId], references: [id])
  user   User   @relation(fields: [userId], references: [id])

  @@unique([tenantId, userId])
}

enum MemberRole { owner staff }

model Page {
  id        String   @id @default(uuid()) @db.Uuid
  tenantId  String   @db.Uuid
  siteId    String   @db.Uuid
  slug      String   // "" for home
  title     String
  seo       Json     // { title, description, ogImageId, canonical } — Zod: PageSeo
  position  Int
  isPublished Boolean @default(true)
  sections  Section[]

  @@unique([tenantId, siteId, slug])
  @@index([tenantId, siteId, position])
}

model Section {
  id        String   @id @default(uuid()) @db.Uuid
  tenantId  String   @db.Uuid
  pageId    String   @db.Uuid
  type      String   // "hero" | "about" | ... — validated against SectionType
  position  Int
  visible   Boolean  @default(true)
  data      Json     // validated by sectionSchemas[type]
  page      Page     @relation(fields: [pageId], references: [id], onDelete: Cascade)

  @@index([tenantId, pageId, position])
}

model Product {
  id          String   @id @default(uuid()) @db.Uuid
  tenantId    String   @db.Uuid
  categoryId  String?  @db.Uuid
  slug        String
  name        String
  description Json?    // Tiptap JSON
  priceMinor  Int
  salePriceMinor Int?
  sku         String?
  stock       Int?     // null = not tracked
  status      ProductStatus @default(draft)
  createdAt   DateTime @default(now())
  updatedAt   DateTime @updatedAt
  deletedAt   DateTime?

  @@unique([tenantId, slug])
  @@index([tenantId, status])
}

enum ProductStatus { draft active archived }

model Plan {
  id         String   @id @default(uuid()) @db.Uuid
  key        String   @unique // "starter", "business"
  name       String
  priceMinor Int
  currency   String   @db.Char(3)
  term       PlanTerm
  trialDays  Int      @default(0)
  features   Json     // Zod: PlanFeatures
  limits     Json     // Zod: PlanLimits
  isPublic   Boolean  @default(true)
  isActive   Boolean  @default(true)
}

enum PlanTerm { monthly yearly }
```

---

## Migrations

- Create: `pnpm --filter @brandloomia/db prisma migrate dev --name <what_changed>`
- Every new tenant-owned table needs, **in the same migration**:
  1. a `tenantId` column + index,
  2. RLS enabled and forced,
  3. the `tenant_isolation` policy.
  
  Use the SQL template in [MULTI-TENANCY.md](./MULTI-TENANCY.md#rls-policy-template). A CI check fails if a table with a `tenantId` column has no policy.
- Never edit a migration that has run in production; add a new one.
- Destructive changes (drop/rename column) go in two releases: stop using it → deploy → drop it.

## Seed data

`packages/db/prisma/seed.ts` creates:
- the plans from [OPEN-DECISIONS.md D-3](../product/OPEN-DECISIONS.md#d-3--plan-tiers-prices-and-limits) (placeholders until decided),
- one admin user (credentials from env),
- two demo tenants (`demo-shop`, `demo-agency`) with content — used by the isolation tests.
