// The section library (SITE-2). One definition per type; adding a type: see the checklist in
// docs/architecture/SITE-BUILDER.md#adding-a-new-section-type-checklist.
import { z } from 'zod';
import { aboutSection } from './about.js';
import { blogListSection } from './blog-list.js';
import { contactSection } from './contact.js';
import { ctaSection } from './cta.js';
import type { SectionDefinition } from './define.js';
import { faqSection } from './faq.js';
import { heroSection } from './hero.js';
import { portfolioSection } from './portfolio.js';
import { productGridSection } from './product-grid.js';
import { servicesSection } from './services.js';
import { teamSection } from './team.js';
import { testimonialsSection } from './testimonials.js';

export * from './common.js';
export { defineSection, type SectionDefinition } from './define.js';

export const SECTION_TYPES = [
  'hero',
  'about',
  'services',
  'portfolio',
  'team',
  'testimonials',
  'faq',
  'contact',
  'cta',
  'blog-list',
  'product-grid',
] as const;
export const SectionType = z.enum(SECTION_TYPES).meta({ id: 'SectionType' });
export type SectionType = z.infer<typeof SectionType>;

export const sectionRegistry = {
  hero: heroSection,
  about: aboutSection,
  services: servicesSection,
  portfolio: portfolioSection,
  team: teamSection,
  testimonials: testimonialsSection,
  faq: faqSection,
  contact: contactSection,
  cta: ctaSection,
  'blog-list': blogListSection,
  'product-grid': productGridSection,
} as const satisfies { [T in SectionType]: SectionDefinition<T> };

export function isSectionType(value: string): value is SectionType {
  return Object.hasOwn(sectionRegistry, value);
}

/** Validates (and fills defaults in) a section's data. */
export function parseSectionData(type: SectionType, data: unknown) {
  const schema: z.ZodType = sectionRegistry[type].schema;
  return schema.safeParse(data);
}

/** Every `mediaId` and `pageId` inside section data or a link, for ownership checks. */
export function collectReferences(value: unknown, refs = { mediaIds: new Set<string>(), pageIds: new Set<string>() }) {
  if (Array.isArray(value)) {
    for (const item of value) collectReferences(item, refs);
  } else if (value && typeof value === 'object') {
    for (const [key, v] of Object.entries(value)) {
      if (key === 'mediaId' && typeof v === 'string') refs.mediaIds.add(v);
      else if (key === 'pageId' && typeof v === 'string') refs.pageIds.add(v);
      else collectReferences(v, refs);
    }
  }
  return refs;
}
