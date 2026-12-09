// Route preHandlers — docs/architecture/AUTH.md#authorization
//   app.patch('/sections/:id', { preHandler: [requirePermission('site.edit')] }, handler)
import type { StaffPermission } from '@brandloomia/shared';
import type { FastifyRequest } from 'fastify';
import { AppError } from '../lib/errors.js';

export { STAFF_PERMISSIONS, type StaffPermission } from '@brandloomia/shared';

/** Platform-user (dashboard) routes only exist on app.<root>; elsewhere they 404. */
export async function requireDashboardHost(request: FastifyRequest): Promise<void> {
  if (request.hostInfo.kind !== 'platform' || request.hostInfo.app !== 'dashboard') {
    throw new AppError('NOT_FOUND', 'Not found');
  }
}

export async function requireUser(request: FastifyRequest): Promise<void> {
  if (!request.session) throw new AppError('UNAUTHENTICATED', 'Log in to continue');
}

/**
 * ADM-1: an admin viewing as the owner can't change the password or email, pay, or see or
 * change the payout account. Put this after requireUser on those routes.
 */
export async function forbidImpersonation(request: FastifyRequest): Promise<void> {
  if (request.session?.impersonatedBy) {
    throw new AppError('FORBIDDEN', 'Not available while viewing as this user');
  }
}

/** Admin API routes only exist on admin.<root>; elsewhere they 404. */
export async function requireAdminHost(request: FastifyRequest): Promise<void> {
  if (request.hostInfo.kind !== 'platform' || request.hostInfo.app !== 'admin') {
    throw new AppError('NOT_FOUND', 'Not found');
  }
}

/** AUTH-7 `platform_admin`: a logged-in, active admin (AUTH-6). */
export async function requireAdmin(request: FastifyRequest): Promise<void> {
  await requireAdminHost(request);
  if (!request.adminSession) throw new AppError('UNAUTHENTICATED', 'Log in to continue');
}

/** Storefront routes: a tenant site whose tenant resolved and is active; 404 otherwise. */
export async function requireTenantSite(request: FastifyRequest): Promise<void> {
  if (request.hostInfo.kind === 'platform' || !request.tenant) throw new AppError('NOT_FOUND', 'Not found');
}

/** A logged-in customer of this tenant site (AUTH-8). */
export async function requireCustomer(request: FastifyRequest): Promise<void> {
  await requireTenantSite(request);
  if (!request.customer) throw new AppError('UNAUTHENTICATED', 'Log in to continue');
}

/** Tenant from Host (public sites) or the session's active tenant (dashboard). 404 if none. */
export async function requireTenant(request: FastifyRequest): Promise<void> {
  if (!request.tenant) throw new AppError('NOT_FOUND', 'Not found');
}

/** Dashboard routes: logged in, with an active tenant they belong to. */
export async function requireMember(request: FastifyRequest): Promise<void> {
  await requireUser(request);
  if (!request.tenant || !request.membership) throw new AppError('NOT_FOUND', 'Not found');
}

/** Owner-only actions: billing, payout account, refunds, domains, staff, deletion, export. */
export async function requireOwner(request: FastifyRequest): Promise<void> {
  await requireMember(request);
  if (request.membership?.role !== 'owner') throw new AppError('FORBIDDEN', 'Only the owner can do this');
}

/** Owners pass every permission check; staff need the permission in TenantMember.permissions. */
export function requirePermission(permission: StaffPermission) {
  return async function checkPermission(request: FastifyRequest): Promise<void> {
    await requireMember(request);
    const m = request.membership!;
    if (m.role !== 'owner' && !m.permissions.includes(permission)) {
      throw new AppError('FORBIDDEN', 'You do not have permission to do this');
    }
  };
}
