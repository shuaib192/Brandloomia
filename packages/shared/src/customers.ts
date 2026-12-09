import { z } from 'zod';
import { Email, Password } from './auth.js';

// End-customer accounts on tenant sites (AUTH-8). docs/architecture/AUTH.md#end-customers

const Name = z.string().trim().min(1).max(100);
const Phone = z
  .string()
  .trim()
  .regex(/^\+?[0-9 ()-]{7,20}$/, 'Enter a valid phone number');

export const CustomerSignupInput = z
  .object({
    email: Email,
    password: Password,
    name: Name.optional(),
    phone: Phone.optional(),
    acceptsMarketing: z.boolean().default(false),
  })
  .meta({ id: 'CustomerSignupInput' });
export type CustomerSignupInput = z.infer<typeof CustomerSignupInput>;

export const CustomerLoginInput = z
  .object({ email: Email, password: z.string().min(1).max(128) })
  .meta({ id: 'CustomerLoginInput' });
export type CustomerLoginInput = z.infer<typeof CustomerLoginInput>;

export const CustomerProfileUpdate = z
  .object({ name: Name.nullable(), phone: Phone.nullable(), acceptsMarketing: z.boolean() })
  .partial()
  .meta({ id: 'CustomerProfileUpdate' });
export type CustomerProfileUpdate = z.infer<typeof CustomerProfileUpdate>;

export const CustomerMeResponse = z
  .object({
    customer: z.object({
      id: z.uuid(),
      email: z.string(),
      name: z.string().nullable(),
      phone: z.string().nullable(),
      emailVerified: z.boolean(),
      acceptsMarketing: z.boolean(),
    }),
  })
  .meta({ id: 'CustomerMeResponse' });
export type CustomerMeResponse = z.infer<typeof CustomerMeResponse>;
