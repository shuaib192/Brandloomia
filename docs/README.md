# Brandloomia Documentation

Brandloomia is a multi-tenant, white-label SaaS website builder for small and medium businesses. It's built with **Next.js + Node.js + PostgreSQL** in a **pnpm monorepo**, uses **Prisma**, and is deployed to **our own VPS** with **Docker Compose + Caddy**.

This folder is the single source of truth for what we are building and how. If code and docs disagree, fix one of them in the same PR.

---

## Start here

| If you want to… | Read |
|---|---|
| Understand the product | [Product Requirements (PRD)](./product/PRD.md) |
| Know what ships in v1 | [MVP Scope](./product/MVP-SCOPE.md) |
| See the plan and milestones | [Roadmap](./product/ROADMAP.md) |
| See what still needs deciding | [Open Decisions](./product/OPEN-DECISIONS.md) |
| Run the project locally | [Local Setup](./engineering/LOCAL-SETUP.md) |
| Understand the system design | [Architecture Overview](./architecture/OVERVIEW.md) |
| Deploy to the VPS | [Deployment](./operations/DEPLOYMENT.md) |
| Look up a term | [Glossary](./GLOSSARY.md) |

---

## Folder map

```
docs/
├── README.md                  ← you are here
├── GLOSSARY.md
├── product/
│   ├── PRD.md                 ← what we build and why (v1.1)
│   ├── MVP-SCOPE.md           ← exactly what is in / out of v1
│   ├── ROADMAP.md             ← milestones M0–M4 with exit criteria
│   └── OPEN-DECISIONS.md      ← questions that block work
├── architecture/
│   ├── OVERVIEW.md            ← system diagram, apps, request flow
│   ├── TECH-STACK.md          ← every tool we use and why
│   ├── DATA-MODEL.md          ← entities, relations, Prisma conventions
│   ├── MULTI-TENANCY.md       ← host routing, tenant scoping, RLS
│   ├── DOMAINS-AND-TLS.md     ← subdomains, custom domains, certificates
│   ├── PLANS-AND-GATING.md    ← features, limits, enforcement
│   ├── PAYMENTS.md            ← platform billing + tenant commerce
│   ├── AUTH.md                ← platform users, admins, end customers
│   ├── SITE-BUILDER.md        ← templates, pages, sections, publishing
│   ├── MEDIA-STORAGE.md       ← uploads, images, video
│   └── SECURITY.md            ← threat model and controls
├── engineering/
│   ├── LOCAL-SETUP.md         ← get running in 15 minutes
│   ├── MONOREPO.md            ← apps, packages, scripts
│   ├── CONVENTIONS.md         ← code style, naming, errors, API shape
│   ├── TESTING.md             ← what to test and how
│   └── CONTRIBUTING.md        ← branches, commits, PRs, reviews
├── operations/
│   ├── DEPLOYMENT.md          ← VPS, Docker Compose, Caddy, CI/CD
│   ├── BACKUPS.md             ← Postgres backups and restore drills
│   ├── MONITORING.md          ← logs, errors, uptime, alerts
│   └── RUNBOOK.md             ← what to do when things break
└── adr/
    ├── README.md              ← what ADRs are and the template
    ├── 0001-pnpm-monorepo.md
    ├── 0002-prisma-orm.md
    ├── 0003-self-hosted-vps.md
    ├── 0004-shared-db-tenant-scoping.md
    ├── 0005-caddy-on-demand-tls.md
    ├── 0006-bullmq-redis-jobs.md
    └── 0007-paystack-split-payments.md
```

---

## How to keep these docs alive

1. **Changing behavior? Update the doc in the same PR.** Reviewers should reject PRs that change architecture without touching `docs/`.
2. **Making a hard-to-reverse technical decision? Write an ADR** in `docs/adr/` (see [ADR README](./adr/README.md)).
3. **Resolved an open decision?** Move it from [OPEN-DECISIONS.md](./product/OPEN-DECISIONS.md) into the relevant doc and record the date.
4. **Requirement IDs are stable.** Never renumber `SHOP-3` etc.; mark removed ones as `~~deprecated~~`.

| Doc owner | Area |
|---|---|
| Product (partner) | `product/` |
| Engineering (both) | `architecture/`, `engineering/`, `adr/` |
| Whoever runs the VPS | `operations/` |
