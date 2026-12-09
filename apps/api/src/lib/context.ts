// The `ctx` services receive — docs/engineering/CONVENTIONS.md#module-layout-api.
// Services never read `request` directly.
import { forTenant, type TenantDb } from '@brandloomia/db';
import type { FastifyBaseLogger, FastifyRequest } from 'fastify';
import type { LoadedCustomer } from '../auth/customer-sessions.js';
import type { LoadedSession } from '../auth/sessions.js';
import type { Membership } from '../plugins/request-context.js';
import { AppError } from './errors.js';
import type { ResolvedTenant } from './tenant-resolver.js';

export interface ServiceContext {
  /** Tenant-scoped Prisma client (RLS). */
  db: TenantDb;
  tenant: ResolvedTenant;
  user: LoadedSession['user'] | null;
  membership: Membership | null;
  /** Logged-in customer on a tenant site (AUTH-8). */
  customer: LoadedCustomer | null;
  ip: string;
  log: FastifyBaseLogger;
  // entitlement: added with plans & gating (PLANS-AND-GATING.md).
}

/** Build after a requireTenant/requireMember preHandler. */
export function serviceContext(request: FastifyRequest): ServiceContext {
  if (!request.tenant) throw new AppError('NOT_FOUND', 'Not found');
  return {
    db: forTenant(request.tenant.id),
    tenant: request.tenant,
    user: request.session?.user ?? null,
    membership: request.membership,
    customer: request.customer,
    ip: request.ip,
    log: request.log,
  };
}
