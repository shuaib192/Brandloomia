import { z } from 'zod';
import { Email, Password } from './auth.js';

// Platform admins (AUTH-6) and impersonation (ADM-1). docs/architecture/AUTH.md

export const AdminLoginInput = z
  .object({ email: Email, password: z.string().min(1).max(128) })
  .meta({ id: 'AdminLoginInput' });
export type AdminLoginInput = z.infer<typeof AdminLoginInput>;

export const AdminMeResponse = z
  .object({ admin: z.object({ id: z.uuid(), email: z.string(), name: z.string() }) })
  .meta({ id: 'AdminMeResponse' });
export type AdminMeResponse = z.infer<typeof AdminMeResponse>;

export const CreateAdminInput = z
  .object({ email: Email, name: z.string().trim().min(1).max(100), password: Password })
  .meta({ id: 'CreateAdminInput' });
export type CreateAdminInput = z.infer<typeof CreateAdminInput>;

export const AdminSummary = z
  .object({
    id: z.uuid(),
    email: z.string(),
    name: z.string(),
    isActive: z.boolean(),
    lastLoginAt: z.iso.datetime().nullable(),
    createdAt: z.iso.datetime(),
  })
  .meta({ id: 'AdminSummary' });
export type AdminSummary = z.infer<typeof AdminSummary>;

export const AdminListResponse = z.object({ items: z.array(AdminSummary) }).meta({ id: 'AdminListResponse' });

export const UpdateAdminInput = z.object({ isActive: z.boolean() }).meta({ id: 'UpdateAdminInput' });

export const ImpersonateInput = z
  .object({ reason: z.string().trim().min(10, 'Give a reason of at least 10 characters').max(500) })
  .meta({ id: 'ImpersonateInput' });
export type ImpersonateInput = z.infer<typeof ImpersonateInput>;

export const ImpersonationStartResponse = z
  .object({
    /** Dashboard URL that exchanges the one-time token for a 30-minute session. */
    url: z.url(),
    /** The one-time link stops working at this time (2 minutes). */
    expiresAt: z.iso.datetime(),
  })
  .meta({ id: 'ImpersonationStartResponse' });
export type ImpersonationStartResponse = z.infer<typeof ImpersonationStartResponse>;

/** An admin sets a new password for another admin (admins have no emailed reset). */
export const SetAdminPasswordInput = z.object({ newPassword: Password }).meta({ id: 'SetAdminPasswordInput' });
export type SetAdminPasswordInput = z.infer<typeof SetAdminPasswordInput>;
