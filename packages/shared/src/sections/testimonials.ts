import { z } from 'zod';
import { Heading } from './common.js';
import { defineSection } from './define.js';

export const testimonialsSection = defineSection({
  type: 'testimonials',
  label: 'Testimonials',
  description: 'What customers say, from your Testimonials list.',
  schema: z.object({
    heading: Heading.optional(),
    layout: z.enum(['grid', 'carousel']).default('grid'),
    limit: z.number().int().min(1).max(24).default(6),
  }),
  defaults: { heading: 'What our customers say', layout: 'grid', limit: 6 },
});
