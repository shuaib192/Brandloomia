# Open Decisions

Questions that block or shape work. Each has an owner, a deadline (the milestone it blocks), the options, and a recommendation. When decided, fill in **Decision** and **Date**, then move the details into the relevant doc.

| ID | Question | Blocks | Owner | Status |
|---|---|---|---|---|
| D-1 | Which payment provider is primary for platform billing? | M0 end | Both | **Decided** — Paystack |
| D-2 | Commission model for tenant sales | M3 | Product | **Decided** — split payments ([ADR-0007](../adr/0007-paystack-split-payments.md)) |
| D-3 | Plan tiers, prices and limits | M1 start | Product | **Open** |
| D-4 | Email provider | M0 | Eng | **Open** |
| D-5 | Object storage provider | M1 | Eng | **Decided** — hybrid R2/S3, R2 for the demo |
| D-6 | Video provider for courses | M4 | Eng | Deferred |
| D-7 | Multiple businesses per user in the UI | v1.1 | Product | Proposed — confirm |
| D-8 | Template strategy | M1 | Product | Proposed — confirm |
| D-9 | Tenant currency model | M2 | Product | **Open** |

---

## D-1 — Primary payment provider for platform billing

**Context:** The original PRD named Stripe as primary. As far as we know, Stripe doesn't directly onboard businesses registered in Nigeria; a Nigeria-registered company would usually use Paystack or Flutterwave. **Verify current availability before deciding.**

| Option | Pros | Cons |
|---|---|---|
| **Paystack** | Strong in Nigeria/Ghana/Kenya/SA; good subscriptions API; good docs | Less useful for customers outside Africa |
| Flutterwave | Wide African coverage; many payment methods | Historically more variable developer experience |
| Stripe | Best global API | May require a foreign entity (e.g. via Stripe Atlas) |

**Recommendation:** Paystack primary; design a gateway interface so Flutterwave/Stripe can be added later.

**Decision:** **Paystack** is the primary (and, for now, only) payment provider, for platform billing and tenant sales (ADR-0007). The gateway interface in `apps/api/src/payments/` keeps a second provider possible later. **Date:** 2026-12-10

---

## D-2 — Commission model for tenant sales

| Option | What it means | Cost to build |
|---|---|---|
| **A. Tenant-direct (no commission)** | Tenant connects their own gateway; money goes straight to them. Brandloomia earns only from subscriptions. | Low |
| B. Split payments | Customer pays via platform gateway; provider splits automatically (e.g. Paystack subaccounts). | Medium: onboarding tenants as subaccounts, refunds, reporting |
| C. Platform collects, pays out later | Platform holds funds and does payouts. | High: likely needs licensing/legal review, payout ops, disputes |

**Recommendation (original):** A for v1. Reconsider B in v1.1 if there's demand. Avoid C.

**Decision:** **B — split payments.** Brandloomia collects all tenant payments through the platform's Paystack account. Each tenant has a Paystack subaccount (their settlement bank account + our commission from `Plan.commissionBps`). Tenants never connect their own gateways and we never hold tenant funds. Customers pay by card, bank transfer or USSD; every order is matched by its own reference. Dedicated virtual accounts per tenant are deferred to v1.1. See [ADR-0007](../adr/0007-paystack-split-payments.md). **Date:** 2026-12-09

---

## D-3 — Plan tiers, prices and limits

Draft to react to (numbers are placeholders, not recommendations):

> **Decided 2026-12-10:** no free tier. New businesses get a 30-day trial of a paid plan (Business for the demo); see PLANS-AND-GATING.md#trials. Prices and limits below are still open.

| | Free / Trial | Starter | Business | Pro |
|---|---|---|---|---|
| Price (NGN/month) | 0 (14-day trial) | _?_ | _?_ | _?_ |
| Pages | 3 | 10 | 30 | Unlimited |
| Products | 5 | 50 | 500 | 5,000 |
| Storage | 100 MB | 1 GB | 5 GB | 20 GB |
| Custom domain | — | — | ✓ | ✓ |
| Remove "Made with Brandloomia" | — | — | ✓ | ✓ |
| Staff seats | 0 | 0 | 2 | 10 |

Questions: yearly discount? Lifetime plans (recommend **no** — they cap revenue and complicate limits)? Price in NGN only, or USD too?

**Decision:** _____ **Date:** _____

---

## D-4 — Email provider

Options: Resend, Postmark, Amazon SES, Brevo, Mailgun. Don't send from the VPS directly: deliverability will be poor.

**Recommendation:** a transactional provider with good deliverability and simple API; set up SPF, DKIM and DMARC on `brandloomia.com` regardless.

**Decision:** _____ **Date:** _____

---

## D-5 — Object storage provider

Options: Cloudflare R2 (no egress fees), Backblaze B2, AWS S3, DigitalOcean Spaces. Must be S3-compatible.

**Recommendation:** Cloudflare R2 for media; the same or a different bucket/provider for backups (see [BACKUPS.md](../operations/BACKUPS.md)).

**Decision:** **Hybrid, switchable.** The code talks to any S3-compatible service through one client; `STORAGE_PROVIDER=r2|s3` picks Cloudflare R2 or Amazon S3 by config alone. **Cloudflare R2 for the demo**; production may stay on R2 or switch to S3 without code changes. Tests use an in-memory fake, so there's no local storage container. Backups provider still open (BACKUPS.md). **Date:** 2026-12-10

---

## D-6 — Video provider (courses) — deferred to M4

Options: Mux, Cloudflare Stream, Bunny Stream. Don't self-host course video on the VPS.

---

## D-7 — Multiple businesses per user — Proposed

**Proposal (PRD v1.0 default):** Data model supports many tenants per user (`TenantMember`). The v1 UI lets an owner create one tenant. A tenant switcher comes in v1.1.
**Confirmed by:** _____ **Date:** _____

---

## D-8 — Template strategy — Proposed

**Proposal (PRD v1.0 default):** Fixed templates built from a shared, structured section library. Templates control layout and styling; sections hold content. No free-form layout in v1.
**Confirmed by:** _____ **Date:** _____

---

## D-9 — Tenant currency model

**Proposal:** each tenant picks **one** store currency at setup (default NGN). Changing it later is allowed only when there are no orders. Multi-currency display is v2.

**Decision:** _____ **Date:** _____
