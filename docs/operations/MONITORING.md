# Monitoring & Alerts

Keep it simple at launch. Every alert should go to at least one person's phone.

## What we watch

| Signal | Tool | Alert when |
|---|---|---|
| Site up | Uptime monitor (UptimeRobot / Better Stack) checking `brandloomia.com`, `app.brandloomia.com/api/health`, one demo tenant subdomain, one demo custom domain | Down for 2 minutes |
| Nightly backup ran | Cron/heartbeat monitor | No ping by 02:00 WAT |
| Daily jobs ran | Heartbeat from `membership.expiry-sweep` | No ping in 26 h |
| Errors | Sentry (web, admin, api, worker) | New issue, or error spike |
| Disk space | Small cron script or node exporter | > 80% used |
| Memory | Same | > 90% for 10 min, or any OOM kill |
| TLS certificates | Uptime monitor's SSL check | Expires in < 14 days (Caddy should renew at ~30 days) |
| Webhook failures | Sentry + count of failed `WebhookEvent`s | Any signature failure spike, or processing errors |
| Email failures | Failed `email.send` jobs | > 5 in an hour |
| Job queue backlog | BullMQ queue size check (waiting + failed) | > 500 pending for 10 min |

## Health endpoints

| Endpoint | Checks |
|---|---|
| `GET /health` (api) | Process is up — used by Docker healthcheck |
| `GET /health/ready` (api) | Can query Postgres; Redis reachable |
| `GET /api/health` (web) | Next.js up and can reach the API |

## Logs

- All apps log JSON to stdout (pino). Docker keeps them; set log rotation in `/etc/docker/daemon.json`:
  ```json
  { "log-driver": "local", "log-opts": { "max-size": "20m", "max-file": "5" } }
  ```
- Read logs: `docker compose logs -f api --since 10m`
- Every request log has `requestId`, `tenantId` (if any), `userId` (if any), route, status, duration.
- Later: ship logs to a hosted service (Better Stack, Grafana Cloud) when grepping on the server gets painful.

## Sentry setup

- One project per app, or one project with `app` tag.
- Tag events with `tenantId` and `release` (git SHA).
- Scrub PII: enable server-side scrubbing; don't send request bodies for auth or payment routes.

## Dashboards (later)

When you need trends: node exporter + Postgres exporter → Grafana Cloud free tier. Not needed for launch.

## Who gets alerts

| Alert | Primary | Backup |
|---|---|---|
| Site down / backup missing | _name_ | _name_ |
| Errors (Sentry) | _name_ | _name_ |

Fill this in. If nobody is named, nobody responds.
