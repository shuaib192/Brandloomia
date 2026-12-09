# 0006 — BullMQ on Redis for background jobs

- **Status:** Accepted
- **Date:** 2026-12-09
- **Deciders:** Brandloomia founding team

## Context
The worker runs transactional emails, membership expiry and reminders, image processing, cache revalidation, tenant hard-deletes and custom-domain rechecks (list in [TECH-STACK.md](../architecture/TECH-STACK.md#background-jobs)). Payment webhooks must respond in under 5 s, so slow work has to be queued reliably. The earlier proposal was pg-boss (jobs stored in Postgres) to avoid running Redis on day one.

## Decision
Use **BullMQ backed by Redis**. Redis runs as its own Docker Compose service with AOF persistence and `maxmemory-policy noeviction`. Cron jobs use BullMQ repeatable jobs.

## Options considered
| Option | Pros | Cons |
|---|---|---|
| **BullMQ + Redis** | Mature, fast, good retries/backoff, delayed and repeatable jobs, dashboards available; Redis also ready for rate limiting and caching when we scale out | One more service to run, monitor and secure; queue state lives outside Postgres |
| pg-boss (Postgres) | No extra service; jobs can be enqueued in the same DB transaction | Adds load to the main database; we'd likely migrate to Redis later anyway |
| Managed queue (SQS etc.) | No ops | External dependency and cost; doesn't fit the self-hosted VPS ([0003](./0003-self-hosted-vps.md)) |

## Consequences
- Enqueueing can't share a Postgres transaction. Enqueue **after** the transaction commits, and make every job **idempotent** so a retry or duplicate does no harm.
- Postgres stays the source of truth. Job payloads carry IDs only (no secrets or full personal data).
- Redis is not backed up. AOF covers restarts; anything lost can be re-derived from Postgres.
- Redis must never publish a port in production (same rule as Postgres), and `api` and `worker` wait for its healthcheck.
- Monitoring watches queue backlog and failed jobs ([MONITORING.md](../operations/MONITORING.md)). The readiness check confirms Redis is reachable.
- The `@fastify/rate-limit` Redis store becomes an easy step when we add a second app server.
