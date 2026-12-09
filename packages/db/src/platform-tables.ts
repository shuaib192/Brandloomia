/**
 * Platform tables are NOT row-level-security scoped, even when they carry a `tenantId`:
 * they are read before a tenant is known (Domain, TenantMember) or span tenants (AuditLog).
 * See docs/architecture/DATA-MODEL.md#entity-groups.
 *
 * Every other table with a `tenantId` column is tenant-owned and MUST have RLS enabled,
 * forced, and the `tenant_isolation` policy — enforced by scripts/check-rls.ts.
 * Adding a name here is a security decision: get it reviewed.
 */
export const PLATFORM_TABLES_WITH_TENANT_ID = ['Domain', 'TenantMember', 'AuditLog'] as const;
