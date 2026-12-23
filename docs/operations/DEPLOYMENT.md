# Deployment (VPS)

Background: [ADR-0003](../adr/0003-self-hosted-vps.md). Everything runs on one VPS with Docker Compose.

---

## 1. Server requirements

| | Minimum for launch | Comfortable |
|---|---|---|
| CPU | 2 vCPU | 4 vCPU |
| RAM | 4 GB | 8 GB |
| Disk | 60 GB SSD | 100+ GB NVMe |
| OS | Ubuntu Server LTS | — |

Postgres, two Next.js apps, the API and the worker share this box. Watch memory (see [MONITORING.md](./MONITORING.md)); Postgres is the first thing to move out when it gets tight.

---

## 2. Go live, step by step

You need: an Ubuntu LTS server you can reach with an SSH key, a domain whose DNS is on Cloudflare, an R2 bucket, an SMTP email account and a Groq key.

1. **DNS.** Add `A` records for `@` and `*`, both pointing at the server, "DNS only" (grey cloud). See [DOMAINS-AND-TLS.md](../architecture/DOMAINS-AND-TLS.md#dns-setup-for-the-platform).
2. **Server.** Copy the files over and set it up. The script stops if another website already uses port 80 or 443, or if no SSH key is installed:
   ```bash
   scp -r infra root@<server>:/root/infra
   ssh root@<server> /root/infra/scripts/setup-server.sh
   ```
3. **Settings.** As `deploy`, write `.env` with random passwords, then fill in its last part:
   ```bash
   scp -r infra/. deploy@<server>:/srv/brandloomia/
   ssh deploy@<server>
   /srv/brandloomia/scripts/init-env.sh <domain> <your email>
   nano /srv/brandloomia/.env
   ```
   Save a copy of `.env` in a password manager.
4. **GitHub.** In the repository's Settings → Secrets and variables → Actions:

   | Kind | Name | Value |
   |---|---|---|
   | Variable | `ROOT_DOMAIN` | the domain, e.g. `brandloomia.com` |
   | Variable | `VPS_HOST` | the server's address |
   | Secret | `VPS_SSH_KEY` | a private key made only for deploys; its public half goes in `/home/deploy/.ssh/authorized_keys` |
   | Secret | `VPS_KNOWN_HOSTS` | output of `ssh-keyscan <server>`, checked against the server's own fingerprint |

5. **Deploy.** Push to `main`, or run the Release workflow by hand.
6. **First admin:** `docker compose run --rm -e ADMIN_EMAIL=… -e ADMIN_NAME=… -e ADMIN_PASSWORD=… tools pnpm --filter @brandloomia/api admin:create`
7. **Backups.** Fill in the `BACKUP_*` settings, run `scripts/backup.sh` once, restore it once, then add the cron job ([BACKUPS.md](./BACKUPS.md)).

Then sign up as a real customer: get the email, upload a picture, use the AI builder and publish.

> The `deploy` user is in the `docker` group, which is as powerful as root. Guard its key.

### Shared server

When nginx already serves other websites on the machine, don't run `setup-server.sh`. nginx stays in front and Caddy stays off. Instead of steps 2 and 3:

1. As root: `usermod -aG docker deploy` and `install -d -o deploy -g deploy /srv/brandloomia`.
2. Copy `infra/` over, run `init-env.sh`, and in `.env` switch on `COMPOSE_FILE=docker-compose.yml:docker-compose.nginx.yml`.
3. As root: `scripts/wildcard-cert.sh <domain> <email>` (shows two TXT records to add; lasts 90 days and is renewed by hand), then `scripts/setup-nginx.sh <domain>`. If nginx refuses the settings they are taken out again.

If Let's Encrypt says "No TXT record found" although the records exist, the DNS host's servers don't agree yet; wait before trying again (5 failures an hour are allowed). Approved names stay approved for 30 days. Once the wildcard is, the bare domain can be proved over HTTP instead: `certbot certonly --webroot -w /var/www/html --cert-name <domain> -d <domain> -d '*.<domain>'`.

The Compose project is called `brandloomia-app` so it never mixes with an older `brandloomia` one.

---

## 3. What is where

| File | Purpose |
|---|---|
| `infra/docker/Dockerfile` | All app images: `api`, `worker`, `web`, `tools` (migrations, seed, first admin) |
| `infra/docker-compose.yml` | The whole server. Each service gets only the settings it needs |
| `infra/caddy/` | HTTPS and routing, with the Cloudflare DNS plugin |
| `infra/nginx/`, `infra/docker-compose.nginx.yml` | The same behind an nginx shared with other websites |
| `infra/docker/postgres-init-prod/` | Database roles, created on first start |
| `infra/scripts/` | `setup-server`, `init-env`, `deploy`, `backup`, `restore`, `smoke-test` (CI) |

Only Caddy publishes ports; on a shared server, web and the API listen on 127.0.0.1 only. The web image has the domain and API address built in, so it belongs to one domain. The admin app is not deployed yet (placeholder only) and custom domains (TEN-4) are not served.

---

## 4. Settings

`scripts/init-env.sh` writes every setting with a comment. Leave unused ones commented out rather than empty.

> **`ENCRYPTION_KEY` must never change** without a key-rotation migration, or every stored gateway credential becomes unreadable.

---

## 5. Releases (GitHub Actions)

`release.yml`, on every pull request: build the images, start the whole server, use it like a customer (sign up, publish, visit, back up, restore).

On `main`: the same, plus CI, then push the images to ghcr.io (needs `ROOT_DOMAIN`) and deploy over SSH (needs `VPS_HOST`).

`deploy.sh <release>` pulls the images, runs migrations with the owner role, checks RLS, adds missing plans and restarts the services. Migrations must be **backwards compatible** with the previous release (expand → deploy → contract). Expect a few seconds of restart.

### Rollback

Open the last good run of the Release workflow and choose "Re-run all jobs". Or, while the old images are still on the server (one week): `SKIP_PULL=1 scripts/deploy.sh <previous release>`. Neither undoes a migration; see [RUNBOOK.md](./RUNBOOK.md#bad-migration).

---

## Staging (recommended before launch)

A second, smaller VPS (or the same one with a separate Compose project and `staging.brandloomia.com` domains) running test-mode keys. Deploy `main` to staging automatically and production on a Git tag.
