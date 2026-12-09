# Brandloomia — Product Requirements Document (PRD)

- **Product:** Brandloomia
- **Type:** Multi-tenant, white-label SaaS website builder
- **Stack:** Next.js + Node.js + PostgreSQL (pnpm monorepo, Prisma, self-hosted VPS)
- **Status:** Draft v1.1
- **Owner:** Product
- **Last updated:** 2026-12-08

> **Changes since v1.0**
> - Added an explicit [MVP scope](./MVP-SCOPE.md); bookings, courses and donations move out of v1.
> - Fixed contradictions: tenants per user, pages vs sections, language count, template strategy.
> - Added end-customer accounts (`Customer`), staff permissions, media storage, and encryption of gateway credentials.
> - Payments: primary provider and commission model are now tracked as blocking decisions ([OPEN-DECISIONS.md](./OPEN-DECISIONS.md)).
> - Infrastructure: self-hosted VPS with Caddy on-demand TLS ([ADR-0003](../adr/0003-self-hosted-vps.md), [ADR-0005](../adr/0005-caddy-on-demand-tls.md)).

---

## 1. Overview

Brandloomia lets small and medium businesses launch and manage a complete online presence without writing code. Each business (a **tenant**) gets:

- Its own website rendered from a chosen template
- A subdomain (`{slug}.brandloomia.com`) or a custom domain
- A dashboard to manage content, products and (in later releases) bookings, courses, donations and digital vCards
- A subscription plan that gates features and usage limits

A **platform admin** manages plans, tenants, payment gateways and global settings.

This is a **ground-up rebuild**. The legacy Laravel product defines the *long-term* feature scope; v1 deliberately ships a smaller slice (see [MVP-SCOPE.md](./MVP-SCOPE.md)).

---

## 2. Goals & Non-Goals

### Goals
1. Let a non-technical business owner publish a professional website in under 15 minutes.
2. Launch with **website + online shop** in v1; add bookings, courses, donations and vCards in later releases.
3. Isolate tenant data securely (one database, row-level tenant scoping, RLS as defense-in-depth).
4. Offer a clean subscription/plan model with enforced feature and usage limits.
5. Ship a fast, SEO-friendly, mobile-first experience (Core Web Vitals green).
6. Work well for businesses in Nigeria and Africa first (local payment gateways, NGN, low-bandwidth friendly pages).

### Non-Goals (v1)
- A free-form drag-and-drop page builder with arbitrary HTML/CSS (v1 uses structured, template-driven sections).
- Native mobile apps.
- A marketplace where tenants sell to each other.
- Self-hosted / on-prem distribution to customers.
- Bookings, courses, donations, vCards (planned for v1.1+, see [ROADMAP.md](./ROADMAP.md)).

---

## 3. Personas

| Persona | Description | Primary needs |
|---|---|---|
| **Platform Admin** | Runs Brandloomia | Manage plans, tenants, billing, gateways, abuse, analytics |
| **Tenant Owner** | Business owner / site owner | Build and manage their website, sell products |
| **Tenant Staff** | Optional collaborators | Manage a subset of a tenant's content |
| **End Customer** | Visitor / buyer / (later) guest, student, donor | Browse, buy, track orders |

---

## 4. Core Concepts

- **Tenant** — a business account. Has a slug, domain(s), membership and isolated data.
- **User** — a platform login (owner, staff, admin). The data model supports a user belonging to many tenants via `TenantMember`; **the v1 UI supports one tenant per owner**.
- **Customer** — an end customer of one tenant. Separate from `User`; a person who buys from two tenants has two `Customer` records.
- **Plan** — defines price, billing term, feature flags and numeric limits.
- **Membership** — a tenant's subscription to a plan (start, expiry, status, payment method).
- **Site** — the tenant's public website. Has a template, theme and a set of **pages**.
- **Page** — one URL on the site. Contains ordered **sections**.
- **Section** — a structured content block (Hero, About, Services, Shop…). Its `data` is validated against a schema per section type.
- **Domain** — subdomain (automatic) or custom domain (verified).

See the [Glossary](../GLOSSARY.md) for full definitions.

---

## 5. Functional Requirements

Requirements are grouped by module. Each has a stable ID. The **Release** column says when it ships: `v1` (MVP), `v1.1`, `v2`.

### 5.1 Authentication & Accounts

| ID | Requirement | Release |
|---|---|---|
| AUTH-1 | Email/password signup and login for platform users. | v1 |
| AUTH-2 | Email verification. | v1 |
| AUTH-3 | Password reset via email. | v1 |
| AUTH-4 | OAuth login (Google). | v1.1 |
| AUTH-5 | Session management with secure, httpOnly, host-only cookies. | v1 |
| AUTH-6 | Admin authentication isolated from tenant auth (separate app, separate session cookie, 2FA required). | v1 |
| AUTH-7 | Roles: `platform_admin`, `tenant_owner`, `tenant_staff`. | v1 |
| AUTH-8 | End-customer signup/login per tenant (email/password), plus guest checkout. | v1 |
| AUTH-9 | Tenant staff invitations by email with a permission set (see [AUTH.md](../architecture/AUTH.md#tenant-staff-permissions)). | v1.1 |
| AUTH-10 | Rate limiting and lockout on all login and reset endpoints. | v1 |

### 5.2 Tenancy & Onboarding

| ID | Requirement | Release |
|---|---|---|
| TEN-1 | On signup, create a tenant with a unique, validated slug (lowercase, 3–40 chars, not on the reserved list). | v1 |
| TEN-2 | Guided onboarding: choose template, business name, primary color, upload logo. | v1 |
| TEN-3 | Reserve subdomain `{slug}.brandloomia.com`; allow rename with a 301 redirect from the old slug for 90 days. | v1 |
| TEN-4 | Custom domain: add, verify (DNS TXT + CNAME/A), automatic TLS. | v1.1 |
| TEN-5 | Every query on tenant data is scoped to the current tenant, enforced in the data-access layer and backed by Postgres RLS. | v1 |

### 5.3 Plans, Memberships & Billing

| ID | Requirement | Release |
|---|---|---|
| BILL-1 | Plans define: price, billing term (monthly/yearly), trial days, feature flags, and limits (pages, products, categories, subcategories, orders/month, storage, staff seats, vCards, video size). | v1 |
| BILL-2 | Checkout via the primary gateway; on verified webhook, create/extend the membership and unlock features. | v1 |
| BILL-3 | Membership lifecycle: `trialing`, `active`, `past_due`, `expired`, `cancelled`; a daily job sends reminders and downgrades expired tenants. | v1 |
| BILL-4 | Invoices (PDF) and receipts; email delivery. | v1 |
| BILL-5 | Coupons/discount codes for plan purchases. | v1.1 |
| BILL-6 | Admin can manually create/assign memberships (e.g. bank transfer customers). | v1 |
| BILL-7 | Platform commission on tenant transactions, taken through Paystack split payments at the plan's `commissionBps` and recorded per payment ([ADR-0007](../adr/0007-paystack-split-payments.md)). | v1 |
| BILL-8 | Lifetime plans. | Not planned until pricing is decided |

### 5.4 Website Builder (Template-Driven)

| ID | Requirement | Release |
|---|---|---|
| SITE-1 | Pick from a set of responsive templates (**v1: 3 templates**). | v1 |
| SITE-2 | Sections library — v1: Hero (static/slider), About, Services, Portfolio, Team, Testimonials, FAQ, Contact, CTA, Blog list, Product grid. Later: Skills, Quote, booking/course/donation sections. | v1 |
| SITE-3 | Add/remove/reorder sections on a page; toggle visibility. | v1 |
| SITE-4 | Theme controls: primary/secondary color, fonts (curated list), logo, favicon. | v1 |
| SITE-5 | Per-page SEO: title, description, OG image, canonical. | v1 |
| SITE-6 | Pages and navigation menu; static pages (About, Terms, Privacy). | v1 |
| SITE-7 | Multi-language content: default language + **one** additional language. | v1.1 |
| SITE-8 | Live preview of draft before publish. | v1 |
| SITE-9 | Publish/unpublish; draft vs live; publishing revalidates cached pages. | v1 |
| SITE-10 | Sitemap + robots.txt per tenant. | v1 |
| SITE-11 | Structured data (JSON-LD) for Organization, Product, BreadcrumbList. | v1 |

### 5.5 Ecommerce (Shop)

| ID | Requirement | Release |
|---|---|---|
| SHOP-1 | Product categories & subcategories (limit-enforced). | v1 |
| SHOP-2 | Products: images, variants, price, sale price, stock, SKU, description. | v1 |
| SHOP-3 | Cart and checkout (guest + customer account). | v1 |
| SHOP-4 | Orders and order items; status workflow `pending → paid → processing → shipped → delivered`, plus `cancelled`, `refunded`. | v1 |
| SHOP-5 | Coupons, flash sales, featured products. | v1.1 |
| SHOP-6 | Shipping methods and flat/zone-based charges. | v1 |
| SHOP-7 | Customer accounts, order history; wishlists in v1.1. | v1 |
| SHOP-8 | Product reviews. | v1.1 |
| SHOP-9 | Tenant adds a settlement bank account; we create their Paystack subaccount. Customers pay through the platform Paystack account and Paystack splits the payment ([ADR-0007](../adr/0007-paystack-split-payments.md)). | v1 |
| SHOP-10 | Order notification emails to tenant and customer. | v1 |

### 5.6 Bookings (Hotel / Rooms) — v1.1+
- **BOOK-1** Room categories, rooms, amenities.
- **BOOK-2** Availability calendar and date-range booking (no double booking; enforced with a database constraint).
- **BOOK-3** Booking records, status, customer details.
- **BOOK-4** Room coupons and reviews.

### 5.7 Courses (LMS) — v2
- **COUR-1** Course categories, courses, instructors.
- **COUR-2** Modules → lessons → lesson content (video/text/file). Video hosted on a managed video provider, not the VPS.
- **COUR-3** Quizzes and scoring.
- **COUR-4** Enrollment, progress tracking, completion.
- **COUR-5** Course coupons and reviews.
- **COUR-6** File/video size limits per plan.

### 5.8 Donations — v1.1+
- **DON-1** Donation causes/categories with goal and featured flag.
- **DON-2** Donation checkout and records.
- **DON-3** Donation settings and content.

### 5.9 Digital vCard — v1.1
- **VCARD-1** Create digital business cards with contact info and social links.
- **VCARD-2** Public vCard page + QR code + downloadable `.vcf`.
- **VCARD-3** vCard count limited per plan.

### 5.10 Blog & Content

| ID | Requirement | Release |
|---|---|---|
| BLOG-1 | Blog posts with categories, cover image, rich text. | v1 |
| BLOG-2 | Portfolio/projects with categories and images. | v1 |
| BLOG-3 | Services, testimonials, team members, FAQs. | v1 |

### 5.11 Notifications & Email

| ID | Requirement | Release |
|---|---|---|
| NOT-1 | Transactional email: welcome, verification, password reset, receipts, order confirmations, expiry reminders. | v1 |
| NOT-2 | Customer-facing emails carry the tenant's name, logo and color. | v1 |
| NOT-3 | Push/web notifications. | v2 |
| NOT-4 | Outgoing email sent through a queue with retries; failures visible in admin. | v1 |

### 5.12 Admin Panel

| ID | Requirement | Release |
|---|---|---|
| ADM-1 | Manage tenants: list/search, ban/unban, impersonate (audited, time-limited), trigger password reset. | v1 |
| ADM-2 | Manage plans and limits. | v1 |
| ADM-3 | Manage platform payment gateway keys (encrypted). | v1 |
| ADM-4 | View/approve/reject custom domains. | v1.1 |
| ADM-5 | Manage platform coupons, blog, testimonials, FAQs, partners (marketing site). | v1.1 |
| ADM-6 | Email templates and language/keyword management. | v1.1 |
| ADM-7 | Global SEO and sitemap for the marketing site. | v1 |
| ADM-8 | Platform analytics: signups, MRR, active tenants, revenue. | v1 (basic) |
| ADM-9 | Audit log for sensitive actions (impersonation, plan changes, bans, gateway edits). | v1 |

### 5.13 Analytics (Tenant)

| ID | Requirement | Release |
|---|---|---|
| ANL-1 | Basic dashboard: page views, orders, revenue (last 7/30 days). | v1 |
| ANL-2 | GA4 / Meta Pixel IDs per tenant (ID only — no arbitrary script injection). | v1 |

### 5.14 Privacy & Data

| ID | Requirement | Release |
|---|---|---|
| PRIV-1 | Tenant owner can export all tenant data (JSON/CSV zip). | v1.1 |
| PRIV-2 | Tenant deletion: soft-delete, 30-day grace, then hard delete incl. media. | v1 |
| PRIV-3 | End customers can request account deletion from the tenant. | v1.1 |
| PRIV-4 | Cookie consent banner on tenant sites when analytics IDs are set. | v1 |

---

## 6. Non-Functional Requirements

| Area | Requirement |
|---|---|
| **Performance** | LCP < 2.5s, CLS < 0.1 on mid-range Android over 4G; SSR/ISR for public sites; images served as responsive WebP/AVIF. |
| **Security** | Tenant isolation enforced server-side + RLS; OWASP Top 10; secrets never in client; gateway credentials encrypted at rest; rate limiting. See [SECURITY.md](../architecture/SECURITY.md). |
| **Availability** | 99.9% target for public sites; graceful degradation (cached pages still serve if API is down). |
| **Scalability** | Stateless web and API containers; can add a second VPS behind a load balancer; Postgres can move to its own server. |
| **SEO** | Server-rendered tenant pages, per-tenant sitemap, canonical URLs, structured data. |
| **Accessibility** | WCAG 2.1 AA for dashboard UI and default templates. |
| **Privacy** | NDPA (Nigeria) and GDPR-friendly: data export/delete, cookie consent. |
| **Observability** | Structured JSON logs, Sentry error tracking, uptime checks, basic metrics. See [MONITORING.md](../operations/MONITORING.md). |
| **Backups** | Nightly Postgres dumps + WAL archiving to off-server object storage; monthly restore drill. See [BACKUPS.md](../operations/BACKUPS.md). |
| **Internationalization** | Per-tenant currency (one currency per tenant in v1); default + one extra content language (v1.1). |

---

## 7. High-Level Data Model

Full detail: [DATA-MODEL.md](../architecture/DATA-MODEL.md).

```
User (id, email, passwordHash, role, verifiedAt)
  └─< TenantMember (userId, tenantId, role, permissions)

Tenant (id, slug, name, status, currency, logoUrl, primaryColor, ...)
  ├─ Site (id, tenantId, templateKey, theme JSONB, status, publishedAt)
  │    └─< Page (id, tenantId, siteId, slug, title, seo JSONB, order)
  │         └─< Section (id, tenantId, pageId, type, order, visible, data JSONB)
  ├─< Domain (id, tenantId, host, type[subdomain|custom], status, verifiedAt)
  ├─< Membership (id, tenantId, planId, status, startsAt, expiresAt, gateway, gatewayRef)
  ├─ TenantPayoutAccount (id, tenantId, bankCode, accountNumber, accountName, paystackSubaccountCode, status)
  ├─< Customer (id, tenantId, email, passwordHash?, name)
  ├─ Product / Category / Variant / ProductImage
  ├─ Order / OrderItem / Payment / ShippingMethod
  ├─ Post / PostCategory / Portfolio / Service / Testimonial / TeamMember / Faq
  ├─ Menu / MenuItem
  ├─ MediaAsset (id, tenantId, key, mime, bytes)
  └─ SubscriptionInvoice

Plan (id, key, name, priceMinor, currency, term, trialDays, features JSONB, limits JSONB)
AuditLog (id, actorId, tenantId?, action, target, meta JSONB, createdAt)
```

- All tenant-owned tables carry `tenantId`, indexed (usually as the first column of composite indexes).
- Postgres RLS policies on every tenant-owned table (defense-in-depth).
- `Section.data`, `Site.theme`, plan `features`/`limits` are JSONB **validated by Zod schemas** in `packages/shared`.
- Bookings, courses, donations and vCard tables are added in their milestones.

---

## 8. Multi-Tenancy & Domains

Full detail: [MULTI-TENANCY.md](../architecture/MULTI-TENANCY.md), [DOMAINS-AND-TLS.md](../architecture/DOMAINS-AND-TLS.md).

- **Routing:** resolve tenant from the `Host` header. `{slug}.brandloomia.com` → tenant; verified custom domain → tenant; `brandloomia.com` / `www` → marketing site; `app.` → tenant dashboard; `admin.` → admin panel.
- **Reserved slugs:** `www`, `app`, `admin`, `api`, `mail`, `status`, `docs`, `help`, `support`, `blog`, `cdn`, `static`, and others listed in code.
- **Isolation:** `tenantId` from resolved host or session → Prisma extension adds it to every query → RLS policy checks it again.
- **Custom domains:** TXT ownership record + CNAME/A record; TLS issued on demand by Caddy only for verified domains.
- **Caching:** per-tenant cache tags; publish triggers revalidation.

---

## 9. Plan / Feature Gating

Full detail: [PLANS-AND-GATING.md](../architecture/PLANS-AND-GATING.md).

- Feature flags per plan: `ecommerce`, `blog`, `custom_domain`, `remove_branding`, `staff`, `analytics`, later `bookings`, `courses`, `donations`, `vcards`.
- Numeric limits per plan: pages, products, categories, subcategories, orders per month, storage MB, staff seats, vCards, max video MB.
- API guards: `requireFeature('ecommerce')`, `assertWithinLimit('products')`.
- The dashboard shows usage meters and clear upgrade prompts when a limit is reached.
- On downgrade/expiry, nothing is deleted: over-limit items become read-only and modules are hidden from the public site until the tenant upgrades.

---

## 10. Payments

Full detail: [PAYMENTS.md](../architecture/PAYMENTS.md).

- **Platform billing** (tenant pays Brandloomia): primary gateway **to be confirmed** (proposal: Paystack, because Stripe may not be available to a Nigeria-registered business). Flutterwave as a second option; Stripe/PayPal for international customers if available to the company's entity.
- **Tenant commerce** (end customer pays tenant): collected through the platform Paystack account with split payments to the tenant's subaccount; commission per plan; we never hold tenant funds (D-2, [ADR-0007](../adr/0007-paystack-split-payments.md)).
- Webhooks verified by signature, processed idempotently, reconciled via provider references. Never trust client-side "success".
- All money stored as integers in minor units with a currency code.

---

## 11. Success Metrics

| Metric | Target (6 months post-launch) |
|---|---|
| Time to first published site | < 15 minutes (median) |
| Activation (signup → published) | > 40% |
| Trial → paid conversion | > 15% |
| Monthly churn | < 5% |
| p95 API latency | < 300 ms |
| Public site LCP (mobile) | < 2.5 s |
| Tenant data leakage incidents | 0 |

---

## 12. Milestones

See [ROADMAP.md](./ROADMAP.md). Summary:

1. **M0 — Foundation:** monorepo, CI, VPS, auth, tenancy, data layer with scoping + RLS, admin shell.
2. **M1 — Core Builder:** templates, pages, sections, preview, publish, subdomains, plans & billing.
3. **M2 — Commerce:** shop, cart, checkout, orders, tenant gateways, shipping. → **MVP launch**
4. **M3 — Growth:** custom domains, coupons, reviews, staff, i18n, vCards, data export.
5. **M4 — Verticals:** bookings, donations, then courses.

---

## 13. Risks

| Risk | Mitigation |
|---|---|
| Scope creep from legacy feature parity | [MVP-SCOPE.md](./MVP-SCOPE.md) is the contract; new items go to the roadmap, not v1. |
| Payment provider availability for the company's entity | Confirm in M0 ([OPEN-DECISIONS.md](./OPEN-DECISIONS.md) D-1); gateway abstraction layer. |
| Tenant data leakage | Central scoping + RLS + automated isolation tests in CI. |
| Single VPS is a single point of failure | Off-server backups, documented rebuild in [RUNBOOK.md](../operations/RUNBOOK.md), stateless containers. |
| Custom-domain TLS abuse | Caddy `ask` endpoint allows only verified domains; rate limits on domain adds. |
| Video/storage costs | Object storage for media; managed video provider for courses; plan limits. |

Open questions are tracked in [OPEN-DECISIONS.md](./OPEN-DECISIONS.md).

---

## 14. Acceptance Criteria (MVP)

See [MVP-SCOPE.md](./MVP-SCOPE.md#acceptance-criteria) for the full checklist.
