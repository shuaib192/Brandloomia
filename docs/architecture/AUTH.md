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
- Unverified users can log in and build, but **can't publish** or pay until verified. Routes enforce it with the `requireVerifiedEmail` guard (`apps/api/src/plugins/guards.ts`): `403 EMAIL_NOT_VERIFIED`. Put it on publish, plan checkout and payout-account routes when they're built.
- Email change: the new address gets a 24 h confirmation link; nothing changes until it's opened. The old address is told afterwards. Needs the current password; not allowed while impersonating.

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
- **TOTP 2FA required** for all admins. **Deferred (2026-12-09):** admin login is password-only for now; `AdminUser` and `AdminSession` already have the 2FA columns. Must ship before production (SECURITY.md checklist).
- Admin accounts are created only by another admin or by the `admin:create` script. No public signup.
- 5 failed logins lock an admin for 30 minutes (stricter than users).
- Optional: IP allowlist in Caddy for `admin.brandloomia.com`.

### Impersonation (ADM-1)

- Admin clicks "Impersonate" → a reason is required → the API returns a one-time dashboard link (valid 2 minutes) → opening it creates a 30-minute, non-sliding session as the tenant's owner, marked `impersonatedBy = adminId`.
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
| `PATCH /auth/me` | session | `{ name }` (null clears it). |
| `POST /auth/email/change` | session | `{ newEmail, currentPassword }` → `202`; emails the new address. 409 if it's taken. |
| `POST /auth/email/change/confirm` | — | `{ token }`. Switches the email (verified), audits `user.email.changed`, emails the old address. |
| `POST /auth/active-tenant` | session | Switch tenant; must be a member of an active tenant. |
| `POST /auth/email/verify` | — | `{ token }` from the link. Single use, 24 h. |
| `POST /auth/email/resend` | session | 3/hour per user. |
| `POST /auth/password/forgot` | — | Always `202` with the same message. 3/hour per email (excess silently dropped). |
| `POST /auth/password/reset` | — | `{ token, password }`. Single use, 1 h. Signs out every session, clears lockout, marks the email verified. |
| `POST /auth/password/change` | session | Needs the current password; signs out other sessions. |
| `GET /tenants/slug-availability?slug=` | — | `{ available, reason?: invalid \| reserved \| taken }` for the onboarding form. |

**Frontend pages the emails link to** (dashboard, `APP_URL`): `/verify-email?token=…` → `POST /api/auth/email/verify`; `/reset-password?token=…` → `POST /api/auth/password/reset`; `/confirm-email-change?token=…` → `POST /api/auth/email/change/confirm`.

Implementation notes:
- Email- and user-keyed limits use Redis counters (`apps/api/src/lib/limiter.ts`) so they hold across API instances; the global per-IP limit stays in memory.
- Signup with an existing email returns `409` with a field error. That reveals that the account exists, which is the usual trade-off for signup UX (password reset never reveals it). The lockout message also only appears for real accounts.
- Emails carrying one-time links are deleted from the queue as soon as they're sent.

## Admin API (implemented)

Served by `apps/api/src/modules/admin` on the admin host only (`admin.<root>`; 404 elsewhere), with the `bl_admin` cookie.

| Endpoint | Notes |
|---|---|
| `POST /admin/auth/login`, `POST /admin/auth/logout`, `GET /admin/auth/me` | 12 h session. 5 / 15 min per email, 10 per IP; 5 failures lock for 30 min. |
| `POST /admin/auth/password/change` | Ends the admin's other sessions. |
| `GET /admin/admins`, `POST /admin/admins` | Create admins (409 on duplicate email). |
| `PATCH /admin/admins/:adminId` `{ isActive }` | Deactivating ends their sessions; you can't deactivate yourself (422). |
| `POST /admin/admins/:adminId/password` `{ password }` | Set another admin's password (not your own: 422, use password change). Clears lockout, ends their sessions; audited. |
| `POST /admin/tenants/:tenantId/impersonations` `{ reason }` | ADM-1. Returns `{ url, expiresAt }`; audited with the reason. Tenant must be active. |
| `POST /admin/users/:userId/password-reset` | ADM-1: emails the user a normal reset link; audited. |
| `GET /admin/tenants?q=&status=&flagged=&cursor=&limit=` | ADM-1. Newest first. `q` matches name, slug or owner email. Each row has the owner, current plan and phishing `flags`. |
| `GET /admin/tenants/:tenantId` | Members, domains, site status, last 10 memberships and invoices, payout account (last 4 digits only). |
| `POST /admin/tenants` `{ name, slug, owner: { email, name? }, planKey?, note? }` | MVP-SCOPE "admin can create a tenant and assign a plan". A new email gets a password-less account and a "set your password" email (the reset link; it also verifies the email). An existing user who owns no business is reused; one who owns one → 409 (one business per owner in v1). No `planKey`: the normal trial. Audited as `tenant.created` with the admin as actor. |
| `PUT /admin/tenants/:tenantId/status` `{ status: active\|suspended\|banned, reason }` | ADM-1 ban/unban. Not active → public site 404 (neutral), dashboard, API and impersonation refused; nothing deleted. `banned` = abuse, same effect as `suspended`. Clears the host cache and revalidates the web cache. 422 for `deleted`. Audited with the reason. |
| `GET`/`PUT /admin/flag-words` | Phishing watch list (SECURITY.md); default list of Nigerian banks, fintechs and big brands. Audited. |
| `GET`/`PUT`/`DELETE /admin/payment-gateway` | ADM-3, see [PAYMENTS.md](./PAYMENTS.md#platform-paystack-key-adm-3). Never returns the key. |
| `GET`/`PUT /admin/marketing-seo` | ADM-7: default title, title template, description, share image, Twitter handle, indexing switch, sitemap exclusions. The marketing site reads it from public `GET /marketing/seo`. **Proposed** contract (the web side isn't built). |
| `GET /admin/stats` | ADM-8 (basic): tenants by status, new in 7/30 days, tenants by plan status, MRR and subscription revenue per currency (minor units). MRR counts `active` memberships; yearly = price ÷ 12. |
| `GET /admin/audit-logs?tenantId=&actorType=&actorId=&action=` | ADM-9. Newest first; `action` exact or a prefix ending in `.`. |
| `GET /admin/email-failures`, `POST /admin/email-failures/:jobId/retry` | NOT-4. `email.send` jobs that failed every retry (kept 7 days in Redis). Recipient, subject and error only, never the body (it may hold a one-time link). Retry is audited. |

First admin: `ADMIN_EMAIL=… ADMIN_NAME=… ADMIN_PASSWORD=… pnpm --filter @brandloomia/api admin:create`.

Dashboard side of impersonation (`modules/auth`):

| Endpoint | Notes |
|---|---|
| `POST /auth/impersonation` `{ token }` | Called by the dashboard page `/impersonate?token=…`. Sets the 30-minute `bl_session`; `GET /auth/me` returns `impersonated: true`. |
| `POST /auth/impersonation/end` | The banner's "End" button. Logging out also ends it. Audited as `admin.impersonation.ended`. |

Blocked while impersonating (`forbidImpersonation` guard, 403): password change, email change, log out everywhere, resend verification, switching tenant, accepting staff invitations. Add the guard to payment and payout-account routes when they're built.

## Staff API (implemented, AUTH-9)

Dashboard host. Everything except preview, accept and leave is **owner-only**. `StaffInvitation` is a platform table (the link is opened before the tenant is known), so the service filters by the session's tenant; another tenant's ids are 404.

| Endpoint | Notes |
|---|---|
| `GET /staff` | Owner and staff with permissions. |
| `PATCH /staff/:userId` `{ permissions }` | Staff only; the owner's access can't be changed (422). |
| `DELETE /staff/:userId` | Access ends at once (their sessions lose this tenant). |
| `POST /staff/leave` | Any staff member leaves the team (the owner can't: 422). |
| `GET /staff-invitations`, `POST /staff-invitations` `{ email, permissions }`, `DELETE /staff-invitations/:invitationId` | Invite links last 7 days; re-inviting replaces the pending one; 20 invites/hour per tenant; existing members → 409. |
| `GET /staff-invitations/preview?token=` | For the `/accept-invite?token=…` page: tenant name, email, permissions, `accountExists`. |
| `POST /staff-invitations/accept` `{ token, name?, password? }` | Existing accounts must be logged in as the invited email (401/403 otherwise). New invitees set a password; the account is created already verified and logged in. |

Inviting needs the `staff` plan feature, and pending invitations count towards `staffSeats` with the members (PLANS-AND-GATING.md), so accepting never needs a second check.

## Customer API (implemented, AUTH-8)

Tenant sites only (tenant from Host; 404 on platform hosts and unknown/inactive hosts). `bl_cust` cookie, 30 days sliding. All queries go through `forTenant` + RLS, so a session, token or account from one tenant is invisible on another.

| Endpoint | Notes |
|---|---|
| `POST /storefront/account/signup` | 201 + logged in + verification email. If the email is a guest (no password) → 202 and a claim email instead. Existing account → 409. 5/hour per IP. |
| `POST /storefront/account/login`, `POST /storefront/account/logout` | 5 / 15 min per tenant+email, 20 per IP; 10 failures lock for 30 min. |
| `GET /storefront/account/me`, `PATCH /storefront/account/me` | Profile: name, phone, marketing consent. |
| `POST /storefront/account/email/verify`, `POST /storefront/account/email/resend` | 24 h token; 3 resends/hour. |
| `POST /storefront/account/password/forgot` | Always 202, same message. Guests get a claim link; others a reset link (1 h). |
| `POST /storefront/account/password/reset` `{ token, password }` | Accepts reset and claim tokens; verifies the email; signs out every session. |
| `POST /storefront/account/password/change` | Signs out other sessions. |
| `POST /storefront/account/email/change`, `POST /storefront/account/email/change/confirm` | Same flow as platform users; the link opens `/account/confirm-email?token=` on the store. |

Customer emails name the tenant and link to the tenant's own host: `/account/verify-email?token=…` and `/account/reset-password?token=…` (the same page sets a password for claims). Guest checkout will call `findOrCreateGuestCustomer()` (`modules/customers/service.ts`).

**Frontend pages these flows need:** dashboard `/impersonate?token=`, `/accept-invite?token=`, `/confirm-email-change?token=`; storefront `/account/verify-email?token=`, `/account/reset-password?token=`, `/account/confirm-email?token=`.

## Google OAuth (AUTH-4, v1.1)

For platform users only. Link to an existing `User` by verified email; otherwise create one.
