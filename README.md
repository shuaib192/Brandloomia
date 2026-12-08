# Brandloomia

Multi-tenant, white-label website builder for small and medium businesses. Each business gets its own website, subdomain or custom domain, an online shop, and a dashboard to manage it all.

**Stack:** Next.js · Node.js (Fastify) · PostgreSQL · Prisma · pnpm monorepo · Docker Compose on our own VPS · Caddy

## Quick start

```bash
corepack enable
pnpm install
cp .env.example .env          # fill in the values
pnpm services:up              # local Postgres, object storage, mail catcher
pnpm db:migrate && pnpm db:seed
pnpm dev
```

Open http://app.localhost:3000. Full guide: [docs/engineering/LOCAL-SETUP.md](./docs/engineering/LOCAL-SETUP.md).

## Documentation

Everything lives in [`docs/`](./docs/README.md):

- **Product:** [PRD](./docs/product/PRD.md) · [MVP scope](./docs/product/MVP-SCOPE.md) · [Roadmap](./docs/product/ROADMAP.md) · [Open decisions](./docs/product/OPEN-DECISIONS.md)
- **Architecture:** [Overview](./docs/architecture/OVERVIEW.md) · [Multi-tenancy](./docs/architecture/MULTI-TENANCY.md) · [Payments](./docs/architecture/PAYMENTS.md) · [Security](./docs/architecture/SECURITY.md)
- **Engineering:** [Monorepo](./docs/engineering/MONOREPO.md) · [Conventions](./docs/engineering/CONVENTIONS.md) · [Testing](./docs/engineering/TESTING.md) · [Contributing](./docs/engineering/CONTRIBUTING.md)
- **Operations:** [Deployment](./docs/operations/DEPLOYMENT.md) · [Backups](./docs/operations/BACKUPS.md) · [Monitoring](./docs/operations/MONITORING.md) · [Runbook](./docs/operations/RUNBOOK.md)
- **Decisions:** [ADRs](./docs/adr/README.md)
