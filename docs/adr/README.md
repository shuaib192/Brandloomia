# Architecture Decision Records (ADRs)

An ADR is a short document that records **one** important technical decision: the context, what we chose, and what it costs us. It explains *why* the code is the way it is to the next person (including future you).

## When to write one

Write an ADR when a decision is **hard or expensive to reverse**, for example:
- choosing a framework, database, ORM, queue or hosting setup;
- changing how tenant isolation, auth or payments work;
- adding a new external service the platform depends on.

Don't write one for small, easy-to-change choices (a lint rule, a UI library for one screen).

## Rules

- Number sequentially: `0006-short-title.md`.
- Never edit an accepted ADR's decision. To change it, write a new ADR that **supersedes** it and update the old one's status line.
- Keep it to one page.

## Index

| # | Title | Status |
|---|---|---|
| [0001](./0001-pnpm-monorepo.md) | pnpm workspaces monorepo | Accepted |
| [0002](./0002-prisma-orm.md) | Prisma as the ORM | Accepted |
| [0003](./0003-self-hosted-vps.md) | Host on our own VPS with Docker Compose | Accepted |
| [0004](./0004-shared-db-tenant-scoping.md) | Shared database with tenantId scoping + RLS | Accepted |
| [0005](./0005-caddy-on-demand-tls.md) | Caddy with on-demand TLS for custom domains | Accepted |
| [0006](./0006-bullmq-redis-jobs.md) | BullMQ on Redis for background jobs | Accepted |
| [0007](./0007-paystack-split-payments.md) | Tenant sales via Paystack split payments | Accepted |

## Template

```markdown
# NNNN — Title

- **Status:** Proposed | Accepted | Superseded by NNNN
- **Date:** YYYY-MM-DD
- **Deciders:** names

## Context
What problem are we solving? What constraints matter?

## Decision
What we chose, in one or two sentences.

## Options considered
| Option | Pros | Cons |
|---|---|---|

## Consequences
What gets easier, what gets harder, what we must now do.
```
