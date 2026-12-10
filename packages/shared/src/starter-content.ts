// TEN-2: the pages and sections onboarding creates for each template. Content is template-
// independent (SITE-BUILDER.md), so templates differ only in which sections they start with.
// Every `data` here must pass its section schema (tested in site.test.ts).
import { richText, type SectionType } from './sections/index.js';
import type { TemplateKey } from './site.js';

export interface StarterSection {
  type: SectionType;
  data: unknown;
}
export interface StarterPage {
  title: string;
  /** "" = home. */
  slug: string;
  sections: StarterSection[];
}

const contactPage = (): StarterPage => ({
  title: 'Contact',
  slug: 'contact',
  sections: [{ type: 'contact', data: { heading: 'Get in touch', showForm: true, showDetails: true } }],
});

const aboutPage = (name: string): StarterPage => ({
  title: 'About',
  slug: 'about',
  sections: [
    { type: 'about', data: { heading: `About ${name}`, body: richText(`Tell visitors the story of ${name}.`) } },
    { type: 'team', data: { heading: 'Meet the team', limit: 8 } },
  ],
});

/** Pages in creation order; the first is the home page. Plan limits may cut the list short. */
export function starterPages(template: TemplateKey, businessName: string): StarterPage[] {
  const hero: StarterSection = { type: 'hero', data: { variant: 'static', slides: [{ heading: `Welcome to ${businessName}` }] } };
  const cta: StarterSection = {
    type: 'cta',
    data: { heading: 'Ready to work with us?', button: { label: 'Contact us', href: { kind: 'url', url: 'mailto:hello@example.com' } } },
  };
  switch (template) {
    case 'classic':
      return [
        {
          title: 'Home',
          slug: '',
          sections: [
            hero,
            { type: 'about', data: { heading: 'Who we are', body: richText(`${businessName} helps customers every day.`) } },
            { type: 'services', data: { heading: 'What we do', source: 'records', limit: 6 } },
            { type: 'testimonials', data: { heading: 'What our customers say', layout: 'grid', limit: 6 } },
            cta,
          ],
        },
        aboutPage(businessName),
        contactPage(),
      ];
    case 'storefront':
      return [
        {
          title: 'Home',
          slug: '',
          sections: [
            hero,
            { type: 'product-grid', data: { heading: 'Featured products', source: 'featured', limit: 8 } },
            { type: 'testimonials', data: { heading: 'Happy customers', layout: 'carousel', limit: 6 } },
            { type: 'faq', data: { heading: 'Questions', limit: 10 } },
          ],
        },
        aboutPage(businessName),
        contactPage(),
      ];
    case 'creative':
      return [
        {
          title: 'Home',
          slug: '',
          sections: [
            hero,
            { type: 'portfolio', data: { heading: 'Selected work', limit: 9 } },
            { type: 'services', data: { heading: 'Services', source: 'records', limit: 6 } },
            cta,
          ],
        },
        aboutPage(businessName),
        contactPage(),
      ];
  }
}
