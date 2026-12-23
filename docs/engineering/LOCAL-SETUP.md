# Local Setup

Goal: from a fresh clone to a running dashboard and tenant site in about 15 minutes.

## 1. Install prerequisites

| Tool | Notes |
|---|---|
| **Node.js** (current LTS) | Use the version in `.nvmrc`. With nvm: `nvm install && nvm use` |
| **Corepack** | Ships with Node. Run `corepack enable` once — this gives you the pinned pnpm version |
| **Docker Desktop** (or Docker Engine + Compose) | Runs Postgres locally |
| **Git** | — |
| Editor | VS Code recommended; install the ESLint, Prettier, Prisma and Tailwind CSS extensions |

Check:
```bash
node -v
pnpm -v      # should match "packageManager" in package.json
docker compose version
```

## 2. Clone and install

```bash
git clone <repo-url> brandloomia
cd brandloomia
pnpm install
```

## 3. Environment variables

```bash
cp .env.example .env
```

Fill in at least:

| Variable | Local value |
|---|---|
| `DATABASE_URL` | `postgresql://brandloomia_app:app@localhost:5432/brandloomia` |
| `DATABASE_ADMIN_URL` | `postgresql://brandloomia_admin:admin@localhost:5432/brandloomia` |
| `DATABASE_MIGRATE_URL` | `postgresql://brandloomia_owner:owner@localhost:5432/brandloomia` |
| `REDIS_URL` | `redis://localhost:6379` |
| `ROOT_DOMAIN` | `localhost:3000` |
| `SESSION_SECRET` | any long random string (`openssl rand -hex 32`) |
| `ENCRYPTION_KEY` | 32 random bytes, base64 (`openssl rand -base64 32`). Encrypts the Paystack key admins save (ADM-3). Optional locally (without it the admin console can't save the key); required in staging/production. |
| `EMAIL_PROVIDER` | `console` (logs that an email was sent), or `smtp` to deliver to Mailpit and read it at http://localhost:8025 |
| `STORAGE_*` | not needed yet (see note below) |
| `PAYSTACK_SECRET_KEY` | your **test** key (optional until you work on billing) |

> Never commit `.env`. Only `.env.example` (with fake values) is committed.

> **Object storage (uploads):** there's no local storage container. Tests use an in-memory fake. To try uploads in the app, point `.env` at a real bucket: Cloudflare R2 for the demo (D-5), or Amazon S3. With `STORAGE_PROVIDER=none` (the default) everything else works and upload endpoints answer `503`.
>
> **Setting up Cloudflare R2 (one time, free tier is enough for a demo):**
> 1. Create a Cloudflare account, open **R2 Object Storage** and create a bucket named `brandloomia-media`. Copy your **Account ID** from the R2 overview page.
> 2. In the bucket's **Settings**, turn on the **Public Development URL** (`https://pub-….r2.dev`). That is `STORAGE_PUBLIC_URL`. (Later, a custom domain like `media.brandloomia.com` replaces it.)
> 3. In the bucket's **Settings → CORS policy**, allow uploads from the dashboard:
>    ```json
>    [{ "AllowedOrigins": ["http://app.localhost:3000"], "AllowedMethods": ["PUT"], "AllowedHeaders": ["Content-Type", "Cache-Control"], "MaxAgeSeconds": 3600 }]
>    ```
> 4. **R2 → Manage API tokens → Create API token**, permission **Object Read & Write**, limited to this bucket. Copy the **Access Key ID** and **Secret Access Key** (shown once).
> 5. In your `.env` (never commit it): `STORAGE_PROVIDER=r2`, `STORAGE_R2_ACCOUNT_ID`, `STORAGE_BUCKET=brandloomia-media`, `STORAGE_ACCESS_KEY_ID`, `STORAGE_SECRET_ACCESS_KEY`, `STORAGE_PUBLIC_URL`. Restart api and worker; both log `storage: "r2"` on start.
>
> **Amazon S3 instead:** `STORAGE_PROVIDER=s3`, `STORAGE_REGION` (e.g. `eu-west-1`), the same key/bucket/public-URL variables. Nothing else changes.

## 4. Start services and set up the database

```bash
pnpm services:up      # docker compose -f docker-compose.dev.yml up -d  (Postgres + Redis + Mailpit)
pnpm db:migrate       # apply migrations (incl. RLS policies and DB roles)
pnpm db:seed          # placeholder plans (starter/business/pro, until D-3), Business as the 30-day trial plan, demo tenants

# First admin for the admin panel (admins can't sign up):
ADMIN_EMAIL=you@example.com ADMIN_NAME="Your Name" ADMIN_PASSWORD='a-long-password'   pnpm --filter @brandloomia/api admin:create
```

## 5. Run the apps

```bash
pnpm dev              # runs web, admin, api and worker together via Turborepo
```

| URL | What |
|---|---|
| http://localhost:3000 | Marketing site |
| http://app.localhost:3000 | Tenant dashboard (log in as a seeded owner) |
| http://demo-shop.localhost:3000 | Demo tenant site |
| http://admin.localhost:3001 | Admin panel |
| http://localhost:4000/health | API health check |
| http://localhost:4000/docs | API docs (Swagger UI); raw OpenAPI spec at http://localhost:4000/docs/json |
| http://localhost:8025 | Mailpit (see emails sent locally) |

Seeded logins are printed at the end of `pnpm db:seed`.

> **API docs:** http://localhost:4000/docs is generated from the routes' Zod schemas, so it is always current. It's served in development and staging only (`APP_ENV`), never in production. `/internal/*` routes are hidden.

> `*.localhost` resolves to your machine in Chrome, Firefox and Edge. If your browser doesn't support it (e.g. some Safari versions), set `ROOT_DOMAIN=lvh.me:3000` and use `http://demo-shop.lvh.me:3000` (`lvh.me` is a public domain that points to 127.0.0.1).

## 6. Useful commands

| Command | Does |
|---|---|
| `pnpm dev` | Run everything in watch mode |
| `pnpm --filter @brandloomia/web dev` | Run one app |
| `pnpm build` | Build all apps |
| `pnpm lint` / `pnpm typecheck` | Lint / type-check everything |
| `pnpm test` | Unit + integration + isolation tests (needs `pnpm services:up`; uses separate `*_test_*` databases) |
| `pnpm --filter @brandloomia/db check-rls` | Fail if any tenant table lacks forced RLS + policy |
| `pnpm test:e2e` | Playwright end-to-end tests |
| `pnpm db:migrate` | Apply migrations |
| `pnpm db:new <name>` | Create a migration after editing `schema.prisma` |
| `pnpm db:studio` | Prisma Studio (browse data) — connects as admin role |
| `pnpm db:reset` | **Wipes** local DB, re-migrates, re-seeds |
| `pnpm services:down` | Stop Docker services |

## Testing webhooks locally

Payment gateways need a public URL to send webhooks to.

1. Start a tunnel to the API: `cloudflared tunnel --url http://localhost:4000` (or `ngrok http 4000`).
2. Copy the public URL into your **test-mode** gateway dashboard as the webhook URL, e.g. `https://<random>.trycloudflare.com/webhooks/paystack`.
3. Pay with the gateway's test card. Watch the API logs.

## Troubleshooting

| Problem | Fix |
|---|---|
| `pnpm: command not found` | `corepack enable`, then open a new terminal |
| Port 5432 in use | Stop your local Postgres, or set `POSTGRES_PORT=5433` in `.env` and use port 5433 in the three `DATABASE_*` URLs |
| Port 6379 in use | Set `REDIS_PORT=6380` in `.env` and use it in `REDIS_URL` |
| Tenant site shows 404 | Check `ROOT_DOMAIN` matches the URL you're using; re-run `pnpm db:seed` |
| Queries return nothing | You may be using `forTenant` without the right tenant, or RLS has no `app.tenant_id` — see [MULTI-TENANCY.md](../architecture/MULTI-TENANCY.md) |
| Prisma types out of date | `pnpm --filter @brandloomia/db generate` |
