# MVP Scope

This page is the contract for **v1 (MVP)**. If something isn't listed as **In**, it doesn't block launch.

Adding something to v1 requires both partners to agree **and** something of similar size to move out.

---

## The one-sentence MVP

> A business owner can sign up, pick a template, build pages from sections, publish to `{slug}.brandloomia.com`, pay for a plan, and sell products to customers, paid through Brandloomia's Paystack account and settled to their own bank account.

---

## Module scope

| Module | v1 (MVP) | v1.1 | v2 | Notes |
|---|---|---|---|---|
| Auth (platform users) | **In** | Google OAuth | — | Email/password, verification, reset |
| End-customer accounts | **In** | — | — | Per tenant + guest checkout |
| Tenant staff | Out | **In** | — | Owner-only in v1 |
| Tenancy & onboarding | **In** | — | — | |
| Subdomains | **In** | — | — | |
| Custom domains | Out | **In** | — | Infra prepared in M0 |
| Plans & billing | **In** | Coupons | — | One gateway at launch |
| Website builder | **In** | 2nd language | Free-form layouts | 3 templates, ~11 section types |
| Blog & content | **In** | — | — | |
| Shop | **In** | Coupons, flash sales, reviews, wishlists | — | |
| Shipping | **In** (flat + zones) | — | Carrier integrations | |
| Tenant analytics | **In** (basic) | — | Advanced | |
| Admin panel | **In** (core) | Marketing CMS, email templates | — | |
| vCards | Out | **In** | — | Small; good early win |
| Donations | Out | **In** | — | |
| Bookings | Out | Out | **In** | Large: availability, calendars |
| Courses (LMS) | Out | Out | **In** | Largest: video, quizzes, progress |
| Push notifications | Out | Out | **In** | |
| Platform commission | **In** | — | — | Paystack split payments (D-2, ADR-0007) |

---

## Templates in v1

Three templates, all built from the same section library:

1. **Classic Business** — services-led (consultants, agencies, clinics)
2. **Storefront** — shop-led (fashion, food, retail)
3. **Creative** — portfolio-led (photographers, designers, creators)

## Section types in v1

`hero`, `about`, `services`, `portfolio`, `team`, `testimonials`, `faq`, `contact`, `cta`, `blog-list`, `product-grid`

---

## Acceptance criteria

The MVP is done when **every box is checked on staging and production**:

### Onboarding & builder
- [ ] A new user can sign up, verify email, create a tenant and publish a site in under 15 minutes (tested with 3 people who have never seen the product).
- [ ] The user can add, remove, reorder and hide sections; edit theme colors, fonts, logo and favicon.
- [ ] Draft changes are not visible publicly until **Publish**; preview shows the draft.
- [ ] Published tenant site renders server-side with correct `<title>`, meta description, OG tags, canonical URL and JSON-LD.
- [ ] Public site scores LCP < 2.5 s and CLS < 0.1 on a mid-range Android profile (Lighthouse mobile).
- [ ] Sitemap and robots.txt are served per tenant.

### Billing & gating
- [ ] Plans gate features and limits **on the server** (verified by API tests that bypass the UI).
- [ ] Subscription checkout completes end-to-end with the primary gateway in test mode, driven by verified webhooks.
- [ ] Expired memberships are downgraded by the daily job; reminders are emailed 7 days and 1 day before expiry.
- [ ] Admin can create a tenant and manually assign a plan.

### Shop
- [ ] Product → cart → checkout → paid order works through a tenant's Paystack subaccount (split payment) in test mode, as guest and as a logged-in customer.
- [ ] Stock decrements on payment, not on cart add; overselling is prevented.
- [ ] Tenant and customer receive order emails branded with the tenant's logo and color.

### Security & operations
- [ ] Tenant isolation is covered by automated tests (app layer **and** RLS) that run in CI.
- [ ] Gateway credentials are encrypted at rest and never returned to the browser.
- [ ] Nightly backups run and a restore has been tested at least once.
- [ ] Sentry and uptime monitoring are live and alert at least one person.
- [ ] Admin impersonation is logged in the audit log.
