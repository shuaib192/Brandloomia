// Resolves who and which tenant every request is for, before any route runs.
// docs/architecture/MULTI-TENANCY.md (tenant from Host or session — NEVER from body,
// query string or a client header) and docs/architecture/AUTH.md.
import { forTenant, type MemberRole } from '@brandloomia/db';
import type { Entitlement } from '@brandloomia/shared';
import type { FastifyInstance } from 'fastify';
import { ADMIN_COOKIE, loadAdminSession, type LoadedAdminSession } from '../auth/admin-sessions.js';
import { CUSTOMER_COOKIE, loadCustomerSession, type LoadedCustomer } from '../auth/customer-sessions.js';
import { loadSession, SESSION_COOKIE, type LoadedSession } from '../auth/sessions.js';
import { getEntitlement } from '../lib/entitlement.js';
import { classifyHost, type HostInfo } from '../lib/hosts.js';
import { resolveMemberTenant, resolveTenantByHost, type ResolvedTenant } from '../lib/tenant-resolver.js';

export interface Membership {
  role: MemberRole;
  permissions: string[];
}

declare module 'fastify' {
  interface FastifyRequest {
    hostInfo: HostInfo;
    tenant: ResolvedTenant | null;
    session: LoadedSession | null;
    membership: Membership | null;
    /** Admin app only (admin.<root>, bl_admin cookie). */
    adminSession: LoadedAdminSession | null;
    /** Tenant sites only (bl_cust cookie), always a customer of `tenant`. */
    customer: LoadedCustomer | null;
    /** The tenant's plan right now (PLANS-AND-GATING.md), whenever `tenant` is set. */
    entitlement: Entitlement | null;
  }
}

export interface RequestContextOptions {
  rootDomain: string;
}

export function requestContext(app: FastifyInstance, { rootDomain }: RequestContextOptions): void {
  app.decorateRequest<HostInfo | null>('hostInfo', null);
  app.decorateRequest('tenant', null);
  app.decorateRequest('session', null);
  app.decorateRequest('membership', null);
  app.decorateRequest('adminSession', null);
  app.decorateRequest('customer', null);
  app.decorateRequest('entitlement', null);

  app.addHook('onRequest', async (request) => {
    // `request.host` honours X-Forwarded-Host from web's /api/* rewrite (trustProxy).
    request.hostInfo = classifyHost(request.host, rootDomain);

    // Each kind of session only exists on its own host (host-only cookies, AUTH.md):
    // bl_session on app.<root>, bl_admin on admin.<root>, bl_cust on tenant sites.
    const { hostInfo } = request;
    const sessionToken = request.cookies[SESSION_COOKIE];
    if (sessionToken && hostInfo.kind === 'platform' && hostInfo.app === 'dashboard') {
      request.session = await loadSession(sessionToken);
    }
    const adminToken = request.cookies[ADMIN_COOKIE];
    if (adminToken && hostInfo.kind === 'platform' && hostInfo.app === 'admin') {
      request.adminSession = await loadAdminSession(adminToken);
    }

    if (hostInfo.kind !== 'platform') {
      request.tenant = await resolveTenantByHost(hostInfo);
      const customerToken = request.cookies[CUSTOMER_COOKIE];
      if (customerToken && request.tenant) {
        request.customer = await loadCustomerSession(forTenant(request.tenant.id), customerToken);
      }
    } else if (request.session?.activeTenantId) {
      const resolved = await resolveMemberTenant(request.session.userId, request.session.activeTenantId);
      request.tenant = resolved?.tenant ?? null;
      request.membership = resolved?.membership ?? null;
    }

    if (request.tenant) request.entitlement = await getEntitlement(request.tenant.id);

    // Every log line for this request carries IDs, never personal data (CONVENTIONS.md#logging).
    if (request.tenant || request.session || request.adminSession) {
      request.log = request.log.child({
        ...(request.tenant ? { tenantId: request.tenant.id } : {}),
        ...(request.session ? { userId: request.session.userId } : {}),
        ...(request.session?.impersonatedBy ? { impersonatedBy: request.session.impersonatedBy } : {}),
        ...(request.adminSession ? { adminId: request.adminSession.admin.id } : {}),
        ...(request.customer ? { customerId: request.customer.id } : {}),
      });
    }
  });
}
