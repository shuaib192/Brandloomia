# 0005 — Caddy with on-demand TLS for custom domains

- **Status:** Accepted (2026-12-09)
- **Date:** 2026-12-08
- **Deciders:** Brandloomia founding team

## Context
Every tenant subdomain and every verified custom domain needs HTTPS. Custom domains are added by tenants at any time, so certificates must be issued automatically without a deploy or manual step.

## Decision
Use **Caddy** as the reverse proxy:
- a wildcard certificate for `*.brandloomia.com` via the DNS-01 challenge (Cloudflare DNS plugin);
- **on-demand TLS** for all other hostnames, gated by an internal `ask` endpoint that only approves verified, active custom domains.

## Options considered
| Option | Pros | Cons |
|---|---|---|
| **Caddy on-demand TLS** | Automatic certs on first request, very little code, built-in renewals | Needs a custom Caddy build for DNS plugin; must protect `ask` endpoint |
| Nginx + Certbot | Familiar | Scripting cert issuance per domain, reloads, renewals ourselves |
| Traefik | Automatic certs, Docker-aware | On-demand issuance for arbitrary domains is less straightforward |
| Cloudflare for SaaS | Offloads TLS and adds CDN/DDoS protection | Extra cost per hostname beyond a free allowance; more vendor lock-in |

## Consequences
- The `ask` endpoint is security-critical (prevents certificate abuse and rate-limit exhaustion).
- Caddy's data volume holds all certificates and must be persistent and backed up.
- If we later need DDoS protection/CDN for tenant sites, revisit Cloudflare for SaaS with a new ADR.
