import { z } from 'zod';
import { Button, Heading, ImageRef, ShortText } from './common.js';
import { defineSection } from './define.js';

export const heroSection = defineSection({
  type: 'hero',
  label: 'Hero',
  description: 'Big banner at the top of a page: one slide, or a slider of up to 5.',
  schema: z.object({
    variant: z.enum(['static', 'slider']).default('static'),
    slides: z
      .array(
        z.object({
          heading: Heading.min(1),
          subheading: ShortText.optional(),
          image: ImageRef.optional(),
          cta: Button.optional(),
        }),
      )
      .min(1)
      .max(5),
  }),
  defaults: { variant: 'static', slides: [{ heading: 'Welcome to our business' }] },
});
