# Roadmap

Milestones are **scope-based, not date-based** until the team agrees on capacity. Each milestone has exit criteria; don't start the next milestone's features until the current one exits (bug fixes excepted).

Fill in target dates once you know how many hours per week each person has:

| Milestone | Target date | Status |
|---|---|---|
| M0 — Foundation | _TBD_ | Not started |
| M1 — Core Builder | _TBD_ | Not started |
| M2 — Commerce → **MVP launch** | _TBD_ | Not started |
| M3 — Growth (v1.1) | _TBD_ | Not started |
| M4 — Verticals (v2) | _TBD_ | Not started |

---

## M0 — Foundation

**Goal:** a deployable skeleton where a user can sign up and land in an empty dashboard for their own tenant, on the real VPS.

- Monorepo (`pnpm` workspaces, Turborepo), TypeScript, ESLint, Prettier
- `apps/web` (Next.js), `apps/api` (Node), `packages/db` (Prisma), `packages/shared` (Zod, types)
- Docker Compose for local dev and production
- VPS provisioned; Caddy with wildcard subdomain TLS; CI/CD deploy on push to `main`
- Auth: signup, login, verify email, reset password, sessions (AUTH-1,2,3,5,7,10)
- Admin app shell with separate auth + 2FA (AUTH-6)
- Tenant creation with slug validation (TEN-1)
- Tenant-scoping Prisma extension + RLS policies + isolation tests (TEN-5)
- Email sending via queue (NOT-1 for auth emails)
- Sentry, structured logging, uptime check, nightly backups
- **Resolve decisions D-1 (payment provider) and D-3 (pricing draft)**

**Exit criteria:** sign up on production → tenant created → dashboard loads; isolation tests pass in CI; a backup has been restored once.

---

## M1 — Core Builder

**Goal:** a tenant can build and publish a real website and pay for a plan.

- Onboarding wizard (TEN-2)
- 3 templates, 11 section types with Zod schemas (SITE-1, SITE-2)
- Pages, navigation menus, section editor, reorder/hide (SITE-3, SITE-6)
- Theme controls (SITE-4), per-page SEO (SITE-5), JSON-LD (SITE-11)
- Draft/live, preview, publish with ISR revalidation (SITE-8, SITE-9)
- Sitemap/robots (SITE-10)
- Subdomain routing + rename redirects (TEN-3)
- Media uploads to object storage with image resizing
- Blog, portfolio, services, team, testimonials, FAQ (BLOG-1..3)
- Plans, feature flags, limits, usage meters (BILL-1, §9)
- Subscription checkout + webhooks + lifecycle job + invoices (BILL-2,3,4,6)
- Admin: tenants, plans, gateway keys, audit log, basic metrics (ADM-1,2,3,7,8,9)
- Tenant analytics basics + GA4/Pixel IDs (ANL-1, ANL-2)

**Exit criteria:** 3 test users publish a site in < 15 min; plan purchase works end-to-end in test mode; Lighthouse mobile targets met on all 3 templates.

---

## M2 — Commerce → MVP launch

**Goal:** tenants can sell.

- Categories, subcategories, products, variants, images, stock (SHOP-1, SHOP-2)
- Cart, checkout (guest + customer), customer accounts & order history (SHOP-3, SHOP-7, AUTH-8)
- Orders + status workflow + emails (SHOP-4, SHOP-10)
- Shipping methods: flat and zones (SHOP-6)
- Tenant gateway connection, encrypted credentials, per-tenant webhooks (SHOP-9)
- Cookie consent (PRIV-4), tenant deletion (PRIV-2)
- Security review against [SECURITY.md](../architecture/SECURITY.md) checklist
- Full [MVP acceptance checklist](./MVP-SCOPE.md#acceptance-criteria)

**Exit criteria:** every acceptance box checked → **public launch**.

---

## M3 — Growth (v1.1)

Prioritize based on what early customers ask for. Candidate list:

- Custom domains + admin approval (TEN-4, ADM-4)
- Staff invitations & permissions (AUTH-9)
- Coupons for plans and shop, flash sales, featured products (BILL-5, SHOP-5)
- Reviews, wishlists (SHOP-7, SHOP-8)
- Second content language (SITE-7)
- vCards (VCARD-1..3)
- Donations (DON-1..3)
- Google OAuth (AUTH-4)
- Data export, customer deletion (PRIV-1, PRIV-3)
- Marketing-site CMS, email template editor (ADM-5, ADM-6)
- Platform commission (BILL-7) — only if D-2 says yes

---

## M4 — Verticals (v2)

- Bookings: rooms, availability calendar, no-double-booking constraint (BOOK-1..4)
- Courses: modules/lessons, managed video hosting, quizzes, progress (COUR-1..6)
- Push notifications (NOT-3)
- Scale work: Postgres on its own server, second app server, CDN in front of media
