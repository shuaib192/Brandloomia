# Monorepo Structure

Background: [ADR-0001](../adr/0001-pnpm-monorepo.md).

```
brandloomia/
├── apps/
│   ├── web/                 Next.js — marketing, dashboard, tenant sites
│   │   ├── src/app/
│   │   │   ├── (marketing)/         brandloomia.com
│   │   │   ├── (dashboard)/         app.brandloomia.com
│   │   │   └── _sites/[host]/       tenant sites (rewritten by host)
│   │   └── src/proxy.ts             host-based routing (middleware)
│   ├── admin/               Next.js — admin.brandloomia.com
│   ├── api/                 Fastify — business logic, DB access, webhooks
│   │   └── src/
│   │       ├── modules/<module>/    routes.ts, service.ts, schemas.ts, *.test.ts
│   │       ├── plugins/             auth, tenant-context, rate-limit, errors
│   │       ├── payments/            gateway interface + providers
│   │       └── internal/            /internal/* routes (TLS ask, site resolve)
│   └── worker/              Background jobs (BullMQ + Redis)
│       └── src/jobs/<job-name>.ts
├── packages/
│   ├── db/                  Prisma schema, migrations, seed, tenant client, check-rls
│   ├── shared/              Zod schemas (sections, theme, plans), constants, types
│   ├── templates/           Site templates + section renderers
│   ├── ui/                  Shared React components (dashboard + admin)
│   ├── email/               React Email templates
│   └── config/              eslint, tsconfig, prettier, tailwind presets
├── infra/
│   ├── docker/              Dockerfiles per app
│   ├── caddy/Caddyfile
│   ├── docker-compose.yml           production
│   └── scripts/                     backup.sh, restore.sh, deploy.sh
├── docker-compose.dev.yml   local Postgres, Redis, Mailpit (object storage is R2/S3, see LOCAL-SETUP.md)
├── docs/                    ← these docs
├── .github/workflows/       CI and deploy
├── .env.example
├── .nvmrc
├── package.json             root scripts, "packageManager": "pnpm@<version>"
├── pnpm-workspace.yaml
└── turbo.json
```

> In Next.js 16+, the file formerly called `middleware.ts` is named `proxy.ts`. Use whichever your Next.js version expects.

## Workspace config

```yaml
# pnpm-workspace.yaml
packages:
  - "apps/*"
  - "packages/*"
```

Package names use the `@brandloomia/` scope: `@brandloomia/db`, `@brandloomia/shared`, etc. Reference internal packages with the workspace protocol:

```json
{ "dependencies": { "@brandloomia/shared": "workspace:*" } }
```

## Dependency rules

| Package | May import from | Must not import from |
|---|---|---|
| `shared` | (nothing internal) | anything else |
| `db` | `shared` | apps |
| `templates` | `shared`, `ui` | `db`, `api` |
| `ui` | `shared` | `db` |
| `web`, `admin` | `shared`, `ui`, `templates`, `email` | `db` (all data goes through `api`) |
| `api` | `db`, `shared`, `email` | `templates`, `ui` |
| `worker` | `db`, `shared`, `email` | `ui`, `templates` |

Enforced with ESLint `no-restricted-imports` (and the admin DB client is importable only by the api's admin module, the platform webhook handler and worker — see [MULTI-TENANCY.md](../architecture/MULTI-TENANCY.md#platform-level-access)).

## Root scripts (package.json)

```json
{
  "scripts": {
    "dev": "turbo run dev",
    "build": "turbo run build",
    "lint": "turbo run lint",
    "typecheck": "turbo run typecheck",
    "test": "turbo run test",
    "test:e2e": "pnpm --filter @brandloomia/web test:e2e",
    "services:up": "docker compose -f docker-compose.dev.yml up -d",
    "services:down": "docker compose -f docker-compose.dev.yml down",
    "db:migrate": "pnpm --filter @brandloomia/db migrate:deploy",
    "db:new": "pnpm --filter @brandloomia/db migrate:dev --name",
    "db:seed": "pnpm --filter @brandloomia/db seed",
    "db:reset": "pnpm --filter @brandloomia/db migrate:reset",
    "db:studio": "pnpm --filter @brandloomia/db studio"
  }
}
```

## Adding things

**A new dependency to one app:** `pnpm --filter @brandloomia/api add fastify-plugin`
**A dev tool for the whole repo:** `pnpm add -D -w <pkg>`
**A new package:** create `packages/<name>/package.json` with `"name": "@brandloomia/<name>"`, extend the shared tsconfig, run `pnpm install`.
