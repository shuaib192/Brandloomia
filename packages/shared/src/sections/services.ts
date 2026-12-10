import { z } from 'zod';
import { Heading, ImageRef, ShortText } from './common.js';
import { defineSection } from './define.js';

export const servicesSection = defineSection({
  type: 'services',
  label: 'Services',
  description: 'Your services, from the Services list or typed in here.',
  schema: z
    .object({
      heading: Heading.optional(),
      intro: ShortText.optional(),
      source: z.enum(['records', 'inline']).default('records'),
      limit: z.number().int().min(1).max(24).default(6),
      items: z
        .array(z.object({ title: Heading.min(1), description: ShortText.optional(), image: ImageRef.optional() }))
        .max(24)
        .default([]),
    })
    .refine((s) => s.source !== 'inline' || s.items.length > 0, { message: 'Add at least one service', path: ['items'] }),
  defaults: { heading: 'What we do', source: 'records', limit: 6, items: [] },
});
