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

## 2. One-time server setup

Run as root once, then never log in as root again.

```bash
# 1. Updates and basics
apt update && apt upgrade -y
apt install -y ufw fail2ban unattended-upgrades ca-certificates curl

# 2. Deploy user with SSH key login
adduser --disabled-password deploy
usermod -aG sudo deploy
mkdir -p /home/deploy/.ssh && cp ~/.ssh/authorized_keys /home/deploy/.ssh/
chown -R deploy:deploy /home/deploy/.ssh && chmod 700 /home/deploy/.ssh

# 3. Lock down SSH (edit /etc/ssh/sshd_config):
#    PermitRootLogin no
#    PasswordAuthentication no
systemctl restart ssh

# 4. Firewall: only SSH, HTTP, HTTPS
ufw default deny incoming
ufw allow 22/tcp && ufw allow 80/tcp && ufw allow 443/tcp
ufw enable

# 5. Automatic security updates
dpkg-reconfigure -plow unattended-upgrades
```

Then install Docker Engine and the Compose plugin following Docker's official instructions for Ubuntu, and add `deploy` to the `docker` group.

> ⚠️ Docker publishes container ports by editing iptables directly, which can **bypass UFW**. Only Caddy should publish ports (80/443). Never add `ports:` to Postgres or the apps in the production Compose file.

---

## 3. Directory layout on the server

```
/srv/brandloomia/
├── docker-compose.yml     (from infra/)
├── Caddyfile              (from infra/caddy/)
├── .env                   (chmod 600, owner deploy) — production secrets
└── scripts/               backup.sh, restore.sh
```

---

## 4. Production Compose file (outline)

```yaml
# infra/docker-compose.yml
services:
  caddy:
    image: ghcr.io/<org>/brandloomia-caddy:latest   # Caddy built with the Cloudflare DNS plugin
    restart: unless-stopped
    ports: ["80:80", "443:443"]
    volumes:
      - ./Caddyfile:/etc/caddy/Caddyfile:ro
      - caddy_data:/data
      - caddy_config:/config
    env_file: .env
    depends_on: [web, admin, api]

  web:
    image: ghcr.io/<org>/brandloomia-web:${RELEASE}
    restart: unless-stopped
    env_file: .env
    depends_on: [api]

  admin:
    image: ghcr.io/<org>/brandloomia-admin:${RELEASE}
    restart: unless-stopped
    env_file: .env
    depends_on: [api]

  api:
    image: ghcr.io/<org>/brandloomia-api:${RELEASE}
    restart: unless-stopped
    env_file: .env
    depends_on:
      postgres: { condition: service_healthy }
      redis: { condition: service_healthy }
    healthcheck:
      test: ["CMD", "wget", "-qO-", "http://localhost:4000/health"]
      interval: 15s
      retries: 5

  worker:
    image: ghcr.io/<org>/brandloomia-worker:${RELEASE}
    restart: unless-stopped
    env_file: .env
    depends_on:
      postgres: { condition: service_healthy }
      redis: { condition: service_healthy }

  redis:
    image: redis:<major-version>
    restart: unless-stopped
    command: ["redis-server", "--appendonly", "yes", "--maxmemory-policy", "noeviction"]
    volumes:
      - redis_data:/data
    healthcheck:
      test: ["CMD", "redis-cli", "ping"]
      interval: 10s
      retries: 10

  postgres:
    image: postgres:<major-version>
    restart: unless-stopped
    environment:
      POSTGRES_DB: brandloomia
      POSTGRES_USER: ${POSTGRES_SUPERUSER}
      POSTGRES_PASSWORD: ${POSTGRES_SUPERUSER_PASSWORD}
    volumes:
      - pg_data:/var/lib/postgresql/data
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U ${POSTGRES_SUPERUSER}"]
      interval: 10s
      retries: 10
    shm_size: 256mb

volumes:
  caddy_data:
  caddy_config:
  pg_data:
  redis_data:
```

Notes:
- Add a `migrate` service (image `brandloomia-migrate:${RELEASE}`, built from `packages/db` with the Prisma CLI, `profiles: ["tools"]`, `DATABASE_URL=${DATABASE_MIGRATE_URL}`). The slim runtime images don't include the Prisma CLI.
- Next.js apps are built with `output: "standalone"` for small images.
- All containers run as a non-root user (set `USER` in each Dockerfile).
- The Caddyfile is in [DOMAINS-AND-TLS.md](../architecture/DOMAINS-AND-TLS.md#caddy-on-demand-tls).

---

## 5. Environment variables (production)

Kept in `/srv/brandloomia/.env` and mirrored (names only) in `.env.example`.

| Group | Variables |
|---|---|
| Database | `DATABASE_URL` (app role), `DATABASE_ADMIN_URL` (bypass role), `DATABASE_MIGRATE_URL` (owner role), `POSTGRES_SUPERUSER`, `POSTGRES_SUPERUSER_PASSWORD` |
| Queue | `REDIS_URL=redis://redis:6379` |
| App | `NODE_ENV=production`, `APP_ENV=production` (staging: `APP_ENV=staging`, which enables API docs at `/docs`) |
| Domains | `ROOT_DOMAIN=brandloomia.com`, `APP_URL`, `ADMIN_URL`, `HOOKS_URL`, `MEDIA_URL` |
| Security | `SESSION_SECRET`, `ENCRYPTION_KEY` |
| DNS/TLS | `CLOUDFLARE_API_TOKEN` (DNS edit, `brandloomia.com` zone only) |
| Storage | `STORAGE_ENDPOINT`, `STORAGE_ACCESS_KEY_ID`, `STORAGE_SECRET_ACCESS_KEY`, `STORAGE_BUCKET_MEDIA`, `STORAGE_BUCKET_PRIVATE` |
| Email | `EMAIL_PROVIDER`, `EMAIL_API_KEY`, `EMAIL_FROM` |
| Payments | `PAYSTACK_SECRET_KEY`, `PAYSTACK_PUBLIC_KEY` (live) |
| Observability | `SENTRY_DSN`, `LOG_LEVEL` |
| Release | `RELEASE` (image tag, set by deploy script) |

> **`ENCRYPTION_KEY` must never change** without a key-rotation migration, or every stored gateway credential becomes unreadable. Store a copy in the password manager.

---

## 6. CI/CD (GitHub Actions)

```
on push to main:
  1. CI (lint, typecheck, tests, check-rls, build)  — must pass
  2. Build Docker images for web, admin, api, worker (tag = git SHA), push to ghcr.io
  3. SSH to VPS as deploy (key in GitHub secrets) and run scripts/deploy.sh <sha>
```

### `deploy.sh` steps

```bash
set -euo pipefail
cd /srv/brandloomia
export RELEASE="$1"

docker compose pull web admin api worker migrate
# Run migrations with the owner role before starting new code
docker compose run --rm migrate   # one-off container: packages/db + Prisma CLI, uses DATABASE_MIGRATE_URL
docker compose up -d --remove-orphans
docker image prune -f

# Smoke check
curl -fsS https://brandloomia.com > /dev/null
curl -fsS https://app.brandloomia.com/api/health > /dev/null
echo "Deployed $RELEASE"
```

- Migrations must be **backwards compatible** with the previous release (expand → deploy → contract), because old and new containers briefly overlap and because rollback doesn't undo migrations.
- Expect a few seconds of restart per service. Zero-downtime deploys (running two copies and switching) can come later.

### Rollback

```bash
cd /srv/brandloomia
RELEASE=<previous-sha> docker compose up -d web admin api worker
```

Keep the previous SHA in the deploy log. If a migration caused the problem, see [RUNBOOK.md](./RUNBOOK.md#bad-migration).

---

## 7. First deploy checklist

- [ ] DNS records from [DOMAINS-AND-TLS.md](../architecture/DOMAINS-AND-TLS.md#dns-setup-for-the-platform) created
- [ ] Server hardened (section 2)
- [ ] `.env` filled, `chmod 600`
- [ ] Database roles created (`brandloomia_owner`, `brandloomia_app`, `brandloomia_admin`) by the first migration
- [ ] `docker compose up -d`, then seed plans and the first admin
- [ ] HTTPS works on `brandloomia.com`, `app.`, `admin.`, a test tenant subdomain
- [ ] Backups configured and one restore tested ([BACKUPS.md](./BACKUPS.md))
- [ ] Uptime monitor and Sentry alerts set up ([MONITORING.md](./MONITORING.md))
- [ ] Gateway webhook URLs set in the live gateway dashboard

## Staging (recommended before launch)

A second, smaller VPS (or the same one with a separate Compose project and `staging.brandloomia.com` domains) running test-mode keys. Deploy `main` to staging automatically and production on a Git tag.
