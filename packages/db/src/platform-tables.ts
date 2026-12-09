/**
 * Platform tables are NOT row-level-security scoped, even when they carry a `tenantId`:
 * they are read before a tenant is known (Domain, TenantMember, SlugRedirect, WebhookEvent)
 * or span tenants (AuditLog). See docs/architecture/DATA-MODEL.md#entity-groups.
 *
 * - SlugRedirect: the host resolver looks up an old slug before any tenant is known (TEN-3).
 * - StaffInvitation: the invite link is accepted before the tenant is known (AUTH-9); approved
 *   2026-12-09.
 * - WebhookEvent: every Paystack event arrives at one route; the tenant is learned from our
 *   reference afterwards, and platform-billing events have no tenant (ADR-0007).
 *
 * Every other table with a `tenantId` column is tenant-owned and MUST have RLS enabled,
 * forced, and the `tenant_isolation` policy — enforced by scripts/check-rls.ts.
 * Adding a name here is a security decision: get it reviewed.
 */
export const PLATFORM_TABLES_WITH_TENANT_ID = [
  'Domain',
  'TenantMember',
  'StaffInvitation',
  'AuditLog',
  'SlugRedirect',
  'WebhookEvent',
] as const;
