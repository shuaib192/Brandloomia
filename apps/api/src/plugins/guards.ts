// Route preHandlers — docs/architecture/AUTH.md#authorization
//   app.patch('/sections/:id', { preHandler: [requirePermission('site.edit')] }, handler)
import type { FastifyRequest } from 'fastify';
import { AppError } from '../lib/errors.js';

export const STAFF_PERMISSIONS = [
  'site.edit',
  'site.publish',
  'content.manage',
  'products.manage',
  'orders.view',
  'orders.manage',
  'analytics.view',
] as const;
export type StaffPermission = (typeof STAFF_PERMISSIONS)[number];

/** Platform-user (dashboard) routes only exist on app.<root>; elsewhere they 404. */
export async function requireDashboardHost(request: FastifyRequest): Promise<void> {
  if (request.hostInfo.kind !== 'platform' || request.hostInfo.app !== 'dashboard') {
    throw new AppError('NOT_FOUND', 'Not found');
  }
}

export async function requireUser(request: FastifyRequest): Promise<void> {
  if (!request.session) throw new AppError('UNAUTHENTICATED', 'Log in to continue');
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

/** Owner-only actions: billing, gateways, domains, staff, deletion, export. */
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
