# 0003 — Host on our own VPS with Docker Compose

- **Status:** Accepted
- **Date:** 2026-12-08
- **Deciders:** Brandloomia founding team

## Context
We already have our own VPS. Managed platforms (Vercel, Render, managed Postgres) are convenient but cost more as traffic and tenants grow, and wildcard/custom domains for thousands of tenants can become expensive or limited there.

## Decision
Run everything on our VPS with **Docker Compose**: Caddy, web, admin, api, worker and Postgres. Images are built in GitHub Actions, pushed to GitHub Container Registry, and deployed over SSH. Media and backups live in external object storage.

## Options considered
| Option | Pros | Cons |
|---|---|---|
| **Own VPS + Docker Compose** | Low, predictable cost; full control over domains/TLS; already available | We own uptime, backups, security patching, scaling |
| Vercel + managed DB | Zero server ops, great Next.js support | Cost at scale; custom-domain limits/pricing per plan; less control |
| Kubernetes | Scales well | Far too much complexity for a two-person team |

## Consequences
- We must run backups, monitoring and OS updates ourselves (see `docs/operations/`).
- The VPS is a single point of failure at launch; mitigated by off-server backups and a documented rebuild procedure in [RUNBOOK.md](../operations/RUNBOOK.md).
- Containers must stay **stateless** (sessions/jobs in Postgres, files in object storage) so we can add servers later.
- Postgres shares the box initially; move it to its own server when RAM or I/O becomes tight.
