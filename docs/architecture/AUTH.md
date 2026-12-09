# Authentication & Authorization

There are **three separate kinds of identity**. They never share tables, cookies or login pages.

| Identity | Table | Logs in at | Cookie (host-only) |
|---|---|---|---|
| Platform user (owner/staff) | `User` | `app.brandloomia.com/login` | `bl_session` on `app.brandloomia.com` |
| Platform admin | `AdminUser` | `admin.brandloomia.com/login` | `bl_admin` on `admin.brandloomia.com` |
| End customer | `Customer` (per tenant) | `<tenant host>/account/login` | `bl_cust` on the tenant's host |

Host-only cookies (no `Domain=` attribute) mean a session on one host is never sent to another — so tenant sites on `*.brandloomia.com` can't see dashboard or admin sessions.

---

## Sessions

- On login, create a random 32-byte token; store **only its SHA-256 hash** in `Session` with `userId`, `expiresAt`, `userAgent`, `ip`.
- Cookie: `HttpOnly; Secure; SameSite=Lax; Path=/`.
- Lifetime: 30 days sliding for users/customers; **12 hours** for admins.
- Logout deletes the session row. "Log out everywhere" deletes all of a user's sessions.
- Password change or reset → delete all other sessions.
- CSRF: `SameSite=Lax` plus a check that `Origin`/`Host` match on state-changing requests. Add CSRF tokens if any cross-site form posts are ever needed.

## Passwords

- Hash with **Argon2id**.
- Minimum 8 characters; block the most common passwords (small built-in list).
- Never log passwords or reset tokens.

## Email verification & password reset

- Tokens: random, stored hashed, single-use.
- Verification token valid 24 h; reset token valid 1 h.
- Reset request always responds "If that email exists, we've sent a link" (no account enumeration).
- Unverified users can log in and build, but **can't publish** or pay until verified.

## Rate limiting (AUTH-10)

| Endpoint | Limit |
|---|---|
| Login | 5 attempts / 15 min per email + 20 / 15 min per IP |
| Signup | 5 / hour per IP |
| Password reset request | 3 / hour per email |
| Verification resend | 3 / hour per user |

After 10 failed logins on one account, require a reset email or a 30-minute wait.

## Admin authentication (AUTH-6)

- Separate `AdminUser` table, separate app, separate cookie.
- **TOTP 2FA required** for all admins.
- Admin accounts are created only by another admin or by the seed script. No public signup.
- Optional: IP allowlist in Caddy for `admin.brandloomia.com`.

### Impersonation (ADM-1)

- Admin clicks "Impersonate" → a reason is required → creates a short-lived (30 min) user session marked `impersonatedBy = adminId`.
- Dashboard shows a red banner "You are viewing as … — End".
- While impersonating: **no** password/email changes, no payments, no payout account views or changes.
- Start and end are written to `AuditLog`.

---

## Authorization

### Roles

| Role | Scope |
|---|---|
| `platform_admin` | Everything, via admin app |
| `tenant_owner` | Everything in their tenant, incl. billing, payout account, staff, domains, deleting the tenant |
| `tenant_staff` | Only what their permissions allow (v1.1) |

### Tenant staff permissions

Stored as a string array on `TenantMember.permissions`.

| Permission | Allows |
|---|---|
| `site.edit` | Edit pages, sections, theme, menus |
| `site.publish` | Publish/unpublish |
| `content.manage` | Blog, portfolio, services, team, testimonials, FAQs |
| `products.manage` | Products, categories, stock |
| `orders.view` | View orders and customers |
| `orders.manage` | Change order status, add notes |
| `analytics.view` | Tenant analytics |

**Owner-only** (never grantable): billing, plan changes, payout account, refunds, domains, staff management, tenant deletion, data export.

Check in route handlers:

```ts
app.patch('/sections/:id', { preHandler: [requirePermission('site.edit')] }, updateSection);
```

Owners pass every `requirePermission` check.

### End customers

- `Customer` rows belong to one tenant: `@@unique([tenantId, email])`.
- The same person shopping at two tenants has two accounts with different passwords. That's intentional (tenants are independent brands).
- Guest checkout creates a `Customer` without a password; they can "claim" it later by setting one via an email link.

---

## Platform-user API (implemented)

Served by `apps/api/src/modules/auth` on the dashboard host only (`app.<root>`; 404 elsewhere). Browsers call them through `web` as `/api/auth/...`. Full schemas: `/docs` (dev/staging).

| Endpoint | Auth | Notes |
|---|---|---|
| `POST /auth/signup` | — | `{ email, password, name?, tenant: { name, slug } }` → user + tenant + subdomain + site + owner membership in one transaction (TEN-1); logs in; emails a verification link. 5/hour per IP. |
| `POST /auth/login` | — | 5 / 15 min per email, 20 / 15 min per IP; 10 failures lock the account for 30 min. Same error for unknown email and wrong password. |
| `POST /auth/logout`, `POST /auth/logout-all` | session | |
| `GET /auth/me` | session | User, their tenants, active tenant. |
| `POST /auth/active-tenant` | session | Switch tenant; must be a member of an active tenant. |
| `POST /auth/email/verify` | — | `{ token }` from the link. Single use, 24 h. |
| `POST /auth/email/resend` | session | 3/hour per user. |
| `POST /auth/password/forgot` | — | Always `202` with the same message. 3/hour per email (excess silently dropped). |
| `POST /auth/password/reset` | — | `{ token, password }`. Single use, 1 h. Signs out every session, clears lockout, marks the email verified. |
| `POST /auth/password/change` | session | Needs the current password; signs out other sessions. |
| `GET /tenants/slug-availability?slug=` | — | `{ available, reason?: invalid \| reserved \| taken }` for the onboarding form. |

**Frontend pages the emails link to** (dashboard, `APP_URL`): `/verify-email?token=…` → `POST /api/auth/email/verify`; `/reset-password?token=…` → `POST /api/auth/password/reset`.

Implementation notes:
- Email- and user-keyed limits use Redis counters (`apps/api/src/lib/limiter.ts`) so they hold across API instances; the global per-IP limit stays in memory.
- Signup with an existing email returns `409` with a field error. That reveals that the account exists, which is the usual trade-off for signup UX (password reset never reveals it). The lockout message also only appears for real accounts.
- Emails carrying one-time links are deleted from the queue as soon as they're sent.

## Google OAuth (AUTH-4, v1.1)

For platform users only. Link to an existing `User` by verified email; otherwise create one.
