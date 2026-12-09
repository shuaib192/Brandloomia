# Architecture Overview

## System at a glance

```
                         Internet
                            │
              ┌─────────────┴─────────────┐
              │   DNS                     │
              │   brandloomia.com      → VPS
              │   *.brandloomia.com    → VPS
              │   tenant custom domains → VPS (CNAME/A)
              └─────────────┬─────────────┘
                            │ :80 / :443
┌───────────────────────────┼──────────────────────────────────────┐
│ VPS (Docker Compose)      ▼                                      │
│                    ┌─────────────┐                               │
│                    │   Caddy     │  TLS (wildcard + on-demand),  │
│                    │ reverse     │  HTTP→HTTPS, compression      │
│                    │ proxy       │                               │
│                    └──┬───────┬──┘                               │
│        Host = admin.* │       │ every other host                 │
│                       ▼       ▼                                  │
│              ┌──────────┐  ┌──────────────────────┐              │
│              │  admin   │  │        web           │              │
│              │ (Next.js)│  │      (Next.js)       │              │
│              │          │  │ marketing · dashboard│              │
│              │          │  │ · tenant sites       │              │
│              └────┬─────┘  └──────────┬───────────┘              │
│                   │  internal HTTP    │  (/api/* rewrites)       │
│                   ▼                   ▼                          │
│              ┌──────────────────────────────┐   ┌────────────┐   │
│              │            api               │   │  worker    │   │
│              │  (Node + Fastify + Prisma)   │   │ (jobs)     │   │
│              └──────────────┬───────────────┘   └─────┬──────┘   │
│                             ▼                         ▼          │
│                      ┌───────────────────────────────────┐       │
│                      │        PostgreSQL (+ RLS)         │       │
│                      │   app data · sessions             │       │
│                      └───────────────────────────────────┘       │
│                      ┌───────────────────────────────────┐       │
│                      │   Redis (BullMQ job queue)        │       │
│                      └───────────────────────────────────┘       │
└──────────────────────────────────────────────────────────────────┘
        │                   │                     │
        ▼                   ▼                     ▼
  Object storage      Email provider       Payment gateways
  (media, backups)    (transactional)      (Paystack, …) → webhooks → api
```

---

## Applications

| App | Tech | Serves | Notes |
|---|---|---|---|
| `apps/web` | Next.js (App Router) | `brandloomia.com` (marketing), `app.brandloomia.com` (tenant dashboard), `{slug}.brandloomia.com` and custom domains (tenant sites) | Routes by `Host` header. SSR/ISR for public pages. |
| `apps/admin` | Next.js | `admin.brandloomia.com` | Separate app and session so admin auth is fully isolated (AUTH-6). Can be IP-restricted in Caddy. |
| `apps/api` | Node.js + Fastify | Internal only (reached through `web`/`admin`, and `/webhooks/*` via Caddy) | All business logic and database access, including the admin panel's endpoints (`modules/admin`). |
| `apps/worker` | Node.js | — | Background jobs: emails, membership expiry, image processing, cache revalidation, cleanup. |

| Package | Purpose |
|---|---|
| `packages/db` | Prisma schema, migrations, tenant-scoped client, RLS SQL |
| `packages/shared` | Zod schemas (sections, theme, plans), shared types, constants (reserved slugs, limits keys) |
| `packages/ui` | Shared React components for dashboard and admin |
| `packages/templates` | Site templates and section renderers used by `web` |
| `packages/config` | Shared ESLint, TypeScript and Prettier config |

See [MONOREPO.md](../engineering/MONOREPO.md).

---

## Why `web` doesn't talk to the database

All reads and writes go through `apps/api`. This keeps tenant scoping, plan gating, validation and auditing in **one** place. `web` and `admin` call the API:

- **Server-side** (Server Components, Route Handlers): over the internal Docker network (`http://api:4000`), forwarding the request's resolved host and session.
- **Browser-side**: to same-origin `/api/*` on whatever host the user is on; Next.js rewrites it to the `api` container. This keeps cookies **host-only** (no cookie shared across `*.brandloomia.com`).

---

## Request flows

### 1. Visitor opens a tenant site

```
GET https://ada-bakery.brandloomia.com/about
 → Caddy (TLS) → web
 → web proxy/middleware reads Host → rewrites to /_sites/[host]/about
 → page loader calls api: GET /internal/sites/resolve?host=ada-bakery.brandloomia.com
 → api: Domain lookup → tenant → live site → page "about" → sections
 → web renders template + sections (SSR, cached with tag "tenant:<id>")
```
Cached pages are served instantly until the tenant publishes again (see [SITE-BUILDER.md](./SITE-BUILDER.md#publishing-and-caching)).

### 2. Tenant owner edits a section

```
Browser on app.brandloomia.com → PATCH /api/sections/:id
 → web rewrite → api
 → session → user → active tenant → assert role/permission
 → Zod-validate section data for its type
 → tenant-scoped Prisma (RLS) update on DRAFT
 → 200
```

### 3. Owner pays for a plan

```
Dashboard → POST /api/billing/checkout {planKey}
 → api creates pending SubscriptionInvoice, initializes gateway transaction
 → browser redirected to gateway → pays
 → gateway → POST https://api-hooks.brandloomia.com/webhooks/paystack (signed)
 → api verifies signature, dedupes event, verifies transaction with gateway
 → Membership activated/extended, invoice marked paid, job enqueued: email receipt
```
The browser "success" redirect only shows a "confirming payment…" state; it never activates anything. See [PAYMENTS.md](./PAYMENTS.md).

### 4. Customer checks out on a tenant shop

```
Browser on adabakery.com → POST /api/storefront/checkout
 → web rewrite (Host preserved) → api resolves tenant from Host
 → validate cart against live prices/stock → create Order(pending)
 → initialize payment on the platform Paystack account with the tenant's subaccount (split, ADR-0007)
 → webhook /webhooks/paystack → find order by reference → mark paid, decrement stock, email both parties
```

---

## Cross-cutting concerns

| Concern | Where it lives | Doc |
|---|---|---|
| Tenant resolution & scoping | `api` + `packages/db` | [MULTI-TENANCY.md](./MULTI-TENANCY.md) |
| Auth & sessions | `api` | [AUTH.md](./AUTH.md) |
| Plans & limits | `api` | [PLANS-AND-GATING.md](./PLANS-AND-GATING.md) |
| Validation | `packages/shared` (Zod), used by `api` and forms in `web` | [CONVENTIONS.md](../engineering/CONVENTIONS.md) |
| Background work | `worker` + BullMQ on Redis | [TECH-STACK.md](./TECH-STACK.md#background-jobs) |
| Media | `api` (signed uploads) + object storage | [MEDIA-STORAGE.md](./MEDIA-STORAGE.md) |
| Logging, errors | all apps | [MONITORING.md](../operations/MONITORING.md) |

---

## Scaling path

The single VPS is fine for launch. In order, when needed:

1. **Bigger VPS** (vertical scaling) — cheapest first step.
2. **Move Postgres to its own server** (or a managed Postgres). Apps don't change; only `DATABASE_URL`.
3. **CDN in front of media** (Cloudflare) — usually already in place with R2.
4. **Second app server** running `web` + `api` + `worker`, behind a load balancer. Works because containers are stateless (sessions live in Postgres, jobs in Redis, files in object storage).
5. **Read replica** for analytics queries.
