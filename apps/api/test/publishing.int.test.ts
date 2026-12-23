// Publishing (SITE-8, SITE-9) and what the public site reads. Rule (SITE-BUILDER.md#draft-vs-live):
// the live site changes only after a successful publish; edits and drafts never show.
import { randomUUID } from 'node:crypto';
import { getPrisma, withTenantTransaction } from '@brandloomia/db';
import { getPrismaAdmin } from '@brandloomia/db/admin';
import {
  ErrorResponse,
  type LivePost,
  type LiveSnapshot,
  type MeResponse,
  type PageDetail,
  type PageSummary,
  type PostResponse,
  type PublicSiteResponse,
  type PublishProblem,
  type PublishResponse,
  type SiteResponse,
} from '@brandloomia/shared';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { invalidateEntitlement } from '../src/lib/entitlement.js';
import { createMemoryStorage } from '../src/lib/storage.js';
import { buildTestApp, member, ROOT, sessionCookie, user } from './helpers/app.js';
import { client, GOOD_PASSWORD, uniqueEmail, uniqueSlug } from './helpers/auth.js';
import { givePlan, type PlanShape } from './helpers/plans.js';

let app: FastifyInstance;
beforeAll(async () => {
  app = await buildTestApp({ storage: createMemoryStorage() });
});
afterAll(() => app.close());

const errorOf = (res: { json: () => unknown }) => ErrorResponse.parse(res.json()).error;
const doc = (text: string) => ({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text }] }] });
const FULL: PlanShape = { features: { blog: true }, limits: { pages: 10 } };

async function owner(plan: PlanShape = FULL, { verified = true, onboard = true } = {}) {
  const c = client(app);
  const slug = uniqueSlug();
  const res = await c.post('/auth/signup', { email: uniqueEmail(), password: GOOD_PASSWORD, tenant: { name: 'Ada Studio', slug } });
  expect(res.statusCode).toBe(201);
  const me = res.json<MeResponse>();
  const tenantId = me.activeTenantId!;
  await givePlan(tenantId, plan);
  if (verified) await getPrisma().user.update({ where: { id: me.user.id }, data: { emailVerifiedAt: new Date() } });
  if (onboard) expect((await c.post('/onboarding', { templateKey: 'classic' })).statusCode).toBe(200);
  return { c, tenantId, host: `${slug}.${ROOT}` };
}

/** What a visitor's page loader gets (web → api over the internal network). */
async function visit(host: string) {
  const res = await app.inject({ method: 'GET', url: `/internal/sites/resolve?host=${host}`, headers: { host: 'api:4000' } });
  return { status: res.statusCode, body: res.json<PublicSiteResponse>() };
}
async function liveSite(host: string): Promise<LiveSnapshot> {
  const { body } = await visit(host);
  if (body.state !== 'live') throw new Error(`site is ${body.state}`);
  return body.site;
}
const internal = (url: string) => app.inject({ method: 'GET', url, headers: { host: 'api:4000' } });

async function image(tenantId: string, status: 'ready' | 'pending' = 'ready'): Promise<string> {
  const id = randomUUID();
  await withTenantTransaction(tenantId, (tx) =>
    tx.mediaAsset.create({
      data: { id, tenantId, kind: 'image', status, storageKey: `t/${tenantId}/img/${id}/original.png`, originalFilename: 'a.png', mime: 'image/png', width: 800, height: 600 },
    }),
  );
  return id;
}

async function pages(c: ReturnType<typeof client>) {
  return (await c.get('/pages')).json<{ items: PageSummary[] }>().items;
}

describe('site publish (SITE-9)', () => {
  it('nothing is live until publish; later edits wait for the next publish', async () => {
    const o = await owner();
    expect((await visit(o.host)).body.state).toBe('coming-soon');

    const first = await o.c.post('/site/publish', { note: 'Launch' });
    expect(first.statusCode).toBe(200);
    expect(first.json<PublishResponse>()).toMatchObject({ status: 'published' });
    const live = await liveSite(o.host);
    expect(live.templateKey).toBe('classic');
    expect(live.pages.map((p) => p.slug)).toEqual(['', 'about', 'contact']);

    // Edits after publishing: draft only.
    const home = (await pages(o.c))[0]!;
    await o.c.patch(`/pages/${home.id}`, { title: 'Changed' });
    await o.c.patch('/site', { theme: { primaryColor: '#123456' } });
    await o.c.post('/faqs', { question: 'Open on Sundays?', answer: doc('No') });
    await o.c.post('/pages', { title: 'Pricing' });
    const still = await liveSite(o.host);
    expect(still.pages.find((p) => p.slug === '')!.title).toBe(live.pages[0]!.title);
    expect(still.theme.primaryColor).toBe(live.theme.primaryColor);
    expect(still.content.faqs).toEqual([]);
    expect(still.pages).toHaveLength(3);

    expect((await o.c.post('/site/publish', {})).statusCode).toBe(200);
    const next = await liveSite(o.host);
    expect(next.pages.find((p) => p.slug === '')!.title).toBe('Changed');
    expect(next.theme.primaryColor).toBe('#123456');
    expect(next.content.faqs.map((f) => f.question)).toEqual(['Open on Sundays?']);
    expect(next.pages.map((p) => p.slug)).toContain('pricing');

    const versions = (await o.c.get('/site/versions')).json<{ items: { note: string | null }[] }>().items;
    expect(versions.map((v) => v.note)).toEqual([null, 'Launch']);
    const audit = await getPrisma().auditLog.findMany({ where: { tenantId: o.tenantId, action: 'site.published' } });
    expect(audit).toHaveLength(2);
  });

  it('a new website name reaches the business everywhere, but the live site only on publish', async () => {
    const o = await owner();
    const names = async () => (await o.c.get('/auth/me')).json<MeResponse>().tenants.map((t) => t.name);
    const settings = async () => (await o.c.get('/site')).json<SiteResponse>().settings;
    expect((await settings()).name).toBe('Ada Studio');

    await visit(o.host); // fills the host cache
    expect((await o.c.patch('/site', { settings: { ...(await settings()), name: 'Bigs Bakery' } })).statusCode).toBe(200);
    expect(await names()).toEqual(['Bigs Bakery']);
    expect((await visit(o.host)).body).toMatchObject({ state: 'coming-soon', tenant: { name: 'Bigs Bakery' } });

    await o.c.post('/site/publish', {});
    await o.c.patch('/site', { settings: { ...(await settings()), name: 'Bigs Cakes' } });
    expect((await liveSite(o.host)).settings.name).toBe('Bigs Bakery');
    await o.c.post('/site/publish', {});
    expect((await liveSite(o.host)).settings.name).toBe('Bigs Cakes');

    // Settings sent without a name keep the current one; the same name again is not a rename.
    await o.c.patch('/site', { settings: {} });
    expect((await settings()).name).toBe('Bigs Cakes');
    await o.c.patch('/site', { settings: { name: 'Bigs Cakes' } });
    expect(await getPrisma().auditLog.count({ where: { tenantId: o.tenantId, action: 'tenant.renamed' } })).toBe(2);
  });

  it('a site published before it was renamed keeps its name until the next publish', async () => {
    const o = await owner();
    await o.c.post('/site/publish', {});
    await o.c.patch('/site', { settings: { name: 'Bigs Bakery' } });
    expect((await liveSite(o.host)).settings.name).toBe('Ada Studio');
  });

  it('unpublish shows "coming soon"; unpublishing twice is a conflict', async () => {
    const o = await owner();
    await o.c.post('/site/publish', {});
    expect((await o.c.post('/site/unpublish')).json<PublishResponse>().status).toBe('unpublished');
    expect((await visit(o.host)).body.state).toBe('coming-soon');
    expect(errorOf(await o.c.post('/site/unpublish')).code).toBe('CONFLICT');
    expect((await o.c.post('/site/publish', {})).statusCode).toBe(200);
    expect((await visit(o.host)).body.state).toBe('live');
  });

  it('only published pages, visible sections and published collection items go live', async () => {
    const o = await owner();
    const draftPage = (await o.c.post('/pages', { title: 'Secret', isPublished: false })).json<PageSummary>();
    const home = (await o.c.get(`/pages/${(await pages(o.c))[0]!.id}`)).json<PageDetail>();
    await o.c.patch(`/sections/${home.sections[0]!.id}`, { visible: false });
    await o.c.post('/faqs', { question: 'Shown', answer: doc('a') });
    await o.c.post('/faqs', { question: 'Hidden', answer: doc('b'), isPublished: false });
    const photo = await image(o.tenantId);
    await o.c.post('/team-members', { name: 'Chidi', photoId: photo });

    expect((await o.c.post('/site/publish', {})).statusCode).toBe(200);
    const live = await liveSite(o.host);
    expect(live.pages.map((p) => p.id)).not.toContain(draftPage.id);
    expect(live.pages.find((p) => p.slug === '')!.sections.map((s) => s.id)).not.toContain(home.sections[0]!.id);
    expect(live.content.faqs.map((f) => f.question)).toEqual(['Shown']);
    // Images are frozen with their URLs at publish time.
    expect(live.media[photo]).toMatchObject({ id: photo, width: 800, height: 600 });
    expect(typeof live.media[photo]!.url).toBe('string');
  });

  it('refuses to publish problems, and preview lists them without failing', async () => {
    const bare = await owner(FULL, { onboard: false });
    const noHome = await bare.c.post('/site/publish', {});
    expect(noHome.statusCode).toBe(422);
    expect((errorOf(noHome).details as { problems: PublishProblem[] }).problems.map((p) => p.message)).toContain('Your site needs a published home page');

    const o = await owner();
    const hidden = (await o.c.post('/pages', { title: 'Hidden', isPublished: false })).json<PageSummary>();
    await o.c.put('/menus/header', { items: [{ label: 'Hidden', link: { kind: 'page', pageId: hidden.id } }] });
    const processing = await image(o.tenantId, 'pending');
    await o.c.post('/testimonials', { authorName: 'Bola', quote: 'Great', avatarId: processing });

    const res = await o.c.post('/site/publish', {});
    expect(res.statusCode).toBe(422);
    const problems = (errorOf(res).details as { problems: PublishProblem[] }).problems;
    expect(problems.map((p) => p.where.menu)).toContain('header');
    expect(problems.some((p) => p.message.includes('still processing'))).toBe(true);
    expect((await visit(o.host)).body.state).toBe('coming-soon');

    const preview = await o.c.get('/site/preview');
    expect(preview.statusCode).toBe(200);
    const body = preview.json<{ site: LiveSnapshot; problems: PublishProblem[] }>();
    expect(body.problems.length).toBeGreaterThanOrEqual(2);
    expect(body.site.pages.map((p) => p.id)).toContain(hidden.id);
  });

  it('needs a verified email and site.publish', async () => {
    const unverified = await owner(FULL, { verified: false });
    expect(errorOf(await unverified.c.post('/site/publish', {})).code).toBe('EMAIL_NOT_VERIFIED');

    const o = await owner();
    const staff = async (permissions: string[]) => {
      const u = await user();
      await getPrisma().user.update({ where: { id: u.id }, data: { emailVerifiedAt: new Date() } });
      await member(u.id, o.tenantId, 'staff', permissions);
      const c = client(app);
      c.setCookie(await sessionCookie(u.id, o.tenantId));
      return c;
    };
    const editor = await staff(['site.edit']);
    expect((await editor.post('/site/publish', {})).statusCode).toBe(403);
    expect((await editor.get('/site/preview')).statusCode).toBe(200);
    const publisher = await staff(['site.publish']);
    expect((await publisher.post('/site/publish', {})).statusCode).toBe(200);
    expect((await publisher.post('/site/unpublish')).statusCode).toBe(200);
  });

  it('trial over and not paid: the site is "unavailable", the dashboard still works (PLANS-AND-GATING.md#trials)', async () => {
    const o = await owner();
    await o.c.post('/site/publish', {});
    expect((await visit(o.host)).body.state).toBe('live');
    await getPrismaAdmin().membership.updateMany({ where: { tenantId: o.tenantId }, data: { status: 'expired', expiresAt: new Date(Date.now() - 1000) } });
    invalidateEntitlement(o.tenantId);
    expect((await visit(o.host)).body.state).toBe('unavailable');
    expect((await o.c.get('/site')).statusCode).toBe(200);
    expect((await o.c.get('/usage')).json<{ entitlement: { status: string } }>().entitlement.status).toBe('none');
  });

  it('applies the plan when read: removed features hide their sections, branding follows the plan', async () => {
    const o = await owner();
    const home = (await pages(o.c))[0]!;
    const blogList = await o.c.post(`/pages/${home.id}/sections`, { type: 'blog-list' });
    expect(blogList.statusCode).toBe(201);
    await o.c.post('/site/publish', {});
    let { body } = await visit(o.host);
    expect(body.state === 'live' && body.site.pages[0]!.sections.some((s) => s.type === 'blog-list')).toBe(true);
    expect(body.state === 'live' && body.showBranding).toBe(true);

    await givePlan(o.tenantId, { features: { blog: false, removeBranding: true }, limits: { pages: 10 } });
    ({ body } = await visit(o.host));
    if (body.state !== 'live') throw new Error('expected live');
    expect(body.site.pages[0]!.sections.some((s) => s.type === 'blog-list')).toBe(false);
    expect(body.showBranding).toBe(false);
    expect(body.features.blog).toBe(false);
  });
});

describe('blog posts publish one at a time', () => {
  it('a post goes live on its own publish; edits wait for a republish', async () => {
    const o = await owner();
    await o.c.post('/post-categories', { name: 'News' });
    await o.c.post('/site/publish', {}); // the blog exists only on a live site
    const post = (await o.c.post('/posts', { title: 'Hello world', content: doc('First') })).json<PostResponse>();
    const list = () => internal(`/internal/sites/posts?host=${o.host}`);
    expect((await list()).json<{ items: unknown[] }>().items).toEqual([]);

    expect((await o.c.post(`/posts/${post.id}/publish`)).statusCode).toBe(200);
    expect((await list()).json<{ items: LivePost[] }>().items.map((p) => p.title)).toEqual(['Hello world']);

    const edited = (await o.c.patch(`/posts/${post.id}`, { title: 'Hello again', content: doc('Second') })).json<PostResponse>();
    expect(edited.hasUnpublishedChanges).toBe(true);
    const one = await internal(`/internal/sites/posts/hello-world?host=${o.host}`);
    expect(one.json<LivePost>()).toMatchObject({ title: 'Hello world', content: doc('First') });

    expect((await o.c.post(`/posts/${post.id}/publish`)).json<PostResponse>().hasUnpublishedChanges).toBe(false);
    expect((await internal(`/internal/sites/posts/hello-world?host=${o.host}`)).json<LivePost>().title).toBe('Hello again');

    expect((await o.c.post(`/posts/${post.id}/archive`)).json<PostResponse>()).toMatchObject({ status: 'archived', live: null });
    expect((await internal(`/internal/sites/posts/hello-world?host=${o.host}`)).statusCode).toBe(404);
  });

  it('filters by the published category; live addresses are unique', async () => {
    const o = await owner();
    const cat = (await o.c.post('/post-categories', { name: 'Recipes' })).json<{ id: string }>();
    await o.c.post('/site/publish', {});
    const a = (await o.c.post('/posts', { title: 'Jollof', content: doc('x'), categoryId: cat.id })).json<PostResponse>();
    const b = (await o.c.post('/posts', { title: 'News', content: doc('y') })).json<PostResponse>();
    await o.c.post(`/posts/${a.id}/publish`);
    await o.c.post(`/posts/${b.id}/publish`);
    const recipes = (await internal(`/internal/sites/posts?host=${o.host}&category=recipes`)).json<{ items: LivePost[] }>().items;
    expect(recipes.map((p) => p.id)).toEqual([a.id]);
    expect((await internal(`/internal/sites/posts?host=${o.host}&category=nope`)).statusCode).toBe(404);

    // A's draft moves to a new address; its live address stays taken until A republishes.
    await o.c.patch(`/posts/${a.id}`, { slug: 'jollof-rice' });
    const c = (await o.c.post('/posts', { title: 'Other', slug: 'jollof', content: doc('z') })).json<PostResponse>();
    expect(errorOf(await o.c.post(`/posts/${c.id}/publish`)).code).toBe('CONFLICT');
    await o.c.post(`/posts/${a.id}/publish`);
    expect((await o.c.post(`/posts/${c.id}/publish`)).statusCode).toBe(200);
  });

  it('the blog is hidden while the site is not live or the plan lacks blog', async () => {
    const o = await owner();
    const post = (await o.c.post('/posts', { title: 'Early', content: doc('x') })).json<PostResponse>();
    await o.c.post(`/posts/${post.id}/publish`);
    expect((await internal(`/internal/sites/posts?host=${o.host}`)).statusCode).toBe(404);
    await o.c.post('/site/publish', {});
    expect((await internal(`/internal/sites/posts?host=${o.host}`)).statusCode).toBe(200);
    await givePlan(o.tenantId, { features: { blog: false }, limits: { pages: 10 } });
    expect((await internal(`/internal/sites/posts/early?host=${o.host}`)).statusCode).toBe(404);
  });
});

describe('tenant isolation (MULTI-TENANCY.md §4)', () => {
  it("each host serves only its own tenant's live content", async () => {
    const a = await owner();
    const b = await owner();
    await a.c.post('/faqs', { question: 'A only', answer: doc('x') });
    await a.c.post('/site/publish', {});
    const post = (await a.c.post('/posts', { title: 'A post', content: doc('x') })).json<PostResponse>();
    await a.c.post(`/posts/${post.id}/publish`);
    await b.c.post('/site/publish', {});

    expect((await liveSite(b.host)).content.faqs).toEqual([]);
    expect((await internal(`/internal/sites/posts/a-post?host=${b.host}`)).statusCode).toBe(404);
    expect((await internal(`/internal/sites/posts?host=${b.host}`)).json<{ items: unknown[] }>().items).toEqual([]);
    // B can't publish, unpublish or archive A's post.
    expect((await b.c.post(`/posts/${post.id}/publish`)).statusCode).toBe(404);
    expect((await b.c.post(`/posts/${post.id}/archive`)).statusCode).toBe(404);
    expect((await internal(`/internal/sites/posts/a-post?host=${a.host}`)).statusCode).toBe(200);
    // Unknown hosts: plain 404.
    expect((await visit(`nobody-${randomUUID().slice(0, 6)}.${ROOT}`)).status).toBe(404);
    expect((await visit(`app.${ROOT}`)).status).toBe(404);
  });
});
