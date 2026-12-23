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

Every module in the PRD has its tables, including v1.1 and v2 modules. Tables for later releases exist so the model is settled early; the API for them ships in their milestone ([MVP-SCOPE.md](../product/MVP-SCOPE.md)).

### Platform (not tenant-scoped, no RLS)

| Model | Purpose |
|---|---|
| `User`, `UserToken`, `Session` | Platform login: owners and staff; verification/reset/impersonation tokens; sessions (hashed token) |
| `PushSubscription` | Web-push endpoints for dashboard users (NOT-3, v2) |
| `AdminUser`, `AdminSession` | Admin accounts (separate from `User`) with encrypted TOTP secret and recovery codes; 12 h sessions with a 2FA step |
| `Plan` | Plan definitions: price, term, trial, `features`, `limits`, `commissionBps` |
| `PlatformCoupon` | Discount codes for plan purchases (BILL-5, v1.1) |
| `Tenant` | The business account itself |
| `TenantMember` | Links `User` ↔ `Tenant` with a role and permissions |
| `StaffInvitation` | Pending staff invites (hashed token, 7 days); opened before the tenant is known (AUTH-9) |
| `Domain` | Hostnames → tenant (needed *before* tenant is known, so not RLS-scoped) |
| `SlugRedirect` | Old slug → tenant for 90 days after a rename (read before the tenant is known) |
| `AuditLog` | Sensitive actions by admins/owners/system (append-only) |
| `WebhookEvent` | Received Paystack events, for idempotency and debugging; `tenantId` nullable (null for platform billing) |
| `PlatformSetting` | Key/value platform settings; secrets in `valueEncrypted` |
| `EmailTemplate`, `TranslationString` | Editable platform emails and UI strings (ADM-6, v1.1) |
| `MarketingPost`, `MarketingTestimonial`, `MarketingFaq`, `MarketingPartner` | Marketing-site content (ADM-5, v1.1) |

Platform tables that carry a `tenantId` (`Domain`, `TenantMember`, `StaffInvitation`, `AuditLog`, `SlugRedirect`, `WebhookEvent`) are listed in `packages/db/src/platform-tables.ts`. Adding to that list is a security decision.

### Tenant-owned (scoped + RLS)

| Group | Models | Release |
|---|---|---|
| Billing | `Membership`, `SubscriptionInvoice` | v1 |
| Money (ADR-0007) | `TenantPayoutAccount`, `Payment`, `Refund`, `Settlement` | v1 |
| Site | `Site`, `Page`, `Section`, `Menu`, `MenuItem`, `MediaAsset`, `ContactMessage` | v1 |
| | `SiteVersion` | v1.1 |
| Content | `Post`, `PostCategory`, `PortfolioItem`, `PortfolioCategory`, `PortfolioImage`, `Service`, `Testimonial`, `TeamMember`, `Faq` | v1 |

`Post.live` / `Post.liveSlug` hold the post as last published (each post publishes on its own, SITE-BUILDER.md#draft-vs-live). They're set and cleared together (CHECK) and `liveSlug` is unique per tenant. The other collections go live inside `Site.liveSnapshot`.
| Shop | `Category`, `Product`, `ProductImage`, `Variant`, `Customer`, `CustomerSession`, `CustomerToken`, `CustomerAddress`, `Cart`, `CartItem`, `Order`, `OrderItem`, `OrderEvent`, `ShippingZone`, `ShippingMethod` | v1 |
| | `Coupon`, `CouponRedemption`, `Review`, `WishlistItem` | v1.1 |
| Analytics | `PageViewDaily` (aggregated counts per path per day) | v1 |
| vCards | `VCard` | v1.1 |
| Donations | `DonationCategory`, `DonationCause`, `Donation`, `DonationSettings` | v1.1 |
| Bookings | `RoomType`, `RoomTypeImage`, `Amenity`, `RoomTypeAmenity`, `Room`, `Booking` | v2 |
| Courses | `CourseCategory`, `Instructor`, `Course`, `CourseModule`, `Lesson`, `Quiz`, `QuizQuestion`, `CourseEnrollment`, `LessonProgress`, `QuizAttempt` | v2 |

---

## Relationship diagram

```
User ─< TenantMember >─ Tenant ─┬─ Site ─┬─< Page ─< Section
                                │        ├─< Menu ─< MenuItem
                                │        └─< SiteVersion
                                ├─< Domain, SlugRedirect
                                ├─< Membership >─ Plan ─< SubscriptionInvoice
                                ├─ TenantPayoutAccount (Paystack subaccount)
                                ├─< MediaAsset
                                ├─< Post >─ PostCategory
                                ├─< PortfolioItem ─< PortfolioImage
                                ├─< Category ─< Category (parent/child = subcategory)
                                ├─< Product ─┬─< Variant
                                │            └─< ProductImage
                                ├─< Customer ─┬─< Order ─┬─< OrderItem
                                │             │          ├─< OrderEvent
                                │             │          └─< Payment ─< Refund
                                │             ├─< Booking >─ Room >─ RoomType
                                │             ├─< Donation >─ DonationCause
                                │             └─< CourseEnrollment >─ Course ─< CourseModule ─< Lesson ─ Quiz
                                ├─< Settlement ─< Payment
                                └─< ShippingZone ─< ShippingMethod
```

Notes:
- **Subcategories** are `Category` rows with `parentId` set (one level deep in v1). The plan limits count top-level and child categories separately.
- **Draft vs live:** `Section` rows are the draft. Publishing writes `Site.liveSnapshot`, which public pages read (plus a `SiteVersion` row in v1.1). See [SITE-BUILDER.md](./SITE-BUILDER.md#draft-vs-live).
- **Order items snapshot** the product name, variant, unit price and currency at purchase time, so editing a product later doesn't change old orders. Course purchases are orders too (`OrderItem.courseId`); paying creates the `CourseEnrollment`.
- **`Order.cartId`** (nullable, `ON DELETE SET NULL`) links a storefront order to the cart it came from, so the verified payment can mark that cart `converted` (PAYMENTS.md#implemented-tenant-commerce).
- **Payments:** one `Payment` pays for at most one order, booking or donation, or for none (an unmatched transfer, ADR-0007).
- **Media references** (`coverImageId`, `photoId`, …) are plain `MediaAsset` ids without a foreign key, like the ids inside `Section.data`. Assets are soft-deleted with an undo window. Gallery join tables (`ProductImage`, `PortfolioImage`, `RoomTypeImage`) do have foreign keys.
- **Translations (SITE-7, v1.1):** content tables have a `translations` JSON column holding `{ [locale]: fields }` for the one extra language.
- **Cross-tenant references:** RLS stops reading and writing another tenant's rows. Foreign keys alone don't check that a referenced id belongs to the same tenant, so services load referenced rows through `ctx.db` first (or `connect` through it) and get a 404 for another tenant's id.

### Constraints in SQL

Prisma can't express these, so they live in migration `20261209190000_full_data_model` and are tested in `packages/db/test/constraints.int.test.ts`:

| Constraint | Why |
|---|---|
| `Booking_room_no_overlap`: exclusion on `(roomId, daterange(checkIn, checkOut, '[)'))` for `pending`/`confirmed`/`checked_in` (needs `btree_gist`) | BOOK-2: no double booking |
| `stock >= 0` on `Product` and `Variant` | Backstop for the paid-only stock decrement |
| Money columns `>= 0`; quantities `> 0`; refunds and donations `> 0` | PAYMENTS.md rule 3 |
| `Payment`: at most one of order/booking/donation | One payment, one thing paid for |
| `Review`: exactly one of product/room type/course; rating 1–5 | |
| `Plan.commissionBps` 0–10000; percentages 0–100 | |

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
  commissionBps Int   @default(0) // commission on tenant sales (ADR-0007)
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
- the plans `starter`, `business` (also the 30-day trial plan; no free plan), `pro` from the [OPEN-DECISIONS.md D-3](../product/OPEN-DECISIONS.md#d-3--plan-tiers-prices-and-limits) draft (placeholders until decided; prices and unlisted features are made up). Upserted by key without overwriting, so admin edits survive a re-seed,
- two demo tenants (`demo-shop`, `demo-agency`) with content — used by the isolation tests.

The first admin user is created with `pnpm --filter @brandloomia/api admin:create` (env vars; see LOCAL-SETUP.md), not by the seed.
