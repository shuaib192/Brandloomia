import { getPrisma, type TenantStatus } from '@brandloomia/db';
import type { HostInfo } from './hosts.js';

export interface ResolvedTenant {
  id: string;
  slug: string;
  name: string;
  status: TenantStatus;
  currency: string;
  defaultLocale: string;
  timezone: string;
}

const CACHE_TTL_MS = 60_000;
const cache = new Map<string, { tenant: ResolvedTenant | null; expiresAt: number }>();

const tenantSelect = {
  id: true,
  slug: true,
  name: true,
  status: true,
  currency: true,
  defaultLocale: true,
  timezone: true,
} as const;

/**
 * Tenant for a public-site host, or null (unknown host, unverified custom domain, or tenant
 * not active — callers return a plain 404 without saying why). Cached for 60 s.
 * Domain is a platform table (no RLS), so the restricted app role can look it up.
 */
export async function resolveTenantByHost(info: HostInfo): Promise<ResolvedTenant | null> {
  if (info.kind === 'platform') return null;

  const cached = cache.get(info.host);
  if (cached && cached.expiresAt > Date.now()) return cached.tenant;

  const domain = await getPrisma().domain.findUnique({
    where: { host: info.host },
    select: { type: true, status: true, tenant: { select: tenantSelect } },
  });

  const expectedType = info.kind === 'tenant-subdomain' ? 'subdomain' : 'custom';
  const tenant =
    domain && domain.type === expectedType && domain.status === 'verified' && domain.tenant.status === 'active'
      ? domain.tenant
      : null;
  cache.set(info.host, { tenant, expiresAt: Date.now() + CACHE_TTL_MS });
  return tenant;
}

/** TEN-3: the new slug for a renamed subdomain, for 90 days. Null if this host never moved. */
export async function movedSlug(info: HostInfo): Promise<string | null> {
  if (info.kind !== 'tenant-subdomain') return null;
  const redirect = await getPrisma().slugRedirect.findUnique({
    where: { slug: info.slug },
    select: { expiresAt: true, tenant: { select: { slug: true, status: true } } },
  });
  return redirect && redirect.expiresAt > new Date() && redirect.tenant.status === 'active' ? redirect.tenant.slug : null;
}

/** Bust the cache after a domain/slug/status change (call with no host to clear all). */
export function invalidateHostCache(host?: string): void {
  if (host) cache.delete(host);
  else cache.clear();
}

/** The dashboard's active tenant, only if the user is still a member and it's active. */
export async function resolveMemberTenant(userId: string, tenantId: string) {
  const member = await getPrisma().tenantMember.findUnique({
    where: { tenantId_userId: { tenantId, userId } },
    select: { role: true, permissions: true, tenant: { select: tenantSelect } },
  });
  if (!member || member.tenant.status !== 'active') return null;
  return { tenant: member.tenant, membership: { role: member.role, permissions: member.permissions } };
}
