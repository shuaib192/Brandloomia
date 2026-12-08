# Runbook

What to do when something breaks. Stay calm, follow the steps, write down what you did.

All commands run on the VPS in `/srv/brandloomia` as the `deploy` user.

---

## Quick diagnosis

```bash
docker compose ps                         # what's running / restarting?
docker compose logs --tail 200 api        # recent errors (also: web, admin, worker, caddy, postgres)
df -h                                     # disk full?
free -m                                   # out of memory?
docker stats --no-stream                  # which container is using resources?
```

---

## Whole site is down

1. `docker compose ps` — is `caddy` running? If not: `docker compose up -d caddy` and read its logs.
2. Is the VPS reachable at all (`ssh`)? If not, check the VPS provider's console/status page; reboot from the console.
3. After reboot: `docker compose up -d` (containers have `restart: unless-stopped`, so they should come back on their own).

## One app is crash-looping

1. `docker compose logs --tail 200 <app>` — find the first error.
2. Bad deploy? Roll back: `RELEASE=<previous-sha> docker compose up -d web admin api worker`.
3. Missing env var? Fix `.env`, then `docker compose up -d <app>`.

## Database won't start / connections fail

1. `docker compose logs postgres`.
2. Disk full is the most common cause → see below.
3. "Too many connections" → check Prisma `connection_limit` in `DATABASE_URL`; restart `api` and `worker`.

## Disk full

```bash
docker system df                     # how much do images/volumes use?
docker image prune -af               # remove unused images (safe)
journalctl --vacuum-size=200M        # trim system logs
du -sh /var/lib/docker/volumes/*     # find big volumes
```
Never delete the `pg_data` or `caddy_data` volumes.

## Bad migration

1. **Stop and think before acting.** Don't drop anything.
2. If the app is broken but data is fine: roll back the app containers to the previous release (migrations should be backwards-compatible — see [DEPLOYMENT.md](./DEPLOYMENT.md)).
3. Write a **new** migration that fixes the problem; deploy it.
4. If data was lost or corrupted: restore the latest backup into a **separate** database ([BACKUPS.md](./BACKUPS.md#restore-procedure)), copy back the affected rows, or switch over during a maintenance window.

## Custom domain shows a certificate error

1. Does the tenant's DNS point at us? `dig +short <domain>` should show the VPS IP.
2. Is the domain `verified` in admin? If not, Caddy's `ask` correctly refused.
3. `docker compose logs caddy | grep <domain>` — look for ACME errors (rate limit, DNS).
4. If the tenant uses Cloudflare's proxy (orange cloud), ask them to switch to DNS-only.

## Payments: customer paid, order still "pending"

1. Admin → tenant → order → check the reference.
2. Look for the webhook: `docker compose logs api | grep <reference>`.
3. No webhook received → check the webhook URL in the tenant's (or our) gateway dashboard; the gateway usually lets you **resend** the event.
4. Webhook received but failed → see the error in Sentry; fix; resend from the gateway dashboard (processing is idempotent, so resending is safe).
5. As a last resort, an admin can run "Re-verify payment" on the order, which calls the gateway's verify API.

## Emails not arriving

1. Check failed `email.send` jobs in admin.
2. Check the email provider's dashboard for bounces/blocks.
3. Verify SPF, DKIM, DMARC records still exist for `brandloomia.com`.

## Suspected tenant data leak

1. **Treat it as critical.** Tell your partner immediately.
2. Note exactly what was seen, by whom, when.
3. If ongoing, take the affected route offline (feature flag or deploy) — availability matters less than isolation.
4. Find the cause, fix, add an isolation test that reproduces it.
5. Check logs to see what data was exposed; inform affected tenants honestly; consider NDPA/GDPR notification duties.

## Abusive or phishing tenant site

1. Admin → tenant → **Suspend** (site shows a neutral page immediately).
2. Record the reason in the audit log note.
3. If a custom domain is involved, remove it so Caddy stops serving TLS for it.

## Full server rebuild (VPS lost)

1. Provision a new VPS; follow [DEPLOYMENT.md](./DEPLOYMENT.md) sections 2–4.
2. Restore `.env` from the password manager.
3. Restore Postgres from the latest backup ([BACKUPS.md](./BACKUPS.md)).
4. Restore `caddy_data` if available (avoids re-issuing every certificate at once).
5. Update DNS A records (`brandloomia.com`, `*.brandloomia.com`, `customers.brandloomia.com`) to the new IP.
6. Tell custom-domain tenants with **A records** (apex domains) to update to the new IP. (CNAME users follow automatically — another reason to prefer CNAMEs where possible.)
7. Run the first-deploy checklist.

---

## Incident log

| Date | What happened | Impact | Fix | Follow-up |
|---|---|---|---|---|
| | | | | |
