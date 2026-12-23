import { z } from 'zod';
import { RESERVED_SLUGS } from './constants/reserved-slugs.js';

// TEN-1: lowercase, 3–40 chars, letters/digits/hyphens, no leading/trailing hyphen, not reserved.
export const SLUG_PATTERN = /^[a-z0-9](?:[a-z0-9-]{1,38}[a-z0-9])$/;

export const TenantSlug = z
  .string()
  .trim()
  .toLowerCase()
  .regex(SLUG_PATTERN, '3–40 characters: lowercase letters, numbers and hyphens; must start and end with a letter or number')
  .refine((slug) => !slug.includes('--'), 'Cannot contain two hyphens in a row')
  .refine((slug) => !RESERVED_SLUGS.has(slug), 'This address is reserved')
  .meta({ description: 'Subdomain: {slug}.brandloomia.com' });

export const TenantName = z.string().trim().min(2).max(80);

export const CreateTenantInput = z.object({ name: TenantName, slug: TenantSlug });
export type CreateTenantInput = z.infer<typeof CreateTenantInput>;

/** TEN-3: the web address, chosen again. The old one redirects for 90 days. */
export const RenameSlugInput = z.object({ slug: TenantSlug }).meta({ id: 'RenameSlugInput' });
export type RenameSlugInput = z.infer<typeof RenameSlugInput>;
export const RenameSlugResponse = z.object({ slug: z.string() }).meta({ id: 'RenameSlugResponse' });
export type RenameSlugResponse = z.infer<typeof RenameSlugResponse>;

export const SlugAvailability = z
  .object({ slug: z.string(), available: z.boolean(), reason: z.enum(['invalid', 'reserved', 'taken']).optional() })
  .meta({ id: 'SlugAvailability' });
export type SlugAvailability = z.infer<typeof SlugAvailability>;
