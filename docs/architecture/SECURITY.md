# Security

The biggest risks for a multi-tenant builder, in order:

1. **One tenant seeing or changing another tenant's data.**
2. **Payment fraud** (fake "paid" orders, leaked gateway keys).
3. **Tenants attacking visitors or the platform** through content (XSS, phishing pages, malicious files).
4. **Account takeover** (weak passwords, credential stuffing, session theft).
5. **Losing data** (VPS failure, bad migration, ransomware).

---

## Controls

### Tenant isolation
- Tenant from host/session only, never from the request. → [MULTI-TENANCY.md](./MULTI-TENANCY.md)
- Tenant-scoped Prisma client + forced RLS; app DB role has no `BYPASSRLS`.
- CI fails if a tenant table lacks an RLS policy; isolation tests on every PR.
- IDs are UUIDs (not guessable), but **never rely on that** for security.

### Payments
- Verified webhooks + server-side verification only; idempotent processing. → [PAYMENTS.md](./PAYMENTS.md)
- Platform Paystack keys and admin TOTP secrets encrypted with AES-256-GCM; key in env, not in the database or repo. Tenants have no gateway secrets (ADR-0007).
- Secrets never returned to any client.

### Tenant-generated content
- No raw HTML/CSS/JS from tenants. Rich text = Tiptap JSON rendered through an allow-list.
- Links restricted to `https:`, `mailto:`, `tel:`.
- SVG uploads sanitized; other files type-checked by magic bytes.
- Analytics = **IDs only** (GA4, Pixel), not script snippets.
- Content Security Policy on tenant sites allowing only our domains + GA/Meta domains.
- Abuse handling: admin can suspend a tenant instantly (site shows neutral page). Add a "Report this site" link in the footer of sites on a trial. **Implemented:** `PUT /admin/tenants/:id/status` (`suspended`/`banned`, reason required, audited); the site 404s and the dashboard closes ([AUTH.md](./AUTH.md#admin-api-implemented)). The "Report this site" link is not built.
- Watch for phishing: flag new tenants whose name/slug contains bank or brand names (simple word list in admin). **Implemented:** `GET`/`PUT /admin/flag-words`, `flags` on each tenant and `?flagged=true` on the tenant list.

### Accounts & sessions
- Argon2id, rate limits, lockouts, hashed session tokens, host-only cookies. → [AUTH.md](./AUTH.md)
- Admins: separate app, 2FA, 12 h sessions, audit log, optional IP allowlist.

### Platform & infrastructure
- Secrets only in environment variables on the VPS (`.env` file with `chmod 600`, owned by deploy user) and in GitHub Actions secrets. **Never** commit `.env`.
- VPS: SSH key only (no passwords), no root login, UFW firewall allowing only 22/80/443, unattended security updates, fail2ban.
- Postgres is **not** exposed to the internet; only reachable on the Docker network.
- Internal API endpoints (`/internal/*`) are not routed by Caddy.
- Containers run as non-root users.
- Dependencies: Dependabot/Renovate + `pnpm audit` in CI.

### HTTP security headers
Set in Next.js and Caddy:

| Header | Value |
|---|---|
| `Strict-Transport-Security` | `max-age=31536000; includeSubDomains` |
| `X-Content-Type-Options` | `nosniff` |
| `Referrer-Policy` | `strict-origin-when-cross-origin` |
| `X-Frame-Options` | `DENY` on dashboard/admin; `SAMEORIGIN` on tenant sites |
| `Content-Security-Policy` | Per app; start in report-only mode, then enforce |
| `Permissions-Policy` | Disable camera, microphone, geolocation unless needed |

### Data protection
- Backups encrypted and stored off-server. → [BACKUPS.md](../operations/BACKUPS.md)
- PII in logs: log IDs, not emails/phones/addresses. Redact `authorization`, `cookie`, `password`, `secret`, `token` fields in pino.
- Tenant data export and deletion (PRIV-1, PRIV-2).

---

## OWASP Top 10 mapping

| Risk | Our main control |
|---|---|
| Broken access control | Tenant context + RLS + permission checks + isolation tests |
| Cryptographic failures | TLS everywhere, Argon2id, AES-GCM for secrets |
| Injection | Prisma parameterized queries; `$queryRaw` only with tagged templates (never `$queryRawUnsafe` with input) |
| Insecure design | This doc + threat review before each milestone |
| Security misconfiguration | Hardened VPS checklist, headers, no debug in prod |
| Vulnerable components | Renovate/Dependabot, `pnpm audit` |
| Auth failures | Rate limits, lockouts, 2FA for admins |
| Integrity failures | Signed webhooks, locked dependency versions, CI-built images |
| Logging failures | Audit log + Sentry + structured logs |
| SSRF | No server-side fetching of tenant-supplied URLs in v1 (domain verification uses DNS lookups only) |

---

## Pre-launch security checklist

- [ ] Isolation tests pass (app + RLS) and run in CI
- [ ] `check-rls` passes
- [ ] Gateway credentials encrypted; verified they never appear in API responses or logs
- [ ] Webhook signature verification tested with tampered payloads
- [ ] Rate limits verified on login, signup, reset, contact form, checkout
- [ ] Admin 2FA enforced
- [ ] Security headers present (check with securityheaders.com)
- [ ] VPS hardened (SSH keys only, firewall, updates)
- [ ] Postgres not reachable from the internet (port scan from outside)
- [ ] Backup restore tested
- [ ] `.env` not in git history

## Reporting a vulnerability

Publish `security@brandloomia.com` and a `/.well-known/security.txt` on the marketing site.
