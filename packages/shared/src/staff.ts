import { z } from 'zod';
import { Email, Password } from './auth.js';

// Tenant staff and invitations (AUTH-9). docs/architecture/AUTH.md#tenant-staff-permissions
// Owner-only actions (billing, payout account, refunds, domains, staff, deletion, export) are
// never grantable, so they aren't permissions.
export const STAFF_PERMISSIONS = [
  'site.edit',
  'site.publish',
  'content.manage',
  'products.manage',
  'orders.view',
  'orders.manage',
  'analytics.view',
] as const;
export const StaffPermission = z.enum(STAFF_PERMISSIONS);
export type StaffPermission = z.infer<typeof StaffPermission>;

const Permissions = z
  .array(StaffPermission)
  .max(STAFF_PERMISSIONS.length)
  .transform((p) => [...new Set(p)].sort());

export const InviteStaffInput = z
  .object({ email: Email, permissions: Permissions })
  .meta({ id: 'InviteStaffInput' });
export type InviteStaffInput = z.infer<typeof InviteStaffInput>;

export const StaffInvitationSummary = z
  .object({
    id: z.uuid(),
    email: z.string(),
    permissions: z.array(z.string()),
    expiresAt: z.iso.datetime(),
    createdAt: z.iso.datetime(),
  })
  .meta({ id: 'StaffInvitationSummary' });
export type StaffInvitationSummary = z.infer<typeof StaffInvitationSummary>;

export const StaffInvitationList = z
  .object({ items: z.array(StaffInvitationSummary) })
  .meta({ id: 'StaffInvitationList' });

export const InvitationPreviewResponse = z
  .object({
    tenantName: z.string(),
    email: z.string(),
    permissions: z.array(z.string()),
    /** true → the invitee logs in first; false → they set a name and password to accept. */
    accountExists: z.boolean(),
    expiresAt: z.iso.datetime(),
  })
  .meta({ id: 'InvitationPreviewResponse' });
export type InvitationPreviewResponse = z.infer<typeof InvitationPreviewResponse>;

export const AcceptInvitationInput = z
  .object({
    token: z.string().min(20).max(200),
    // Only for invitees without an account yet.
    name: z.string().trim().min(1).max(100).optional(),
    password: Password.optional(),
  })
  .meta({ id: 'AcceptInvitationInput' });
export type AcceptInvitationInput = z.infer<typeof AcceptInvitationInput>;

export const StaffMember = z
  .object({
    userId: z.uuid(),
    email: z.string(),
    name: z.string().nullable(),
    role: z.enum(['owner', 'staff']),
    permissions: z.array(z.string()),
    joinedAt: z.iso.datetime(),
  })
  .meta({ id: 'StaffMember' });
export type StaffMember = z.infer<typeof StaffMember>;

export const StaffList = z.object({ items: z.array(StaffMember) }).meta({ id: 'StaffList' });

export const UpdateStaffInput = z.object({ permissions: Permissions }).meta({ id: 'UpdateStaffInput' });
export type UpdateStaffInput = z.infer<typeof UpdateStaffInput>;
