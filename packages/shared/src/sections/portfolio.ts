import { z } from 'zod';
import { Heading, ShortText } from './common.js';
import { defineSection } from './define.js';

export const portfolioSection = defineSection({
  type: 'portfolio',
  label: 'Portfolio',
  description: 'Work samples from your Portfolio, optionally from one category.',
  schema: z.object({
    heading: Heading.optional(),
    intro: ShortText.optional(),
    categoryId: z.uuid().optional(),
    limit: z.number().int().min(1).max(24).default(9),
  }),
  defaults: { heading: 'Our work', limit: 9 },
});
