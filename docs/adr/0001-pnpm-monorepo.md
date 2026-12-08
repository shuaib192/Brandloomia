# 0001 — pnpm workspaces monorepo

- **Status:** Accepted
- **Date:** 2026-12-08
- **Deciders:** Brandloomia founding team

## Context
Brandloomia has several apps (web, admin, api, worker) that share types, validation schemas, plan definitions and UI components. Keeping them in separate repos would mean publishing internal packages and keeping versions in sync.

## Decision
One Git repository using **pnpm workspaces**, with **Turborepo** to run and cache tasks across packages. The pnpm version is pinned via the `packageManager` field and enabled with Corepack.

## Options considered
| Option | Pros | Cons |
|---|---|---|
| **pnpm workspaces** | Fast installs, saves disk, strict dependency resolution, first-class workspaces | Everyone must use pnpm; occasional strictness issues with old packages |
| npm workspaces | Comes with Node | Slower; looser hoisting hides missing dependencies |
| Yarn (Berry) | Fast, PnP | PnP compatibility issues; less common in Next.js projects |
| Separate repos | Independent deploys | Shared code needs publishing; changes span many PRs |

## Consequences
- Shared code lives in `packages/*` and is imported as `@brandloomia/<name>`.
- Only `pnpm-lock.yaml` is committed; other lockfiles are rejected in CI.
- CI and Docker builds use `pnpm install --frozen-lockfile`.
- If a package breaks because of strict resolution, fix it with `packageExtensions` or a scoped `public-hoist-pattern` in `.npmrc` and note why.
