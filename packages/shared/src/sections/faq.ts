import { z } from 'zod';
import { Heading, ShortText } from './common.js';
import { defineSection } from './define.js';

export const faqSection = defineSection({
  type: 'faq',
  label: 'FAQ',
  description: 'Questions and answers from your FAQ list.',
  schema: z.object({
    heading: Heading.optional(),
    intro: ShortText.optional(),
    limit: z.number().int().min(1).max(50).default(10),
  }),
  defaults: { heading: 'Frequently asked questions', limit: 10 },
});
