import { z } from 'zod';
import { CreateTenantInput } from './tenants.js';

// Shared by the API (validation) and the dashboard forms (React Hook Form + Zod).
// docs/architecture/AUTH.md

export const Email = z
  .email()
  .max(254)
  .transform((e) => e.trim().toLowerCase());

// Min 8 (AUTH.md); max 128 caps hashing cost. Common-password check runs server-side.
export const Password = z.string().min(8, 'Use at least 8 characters').max(128);

export const SignupInput = z
  .object({
    email: Email,
    password: Password,
    name: z.string().trim().min(1).max(100).optional(),
    // TEN-1: the tenant is created as part of signup.
    tenant: CreateTenantInput,
  })
  .meta({ id: 'SignupInput' });
export type SignupInput = z.infer<typeof SignupInput>;

export const LoginInput = z.object({ email: Email, password: z.string().min(1).max(128) }).meta({ id: 'LoginInput' });
export type LoginInput = z.infer<typeof LoginInput>;

export const TokenInput = z.object({ token: z.string().min(20).max(200) });

export const PasswordResetRequestInput = z.object({ email: Email });
export const PasswordResetConfirmInput = z.object({ token: z.string().min(20).max(200), password: Password });
export const PasswordChangeInput = z.object({ currentPassword: z.string().min(1).max(128), newPassword: Password });
export const SwitchTenantInput = z.object({ tenantId: z.uuid() });

export const MeResponse = z
  .object({
    user: z.object({
      id: z.uuid(),
      email: z.string(),
      name: z.string().nullable(),
      emailVerified: z.boolean(),
    }),
    activeTenantId: z.uuid().nullable(),
    tenants: z.array(
      z.object({ id: z.uuid(), slug: z.string(), name: z.string(), role: z.enum(['owner', 'staff']) }),
    ),
    impersonated: z.boolean(),
  })
  .meta({ id: 'MeResponse' });
export type MeResponse = z.infer<typeof MeResponse>;

export const MessageResponse = z.object({ message: z.string() }).meta({ id: 'MessageResponse' });

export const UpdateProfileInput = z
  .object({ name: z.string().trim().min(1).max(100).nullable() })
  .meta({ id: 'UpdateProfileInput' });
export type UpdateProfileInput = z.infer<typeof UpdateProfileInput>;

/** Email change: confirmed by a link sent to the new address; needs the current password. */
export const EmailChangeInput = z
  .object({ newEmail: Email, currentPassword: z.string().min(1).max(128) })
  .meta({ id: 'EmailChangeInput' });
export type EmailChangeInput = z.infer<typeof EmailChangeInput>;
