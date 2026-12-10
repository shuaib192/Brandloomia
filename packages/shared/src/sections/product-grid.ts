import { z } from 'zod';
import { Heading } from './common.js';
import { defineSection } from './define.js';

export const productGridSection = defineSection({
  type: 'product-grid',
  label: 'Products',
  description: 'Featured, newest or one category of products.',
  schema: z
    .object({
      heading: Heading.optional(),
      source: z.enum(['featured', 'latest', 'category']).default('featured'),
      categoryId: z.uuid().optional(),
      limit: z.number().int().min(1).max(24).default(8),
    })
    .refine((s) => s.source !== 'category' || s.categoryId, { message: 'Choose a category', path: ['categoryId'] }),
  defaults: { heading: 'Shop our products', source: 'featured', limit: 8 },
  requiresFeature: 'ecommerce',
});
