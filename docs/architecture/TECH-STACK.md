# Tech Stack

Every tool we use, what it's for and why. Items marked **Proposed** are recommendations not yet confirmed by the team. Big decisions have an [ADR](../adr/README.md).

> Pin exact versions in `package.json` and the Dockerfiles, not here. This page records **choices**, not version numbers.

## Core

| Layer | Choice | Status | Why | ADR |
|---|---|---|---|---|
| Language | TypeScript (strict) | Decided | One language front to back; shared types | — |
| Runtime | Node.js (current LTS) | Decided | Stack requirement | — |
| Package manager | pnpm (workspaces) | Decided | Fast, strict, great monorepo support | [0001](../adr/0001-pnpm-monorepo.md) |
| Monorepo tasks | Turborepo | Decided | Cached builds/tests across packages | [0001](../adr/0001-pnpm-monorepo.md) |
| Web framework | Next.js (App Router) | Decided | SSR/ISR for SEO; React for the dashboard | — |
| API framework | Fastify | Decided | Fast, mature, good TypeScript and schema support | — |
| Database | PostgreSQL | Decided | Relational, JSONB, RLS | [0004](../adr/0004-shared-db-tenant-scoping.md) |
| ORM | Prisma (+ `@prisma/adapter-pg` driver adapter, required by Prisma 7) | Decided | Type safety, reliable migrations | [0002](../adr/0002-prisma-orm.md) |
| Validation | Zod | Decided | Shared schemas for API input, forms and JSONB fields | — |
| Hosting | Own VPS + Docker Compose | Decided | Cost and control | [0003](../adr/0003-self-hosted-vps.md) |
| Reverse proxy / TLS | Caddy | Decided | Automatic HTTPS, on-demand TLS for custom domains | [0005](../adr/0005-caddy-on-demand-tls.md) |

## Frontend

| Need | Choice | Status |
|---|---|---|
| Styling | Tailwind CSS | Proposed |
| UI components (dashboard/admin) | shadcn/ui (Radix-based, accessible) | Proposed |
| Forms | React Hook Form + Zod resolver | Proposed |
| Data fetching (client) | TanStack Query | Proposed |
| Rich text (blog, descriptions) | Tiptap (store as JSON, render server-side) | Proposed |
| Drag-and-drop reorder | dnd-kit | Proposed |
| Icons | Lucide | Proposed |
| Images | `next/image` with a custom loader for object storage | Proposed |

## Backend

| Need | Choice | Status |
|---|---|---|
| Password hashing | Argon2id via `@node-rs/argon2` (prebuilt, no install scripts; m=19 MiB, t=2, p=1) | Decided |
| Sessions | Database-backed sessions, opaque token in httpOnly cookie (`@fastify/cookie`) | Decided |
| Background jobs | BullMQ on Redis ([ADR-0006](../adr/0006-bullmq-redis-jobs.md)) | Decided |
| Redis client | ioredis (required by BullMQ 6; one client per worker with `maxRetriesPerRequest: null`) | Decided |
| Rate limiting | `@fastify/rate-limit` (in-memory while single server; Redis store when scaling out) | Proposed |
| Email sending | `nodemailer` over SMTP from the worker (Mailpit locally; production provider per D-4) + React Email for templates | Decided (transport); provider Open |
| PDF invoices | `@react-pdf/renderer` or Playwright HTML→PDF in worker | Proposed |
| Image processing | sharp (in worker) | Decided |
| Encryption of secrets | AES-256-GCM via Node `crypto`, key from env | Proposed |
| Logging | pino (JSON logs) | Decided |
| Route schemas | `fastify-type-provider-zod` — Zod schemas validate requests, serialize responses and feed OpenAPI | Decided |
| API docs | `@fastify/swagger` (OpenAPI 3.1) + `@fastify/swagger-ui` at `/docs`; dev and staging only | Decided |
| Error tracking | Sentry | Decided (PRD) |

### Background jobs

Jobs run on **BullMQ backed by Redis** (decided 2026-12-09, replacing the earlier pg-boss proposal). Redis runs as its own Compose service with AOF persistence and `maxmemory-policy noeviction` (BullMQ requires it). Repeatable jobs handle the crons. Jobs:

| Job | Trigger |
|---|---|
| `email.send` | Any transactional email |
| `membership.expiry-sweep` | Daily cron 02:00 WAT |
| `membership.reminders` | Daily cron 09:00 WAT |
| `media.process-image` | After upload confirmed |
| `site.revalidate` | After a site publish/unpublish, or a post publish/unpublish/archive/delete. Never after a plain edit |
| `tenant.hard-delete` | 30 days after soft delete |
| `domain.recheck` | Hourly for pending custom domains |

Rules:

- Enqueue through a small job interface in `packages/shared` (job names + Zod payload schemas) so `api` and `worker` agree on payloads.
- Payloads carry IDs (`tenantId`, `orderId`), never secrets or full personal data.
- Jobs must be idempotent (they can run more than once). Postgres stays the source of truth; Redis only holds queue state.
- When enqueueing after a DB write, enqueue **after** the transaction commits.

## Infrastructure & services

| Need | Choice | Status | Decision ref |
|---|---|---|---|
| DNS | Cloudflare (needed for wildcard TLS via DNS challenge) | Proposed | [DOMAINS-AND-TLS.md](./DOMAINS-AND-TLS.md) |
| Object storage | Cloudflare R2 for the demo, switchable to Amazon S3 (`@aws-sdk/client-s3`, one S3-API client) | Decided | D-5 |
| Email | Transactional provider | Open | D-4 |
| Payments | Paystack primary | Decided | D-1 |
| AI builder | Groq (OpenAI-compatible API); free tier for testing, paid plan before real customers | Proposed | [AI-BUILDER.md](./AI-BUILDER.md) |
| Uptime | UptimeRobot / Better Stack (free tier) | Proposed | — |
| CI/CD | GitHub Actions → build images → deploy over SSH | Proposed | [DEPLOYMENT.md](../operations/DEPLOYMENT.md) |
| Container registry | GitHub Container Registry (ghcr.io) | Proposed | — |

## Testing

| Kind | Tool |
|---|---|
| Unit / integration | Vitest |
| API tests against real Postgres | Vitest + Testcontainers (or the Compose `postgres` service in CI) |
| End-to-end | Playwright |
| Performance | Lighthouse CI on the three templates |

See [TESTING.md](../engineering/TESTING.md).

## Tooling

| Need | Choice | Status |
|---|---|---|
| Type checking | TypeScript, pinned to 6.0.x until typescript-eslint supports 7 | Decided |
| Run TypeScript directly (dev servers, seed, scripts) | tsx | Decided |
| Linting | ESLint (flat config) + `@eslint/js` recommended + typescript-eslint, shared from `packages/config` | Decided |
| Formatting | Prettier, shared from `packages/config` | Decided |
