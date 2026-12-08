# Contributing

How we work together on the codebase.

## Branches

- `main` is always deployable. It deploys to production automatically (or to staging first, once staging exists).
- Work on short-lived branches: `feat/shop-cart`, `fix/slug-validation`, `docs/payments`, `chore/upgrade-prisma`.
- Rebase on `main` before opening a PR if it's behind.

## Commits

Use [Conventional Commits](https://www.conventionalcommits.org/):

```
feat(shop): add cart and checkout (SHOP-3)
fix(auth): rate-limit password reset requests (AUTH-10)
docs(payments): document webhook idempotency
chore(deps): update prisma
```

Types: `feat`, `fix`, `docs`, `refactor`, `test`, `chore`, `perf`, `ci`.

## Pull requests

Every change goes through a PR, even small ones. Keep PRs small (ideally < 400 lines changed).

**PR description template** (`.github/pull_request_template.md`):

```markdown
## What
Short description. Requirement IDs: SHOP-3

## Why

## How to test
1. …

## Checklist
- [ ] Tests added/updated
- [ ] New tenant table has tenantId + RLS policy (or N/A)
- [ ] Plan limits/features enforced on the server (or N/A)
- [ ] Docs updated (or N/A)
- [ ] No secrets, no `console.log`
- [ ] Screenshots for UI changes
```

## Reviews

- The other partner reviews every PR. With two people, review is also how you both learn the whole codebase.
- Reviewers check: tenant scoping, plan enforcement, validation, error handling, tests, docs.
- Comment kindly and specifically. Prefix optional suggestions with `nit:`.
- Approve when it's good enough to ship, not when it's perfect.

## Definition of done

A feature is done when:
1. Code is merged with passing CI.
2. It works on production (or staging).
3. Its requirement ID is ticked in the tracker.
4. Docs reflect any change in behavior.

## Tracking work

Use GitHub Issues or a project board. One issue per requirement ID (or a group of small ones). Label by milestone (`M0`, `M1`, …) and area (`shop`, `builder`, `billing`, `infra`).

## Secrets

- Never commit `.env` or real keys. If a secret is committed by accident: **rotate it immediately**, then remove it from history.
- Share secrets through a password manager, not chat.
