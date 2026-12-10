import { z } from 'zod';
import { Heading } from './common.js';
import { defineSection } from './define.js';

export const blogListSection = defineSection({
  type: 'blog-list',
  label: 'Latest posts',
  description: 'Your newest blog posts, optionally from one category.',
  schema: z.object({
    heading: Heading.optional(),
    categoryId: z.uuid().optional(),
    limit: z.number().int().min(1).max(12).default(3),
  }),
  defaults: { heading: 'From the blog', limit: 3 },
  requiresFeature: 'blog',
});
