// Resolves who and which tenant every request is for, before any route runs.
// docs/architecture/MULTI-TENANCY.md (tenant from Host or session — NEVER from body,
// query string or a client header) and docs/architecture/AUTH.md.
import type { MemberRole } from '@brandloomia/db';
import type { FastifyInstance } from 'fastify';
import { loadSession, SESSION_COOKIE, type LoadedSession } from '../auth/sessions.js';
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

  app.addHook('onRequest', async (request) => {
    // `request.host` honours X-Forwarded-Host from web's /api/* rewrite (trustProxy).
    request.hostInfo = classifyHost(request.host, rootDomain);

    // Platform-user sessions only exist on the dashboard host (host-only bl_session cookie).
    const token = request.cookies[SESSION_COOKIE];
    if (token && request.hostInfo.kind === 'platform' && request.hostInfo.app === 'dashboard') {
      request.session = await loadSession(token);
    }

    if (request.hostInfo.kind !== 'platform') {
      request.tenant = await resolveTenantByHost(request.hostInfo);
    } else if (request.session?.activeTenantId) {
      const resolved = await resolveMemberTenant(request.session.userId, request.session.activeTenantId);
      request.tenant = resolved?.tenant ?? null;
      request.membership = resolved?.membership ?? null;
    }

    // Every log line for this request carries IDs, never personal data (CONVENTIONS.md#logging).
    if (request.tenant || request.session) {
      request.log = request.log.child({
        ...(request.tenant ? { tenantId: request.tenant.id } : {}),
        ...(request.session ? { userId: request.session.userId } : {}),
      });
    }
  });
}
