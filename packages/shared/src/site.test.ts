import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import {
  collectReferences,
  Link,
  PageSlug,
  parseSectionData,
  RichText,
  SECTION_TYPES,
  sectionRegistry,
  SiteTheme,
  UpdateMenuInput,
} from './index.js';
import { TEMPLATE_KEYS } from './site.js';
import { starterPages } from './starter-content.js';

describe('section library (SITE-2)', () => {
  it.each(SECTION_TYPES)('%s: defaults pass the schema', (type) => {
    expect(parseSectionData(type, sectionRegistry[type].defaults).success).toBe(true);
  });

  it('registry keys match the definitions', () => {
    for (const type of SECTION_TYPES) expect(sectionRegistry[type].type).toBe(type);
  });

  it.each(TEMPLATE_KEYS)('%s starter content is valid and starts with the home page', (template) => {
    const pages = starterPages(template, 'Ada Bakery');
    expect(pages[0]?.slug).toBe('');
    for (const page of pages) {
      if (page.slug) expect(PageSlug.safeParse(page.slug).success).toBe(true);
      for (const s of page.sections) expect(parseSectionData(s.type, s.data).error).toBeUndefined();
    }
  });

  it('enforces cross-field rules', () => {
    expect(parseSectionData('services', { source: 'inline', items: [] }).success).toBe(false);
    expect(parseSectionData('product-grid', { source: 'category' }).success).toBe(false);
    expect(parseSectionData('hero', { slides: [] }).success).toBe(false);
  });

  it('requires alt text on images', () => {
    const image = { mediaId: crypto.randomUUID(), alt: '' };
    expect(parseSectionData('hero', { slides: [{ heading: 'Hi', image }] }).success).toBe(false);
  });
});

describe('links (SITE-BUILDER.md#links-inside-sections)', () => {
  it.each(['https://example.com', 'mailto:a@b.co', 'tel:+2348000000000'])('accepts %s', (url) => {
    expect(Link.safeParse({ kind: 'url', url }).success).toBe(true);
  });
  it.each(['javascript:alert(1)', 'http://example.com', 'data:text/html,hi', '//evil.com', 'nope'])('rejects %s', (url) => {
    expect(Link.safeParse({ kind: 'url', url }).success).toBe(false);
  });
});

describe('rich text allow-list', () => {
  const doc = (content: unknown[]) => ({ type: 'doc', content });
  it('accepts paragraphs, headings, lists, quotes and safe links', () => {
    const ok = doc([
      { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'Title' }] },
      { type: 'paragraph', content: [{ type: 'text', text: 'Hi', marks: [{ type: 'bold' }, { type: 'link', attrs: { href: 'https://x.co' } }] }] },
      { type: 'bulletList', content: [{ type: 'listItem', content: [{ type: 'paragraph' }] }] },
      { type: 'blockquote', content: [{ type: 'paragraph' }] },
    ]);
    expect(RichText.safeParse(ok).success).toBe(true);
  });
  it('rejects unknown nodes, h1 and unsafe links', () => {
    expect(RichText.safeParse(doc([{ type: 'iframe' }])).success).toBe(false);
    expect(RichText.safeParse(doc([{ type: 'heading', attrs: { level: 1 } }])).success).toBe(false);
    const js = { type: 'text', text: 'x', marks: [{ type: 'link', attrs: { href: 'javascript:alert(1)' } }] };
    expect(RichText.safeParse(doc([{ type: 'paragraph', content: [js] }])).success).toBe(false);
  });
  it('strips unknown attributes', () => {
    const parsed = RichText.parse(doc([{ type: 'paragraph', attrs: { style: 'x' }, content: [{ type: 'text', text: 'a', onclick: 'x' }] }]));
    expect(JSON.stringify(parsed)).not.toMatch(/style|onclick/);
  });
});

describe('site schemas', () => {
  it('fills theme defaults and normalises colours', () => {
    expect(SiteTheme.parse({ primaryColor: '#abcdef' })).toMatchObject({ primaryColor: '#ABCDEF', bodyFont: 'Inter' });
    expect(SiteTheme.safeParse({ headingFont: 'Comic Sans' }).success).toBe(false);
  });
  it('page slugs: single segment, not reserved', () => {
    expect(PageSlug.parse('Our-Story')).toBe('our-story');
    for (const bad of ['cart', 'checkout', 'a/b', 'a--b', '-a', '']) expect(PageSlug.safeParse(bad).success).toBe(false);
  });
  it('menus allow one level of nesting and cap the total', () => {
    const link = { kind: 'url', url: 'https://x.co' };
    const many = Array.from({ length: 10 }, () => ({ label: 'x', link, children: Array.from({ length: 4 }, () => ({ label: 'y', link })) }));
    expect(UpdateMenuInput.safeParse({ items: many }).success).toBe(false);
    const nested = [{ label: 'a', link, children: [{ label: 'b', link, children: [{ label: 'c', link }] }] }];
    expect(JSON.stringify(UpdateMenuInput.parse({ items: nested }))).not.toContain('"c"');
  });
  it('collects media and page references', () => {
    const m = crypto.randomUUID();
    const p = crypto.randomUUID();
    const refs = collectReferences({ slides: [{ image: { mediaId: m, alt: 'a' }, cta: { label: 'x', href: { kind: 'page', pageId: p } } }] });
    expect([...refs.mediaIds]).toEqual([m]);
    expect([...refs.pageIds]).toEqual([p]);
  });
});

describe('jobId (BullMQ custom ids)', () => {
  it('never contains a colon', async () => {
    const { jobId } = await import('./jobs.js');
    expect(jobId('membership', 'a:b', 'x@y.co')).toBe('membership_a-b_x@y.co');
  });
});

describe('patchOf / patchShape', () => {
  it("doesn't re-apply create defaults to a PATCH body", async () => {
    const { patchOf } = await import('./patch.js');
    const { UpdatePlanInput } = await import('./plans.js');
    const { UpdatePostInput } = await import('./content.js');
    const create = z.object({ a: z.string(), b: z.boolean().default(true), c: z.string().nullable().default(null) });
    expect(patchOf(create).parse({ a: 'x' })).toEqual({ a: 'x' });
    expect(patchOf(create).safeParse({}).success).toBe(false);
    expect(UpdatePlanInput.parse({ name: 'Pro' })).toEqual({ name: 'Pro' });
    expect(UpdatePostInput.parse({ title: 'T' })).toEqual({ title: 'T' });
  });
});

describe('money', () => {
  it('formats minor units exactly', async () => {
    const { formatMinor } = await import('./money.js');
    expect(formatMinor(2_500_000, 'NGN')).toBe('₦25,000.00');
    expect(formatMinor(5, 'NGN')).toBe('₦0.05');
    expect(formatMinor(1999, 'USD', 'en-US')).toBe('$19.99');
    expect(formatMinor(500, 'JPY', 'en-US')).toBe('¥500');
  });
});
