import { z } from 'zod';
import { Heading, ShortText } from './common.js';
import { defineSection } from './define.js';

export const teamSection = defineSection({
  type: 'team',
  label: 'Team',
  description: 'People from your Team list.',
  schema: z.object({
    heading: Heading.optional(),
    intro: ShortText.optional(),
    limit: z.number().int().min(1).max(24).default(8),
  }),
  defaults: { heading: 'Meet the team', limit: 8 },
});
