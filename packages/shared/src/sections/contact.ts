import { z } from 'zod';
import { Heading, ShortText } from './common.js';
import { defineSection } from './define.js';

export const contactSection = defineSection({
  type: 'contact',
  label: 'Contact',
  description: 'Contact form (emails you), map and your contact details from site settings.',
  schema: z.object({
    heading: Heading.optional(),
    intro: ShortText.optional(),
    showForm: z.boolean().default(true),
    showDetails: z.boolean().default(true),
    /** Address or place name for the map embed; no map when empty. */
    mapQuery: z.string().trim().max(200).optional(),
  }),
  defaults: { heading: 'Get in touch', showForm: true, showDetails: true },
});
