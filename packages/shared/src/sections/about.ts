import { z } from 'zod';
import { Button, Heading, ImageRef, RichText, richText } from './common.js';
import { defineSection } from './define.js';

export const aboutSection = defineSection({
  type: 'about',
  label: 'About',
  description: 'Text with an optional image. Also works for plain text pages such as Terms or Privacy.',
  schema: z.object({
    heading: Heading.optional(),
    body: RichText,
    image: ImageRef.optional(),
    imagePosition: z.enum(['left', 'right']).default('right'),
    cta: Button.optional(),
  }),
  defaults: { heading: 'About us', body: richText('Tell visitors who you are and what you do.') },
});
