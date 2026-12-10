import { z } from 'zod';
import { Button, Heading, ShortText } from './common.js';
import { defineSection } from './define.js';

export const ctaSection = defineSection({
  type: 'cta',
  label: 'Call to action',
  description: 'A heading and one button.',
  schema: z.object({
    heading: Heading.min(1),
    text: ShortText.optional(),
    button: Button,
  }),
  defaults: {
    heading: 'Ready to get started?',
    button: { label: 'Contact us', href: { kind: 'url', url: 'mailto:hello@example.com' } },
  },
});
