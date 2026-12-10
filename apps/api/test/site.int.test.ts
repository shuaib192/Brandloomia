// Site builder: site/theme, onboarding (TEN-2), pages, sections, menus (SITE-1..6), staff
// permissions and tenant isolation (MULTI-TENANCY.md §4). docs/architecture/SITE-BUILDER.md
import { randomUUID } from 'node:crypto';
import { withTenantTransaction } from '@brandloomia/db';
import {
  ErrorResponse,
  type MenuResponse,
  type MeResponse,
  type PageDetail,
  type PageSummary,
  type SectionResponse,
  type SiteResponse,
} from '@brandloomia/shared';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildTestApp, member, sessionCookie, user } from './helpers/app.js';
import { client, GOOD_PASSWORD, uniqueEmail, uniqueSlug } from './helpers/auth.js';
import { givePlan, type PlanShape } from './helpers/plans.js';

let app: FastifyInstance;
beforeAll(async () => {
  app = await buildTestApp();
});
afterAll(() => app.close());

const errorOf = (res: { json: () => unknown }) => ErrorResponse.parse(res.json()).error;

const FULL_PLAN: PlanShape = {
  features: { ecommerce: true, blog: true },
  limits: { pages: 10 },
};

async function owner(plan: PlanShape | null = FULL_PLAN, name = 'Ada Bakery') {
  const c = client(app);
  const res = await c.post('/auth/signup', { email: uniqueEmail(), password: GOOD_PASSWORD, tenant: { name, slug: uniqueSlug() } });
  expect(res.statusCode).toBe(201);
  const tenantId = res.json<MeResponse>().activeTenantId!;
  if (plan) await givePlan(tenantId, plan);
  return { c, tenantId };
}

async function staffOf(tenantId: string, permissions: string[]) {
  const u = await user();
  await member(u.id, tenantId, 'staff', permissions);
  const c = client(app);
  c.setCookie(await sessionCookie(u.id, tenantId));
  return c;
}

async function image(tenantId: string): Promise<string> {
  const id = randomUUID();
  await withTenantTransaction(tenantId, (tx) =>
    tx.mediaAsset.create({
      data: { id, tenantId, kind: 'image', status: 'ready', storageKey: `t/${tenantId}/img/${id}/original.png`, originalFilename: 'a.png', mime: 'image/png' },
    }),
  );
  return id;
}

async function newPage(c: ReturnType<typeof client>, title: string, extra: Record<string, unknown> = {}) {
  const res = await c.post('/pages', { title, ...extra });
  expect(res.statusCode).toBe(201);
  return res.json<PageSummary>();
}

describe('onboarding (TEN-2)', () => {
  it('sets template and brand, creates starter pages, and only runs once', async () => {
    const o = await owner();
    const logo = await image(o.tenantId);
    const res = await o.c.post('/onboarding', { templateKey: 'storefront', primaryColor: '#ff6600', logo: { mediaId: logo, alt: 'Ada logo' } });
    expect(res.statusCode).toBe(200);
    expect(res.json<SiteResponse>()).toMatchObject({
      templateKey: 'storefront',
      onboardingCompleted: true,
      theme: { primaryColor: '#FF6600', logo: { mediaId: logo } },
    });

    const pages = (await o.c.get('/pages')).json<{ items: PageSummary[] }>().items;
    expect(pages.map((p) => p.slug)).toEqual(['', 'about', 'contact']);
    const home = (await o.c.get(`/pages/${pages[0]!.id}`)).json<PageDetail>();
    expect(home.sections.map((s) => s.type)).toEqual(['hero', 'product-grid', 'testimonials', 'faq']);
    expect(home.sections[0]!.data).toMatchObject({ slides: [{ heading: 'Welcome to Ada Bakery' }] });

    expect(errorOf(await o.c.post('/onboarding', { templateKey: 'classic' })).code).toBe('CONFLICT');
  });

  it('stays within the plan: page limit and section features', async () => {
    const o = await owner({ features: { ecommerce: false }, limits: { pages: 2 } });
    expect((await o.c.post('/onboarding', { templateKey: 'storefront' })).statusCode).toBe(200);
    const pages = (await o.c.get('/pages')).json<{ items: PageSummary[] }>().items;
    expect(pages.map((p) => p.slug)).toEqual(['', 'about']);
    const home = (await o.c.get(`/pages/${pages[0]!.id}`)).json<PageDetail>();
    expect(home.sections.map((s) => s.type)).not.toContain('product-grid');
  });

  it('is owner-only and rejects a logo from nowhere', async () => {
    const o = await owner();
    const staff = await staffOf(o.tenantId, ['site.edit']);
    expect((await staff.post('/onboarding', { templateKey: 'classic' })).statusCode).toBe(403);
    const res = await o.c.post('/onboarding', { templateKey: 'classic', logo: { mediaId: randomUUID(), alt: 'x' } });
    expect(errorOf(res).code).toBe('VALIDATION_FAILED');
  });
});

describe('site and theme (SITE-1, SITE-4)', () => {
  it('switching template keeps the content', async () => {
    const o = await owner();
    await o.c.post('/onboarding', { templateKey: 'classic' });
    const before = (await o.c.get('/pages')).json<{ items: PageSummary[] }>().items;
    const res = await o.c.patch('/site', { templateKey: 'creative', theme: { headingFont: 'Lora' } });
    expect(res.json<SiteResponse>()).toMatchObject({ templateKey: 'creative', theme: { headingFont: 'Lora', bodyFont: 'Inter' } });
    expect((await o.c.get('/pages')).json<{ items: PageSummary[] }>().items.map((p) => p.id)).toEqual(before.map((p) => p.id));
  });

  it('validates theme and settings', async () => {
    const o = await owner();
    expect((await o.c.patch('/site', { templateKey: 'classic-business' })).statusCode).toBe(400);
    expect((await o.c.patch('/site', { theme: { primaryColor: 'red' } })).statusCode).toBe(400);
    expect((await o.c.patch('/site', { settings: { socials: { facebook: 'javascript:alert(1)' } } })).statusCode).toBe(400);
    expect((await o.c.patch('/site', {})).statusCode).toBe(400);
    const ok = await o.c.patch('/site', { settings: { contact: { email: 'hi@ada.test' }, socials: { instagram: 'https://instagram.com/ada' } } });
    expect(ok.json<SiteResponse>().settings).toMatchObject({ contact: { email: 'hi@ada.test' } });
  });
});

describe('pages (SITE-5, SITE-6)', () => {
  it('creates pages with addresses made from titles, unique per site', async () => {
    const o = await owner();
    expect((await newPage(o.c, 'Our Story!')).slug).toBe('our-story');
    expect((await newPage(o.c, 'Our story')).slug).toBe('our-story-2');
    expect((await newPage(o.c, 'Cart')).slug).toBe('page'); // reserved word → generic
    expect(errorOf(await o.c.post('/pages', { title: 'X', slug: 'our-story' })).code).toBe('CONFLICT');
    expect((await o.c.post('/pages', { title: 'X', slug: 'checkout' })).statusCode).toBe(400);
  });

  it('enforces the pages plan limit', async () => {
    const o = await owner({ limits: { pages: 1 } });
    await newPage(o.c, 'One');
    const res = await o.c.post('/pages', { title: 'Two' });
    expect(res.statusCode).toBe(403);
    expect(errorOf(res)).toMatchObject({ code: 'PLAN_LIMIT_REACHED', details: { limit: 'pages', max: 1 } });
  });

  it('protects the home page', async () => {
    const o = await owner();
    const home = await newPage(o.c, 'Home', { isHome: true });
    expect(home).toMatchObject({ slug: '', isHome: true });
    expect(errorOf(await o.c.post('/pages', { title: 'Home 2', isHome: true })).code).toBe('CONFLICT');
    expect((await o.c.patch(`/pages/${home.id}`, { slug: 'home' })).statusCode).toBe(422);
    expect((await o.c.delete(`/pages/${home.id}`)).statusCode).toBe(422);
    expect((await o.c.patch(`/pages/${home.id}`, { title: 'Welcome', seo: { title: 'Ada', description: 'Fresh bread' } })).json<PageSummary>()).toMatchObject({
      title: 'Welcome',
      seo: { title: 'Ada', noindex: false },
    });
  });

  it('reorders, paginates and closes gaps on delete', async () => {
    const o = await owner();
    const [a, b, c] = [await newPage(o.c, 'A'), await newPage(o.c, 'B'), await newPage(o.c, 'C')];
    expect((await o.c.put('/pages/order', { ids: [a.id, b.id] })).statusCode).toBe(400);
    const reordered = await o.c.put('/pages/order', { ids: [c.id, a.id, b.id] });
    expect(reordered.json<{ items: PageSummary[] }>().items.map((p) => [p.title, p.position])).toEqual([
      ['C', 0],
      ['A', 1],
      ['B', 2],
    ]);

    const first = (await o.c.get('/pages?limit=2')).json<{ items: PageSummary[]; nextCursor: string | null }>();
    expect(first.items.map((p) => p.title)).toEqual(['C', 'A']);
    const second = (await o.c.get(`/pages?limit=2&cursor=${first.nextCursor}`)).json<{ items: PageSummary[]; nextCursor: string | null }>();
    expect(second).toMatchObject({ items: [{ title: 'B' }], nextCursor: null });

    expect((await o.c.delete(`/pages/${a.id}`)).statusCode).toBe(204);
    expect((await o.c.get('/pages')).json<{ items: PageSummary[] }>().items.map((p) => [p.title, p.position])).toEqual([
      ['C', 0],
      ['B', 1],
    ]);
  });
});

describe('sections (SITE-2, SITE-3)', () => {
  it('adds with defaults, inserts at a position, edits, hides, reorders and deletes', async () => {
    const o = await owner();
    const page = await newPage(o.c, 'Landing');
    const add = (body: unknown) => o.c.post(`/pages/${page.id}/sections`, body);

    const hero = (await add({ type: 'hero' })).json<SectionResponse>();
    expect(hero).toMatchObject({ type: 'hero', position: 0, data: { variant: 'static', slides: [{ heading: 'Welcome to our business' }] } });
    const cta = (await add({ type: 'cta' })).json<SectionResponse>();
    const about = (await add({ type: 'about', position: 1 })).json<SectionResponse>();
    expect(about.position).toBe(1);

    const img = await image(o.tenantId);
    const edited = await o.c.patch(`/sections/${hero.id}`, {
      data: { variant: 'slider', slides: [{ heading: 'Fresh bread', image: { mediaId: img, alt: 'Loaves' }, cta: { label: 'Visit', href: { kind: 'page', pageId: page.id } } }] },
    });
    expect(edited.statusCode).toBe(200);
    expect((await o.c.patch(`/sections/${cta.id}`, { visible: false })).json<SectionResponse>().visible).toBe(false);

    const order = await o.c.put(`/pages/${page.id}/sections/order`, { ids: [cta.id, hero.id, about.id] });
    expect(order.json<{ items: SectionResponse[] }>().items.map((s) => s.type)).toEqual(['cta', 'hero', 'about']);

    expect((await o.c.delete(`/sections/${cta.id}`)).statusCode).toBe(204);
    const detail = (await o.c.get(`/pages/${page.id}`)).json<PageDetail>();
    expect(detail.sections.map((s) => [s.type, s.position])).toEqual([
      ['hero', 0],
      ['about', 1],
    ]);
  });

  it('validates content against the section type', async () => {
    const o = await owner();
    const page = await newPage(o.c, 'P');
    const hero = (await o.c.post(`/pages/${page.id}/sections`, { type: 'hero' })).json<SectionResponse>();

    const empty = await o.c.patch(`/sections/${hero.id}`, { data: { slides: [] } });
    expect(errorOf(empty)).toMatchObject({ code: 'VALIDATION_FAILED', details: { fieldErrors: { 'data.slides': expect.any(Array) } } });
    const xss = await o.c.patch(`/sections/${hero.id}`, {
      data: { slides: [{ heading: 'x', cta: { label: 'Go', href: { kind: 'url', url: 'javascript:alert(1)' } } }] },
    });
    expect(xss.statusCode).toBe(400);
    const missingPage = await o.c.patch(`/sections/${hero.id}`, {
      data: { slides: [{ heading: 'x', cta: { label: 'Go', href: { kind: 'page', pageId: randomUUID() } } }] },
    });
    expect(errorOf(missingPage).message).toMatch(/linked page/);
    expect((await o.c.post(`/pages/${page.id}/sections`, { type: 'marquee' })).statusCode).toBe(400);
  });

  it('gates plan-feature sections; existing ones can still be hidden or deleted', async () => {
    const o = await owner({ features: { ecommerce: false }, limits: { pages: 5 } });
    const page = await newPage(o.c, 'Shop page');
    const res = await o.c.post(`/pages/${page.id}/sections`, { type: 'product-grid' });
    expect(errorOf(res)).toMatchObject({ code: 'PLAN_FEATURE_UNAVAILABLE', details: { feature: 'ecommerce' } });

    // A section left over from a bigger plan.
    const id = randomUUID();
    await withTenantTransaction(o.tenantId, (tx) =>
      tx.section.create({ data: { id, tenantId: o.tenantId, pageId: page.id, type: 'product-grid', data: { source: 'featured', limit: 8 } } }),
    );
    expect((await o.c.patch(`/sections/${id}`, { data: { source: 'latest' } })).statusCode).toBe(403);
    expect((await o.c.patch(`/sections/${id}`, { visible: false })).statusCode).toBe(200);
    expect((await o.c.delete(`/sections/${id}`)).statusCode).toBe(204);

    const types = (await o.c.get('/section-types')).json<{ items: { type: string; available: boolean; jsonSchema: unknown }[] }>().items;
    expect(types.find((t) => t.type === 'product-grid')).toMatchObject({ available: false });
    expect(types.find((t) => t.type === 'hero')).toMatchObject({ available: true, jsonSchema: { type: 'object' } });
  });
});

describe('menus (SITE-6)', () => {
  it('saves a nested menu, and deleting a page removes links to it', async () => {
    const o = await owner();
    const about = await newPage(o.c, 'About');
    const team = await newPage(o.c, 'Team');
    const res = await o.c.put('/menus/header', {
      items: [
        { label: 'About', link: { kind: 'page', pageId: about.id }, children: [{ label: 'Team', link: { kind: 'page', pageId: team.id } }] },
        { label: 'Instagram', link: { kind: 'url', url: 'https://instagram.com/ada' } },
      ],
    });
    expect(res.statusCode).toBe(200);
    expect(res.json<MenuResponse>().items.map((i) => [i.label, i.children.map((c) => c.label)])).toEqual([
      ['About', ['Team']],
      ['Instagram', []],
    ]);

    await o.c.delete(`/pages/${team.id}`);
    const menus = (await o.c.get('/menus')).json<{ items: MenuResponse[] }>().items;
    expect(menus.map((m) => m.key)).toEqual(['header', 'footer']);
    expect(menus[0]!.items[0]!.children).toEqual([]);
    expect(menus[1]!.items).toEqual([]);

    const broken = await o.c.put('/menus/footer', { items: [{ label: 'Gone', link: { kind: 'page', pageId: team.id } }] });
    expect(broken.statusCode).toBe(400);
    expect((await o.c.put('/menus/sidebar', { items: [] })).statusCode).toBe(400);
  });
});

describe('permissions (AUTH.md#tenant-staff-permissions)', () => {
  it('any member can read; editing needs site.edit', async () => {
    const o = await owner();
    const page = await newPage(o.c, 'P');
    const viewer = await staffOf(o.tenantId, ['orders.view']);
    expect((await viewer.get(`/pages/${page.id}`)).statusCode).toBe(200);
    expect((await viewer.patch(`/pages/${page.id}`, { title: 'Nope' })).statusCode).toBe(403);
    expect((await viewer.post(`/pages/${page.id}/sections`, { type: 'cta' })).statusCode).toBe(403);
    expect((await viewer.patch('/site', { templateKey: 'creative' })).statusCode).toBe(403);

    const editor = await staffOf(o.tenantId, ['site.edit']);
    expect((await editor.patch(`/pages/${page.id}`, { title: 'Yes' })).statusCode).toBe(200);
    expect((await client(app).get('/pages')).statusCode).toBe(401);
  });
});

describe('tenant isolation (MULTI-TENANCY.md §4)', () => {
  it("tenant B can't see, change, reorder or link to tenant A's pages and sections", async () => {
    const a = await owner();
    const b = await owner();
    const page = await newPage(a.c, 'Secret');
    const section = (await a.c.post(`/pages/${page.id}/sections`, { type: 'cta' })).json<SectionResponse>();
    const img = await image(a.tenantId);
    const bPage = await newPage(b.c, 'Mine');

    expect((await b.c.get(`/pages/${page.id}`)).statusCode).toBe(404);
    expect((await b.c.patch(`/pages/${page.id}`, { title: 'x' })).statusCode).toBe(404);
    expect((await b.c.delete(`/pages/${page.id}`)).statusCode).toBe(404);
    expect((await b.c.post(`/pages/${page.id}/sections`, { type: 'cta' })).statusCode).toBe(404);
    expect((await b.c.put(`/pages/${page.id}/sections/order`, { ids: [section.id] })).statusCode).toBe(404);
    expect((await b.c.patch(`/sections/${section.id}`, { visible: false })).statusCode).toBe(404);
    expect((await b.c.delete(`/sections/${section.id}`)).statusCode).toBe(404);
    expect((await b.c.put('/pages/order', { ids: [page.id, bPage.id] })).statusCode).toBe(400);
    expect((await b.c.get('/pages')).json<{ items: PageSummary[] }>().items.map((p) => p.id)).toEqual([bPage.id]);

    // References into another tenant don't resolve.
    const link = await b.c.put('/menus/header', { items: [{ label: 'x', link: { kind: 'page', pageId: page.id } }] });
    expect(link.statusCode).toBe(400);
    const theme = await b.c.patch('/site', { theme: { logo: { mediaId: img, alt: 'stolen' } } });
    expect(theme.statusCode).toBe(400);

    // A's data is untouched.
    expect((await a.c.get(`/pages/${page.id}`)).json<PageDetail>()).toMatchObject({ title: 'Secret', sections: [{ id: section.id, visible: true }] });
  });
});
