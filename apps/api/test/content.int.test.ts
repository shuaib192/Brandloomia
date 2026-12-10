// Content collections (BLOG-1..3): posts and categories, portfolio, services, testimonials,
// team, FAQs. Plan gating, staff permissions and tenant isolation (MULTI-TENANCY.md §4).
import { randomUUID } from 'node:crypto';
import { getPrisma, withTenantTransaction } from '@brandloomia/db';
import {
  ErrorResponse,
  type CategoryResponse,
  type FaqResponse,
  type MeResponse,
  type PortfolioItemResponse,
  type PostResponse,
  type ServiceResponse,
  type TeamMemberResponse,
  type TestimonialResponse,
} from '@brandloomia/shared';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createMemoryStorage } from '../src/lib/storage.js';
import { buildTestApp, member, sessionCookie, user } from './helpers/app.js';
import { client, GOOD_PASSWORD, uniqueEmail, uniqueSlug } from './helpers/auth.js';
import { givePlan, type PlanShape } from './helpers/plans.js';

let app: FastifyInstance;
beforeAll(async () => {
  app = await buildTestApp({ storage: createMemoryStorage() });
});
afterAll(() => app.close());

const errorOf = (res: { json: () => unknown }) => ErrorResponse.parse(res.json()).error;
const doc = (text: string) => ({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text }] }] });

async function owner(plan: PlanShape | null = { features: { blog: true } }) {
  const c = client(app);
  const res = await c.post('/auth/signup', { email: uniqueEmail(), password: GOOD_PASSWORD, tenant: { name: 'Ada Studio', slug: uniqueSlug() } });
  expect(res.statusCode).toBe(201);
  const me = res.json<MeResponse>();
  const tenantId = me.activeTenantId!;
  if (plan) await givePlan(tenantId, plan);
  // Publishing needs a verified email (AUTH.md).
  await getPrisma().user.update({ where: { id: me.user.id }, data: { emailVerifiedAt: new Date() } });
  return { c, tenantId };
}

async function staffOf(tenantId: string, permissions: string[]) {
  const u = await user();
  await member(u.id, tenantId, 'staff', permissions);
  const c = client(app);
  c.setCookie(await sessionCookie(u.id, tenantId));
  return c;
}

async function image(tenantId: string, status: 'ready' | 'failed' = 'ready'): Promise<string> {
  const id = randomUUID();
  await withTenantTransaction(tenantId, (tx) =>
    tx.mediaAsset.create({
      data: { id, tenantId, kind: 'image', status, storageKey: `t/${tenantId}/img/${id}/original.png`, originalFilename: 'a.png', mime: 'image/png' },
    }),
  );
  return id;
}

describe('blog posts and categories (BLOG-1)', () => {
  it('creates, lists, filters, updates and deletes posts', async () => {
    const o = await owner();
    const cat = (await o.c.post('/post-categories', { name: 'Recipes & Tips' })).json<CategoryResponse>();
    expect(cat.slug).toBe('recipes-tips');
    const cover = await image(o.tenantId);

    const draft = await o.c.post('/posts', { title: 'Crème Brûlée at Home', content: doc('Hi'), categoryId: cat.id, coverImageId: cover });
    expect(draft.statusCode).toBe(201);
    const post = draft.json<PostResponse>();
    expect(post).toMatchObject({ slug: 'creme-brulee-at-home', status: 'draft', publishedAt: null, categoryId: cat.id, coverImageId: cover });
    expect(post.authorId).not.toBeNull();

    // Same title again: next free slug. Asking for a taken slug: 409.
    expect((await o.c.post('/posts', { title: 'Crème Brûlée at Home', content: doc('x') })).json<PostResponse>().slug).toBe('creme-brulee-at-home-2');
    expect(errorOf(await o.c.post('/posts', { title: 'Other', slug: 'creme-brulee-at-home', content: doc('x') })).code).toBe('CONFLICT');

    // Publishing is its own action (SITE-BUILDER.md#draft-vs-live); PATCH can't set status.
    expect((await o.c.patch(`/posts/${post.id}`, { status: 'published' })).statusCode).toBe(400);
    const published = (await o.c.post(`/posts/${post.id}/publish`)).json<PostResponse>();
    expect(published).toMatchObject({ status: 'published', live: { slug: 'creme-brulee-at-home' }, hasUnpublishedChanges: false });
    expect(published.publishedAt).not.toBeNull();
    // Unpublish and republish: first publish date is kept.
    expect((await o.c.post(`/posts/${post.id}/unpublish`)).json<PostResponse>()).toMatchObject({ status: 'draft', live: null });
    await o.c.patch(`/posts/${post.id}`, { title: 'New title' });
    expect((await o.c.post(`/posts/${post.id}/publish`)).json<PostResponse>()).toMatchObject({
      publishedAt: published.publishedAt,
      title: 'New title',
      slug: 'creme-brulee-at-home',
    });

    const list = await o.c.get('/posts?status=published');
    expect(list.json<{ items: PostResponse[] }>().items.map((p) => p.id)).toEqual([post.id]);
    expect((await o.c.get(`/posts?categoryId=${cat.id}`)).json<{ items: PostResponse[] }>().items).toHaveLength(1);
    const paged = (await o.c.get('/posts?limit=1')).json<{ items: PostResponse[]; nextCursor: string | null }>();
    expect(paged.items).toHaveLength(1);
    expect(paged.nextCursor).not.toBeNull();

    // Deleting the category leaves the post uncategorised.
    expect((await o.c.delete(`/post-categories/${cat.id}`)).statusCode).toBe(204);
    expect((await o.c.get(`/posts/${post.id}`)).json<PostResponse>().categoryId).toBeNull();

    expect((await o.c.delete(`/posts/${post.id}`)).statusCode).toBe(204);
    expect((await o.c.get(`/posts/${post.id}`)).statusCode).toBe(404);
  });

  it('rejects unknown categories, dead images and unsafe rich text', async () => {
    const o = await owner();
    expect(errorOf(await o.c.post('/posts', { title: 'A', content: doc('x'), categoryId: randomUUID() })).code).toBe('VALIDATION_FAILED');
    const failed = await image(o.tenantId, 'failed');
    expect(errorOf(await o.c.post('/posts', { title: 'A', content: doc('x'), coverImageId: failed })).code).toBe('VALIDATION_FAILED');
    const script = { type: 'doc', content: [{ type: 'script', content: [] }] };
    expect((await o.c.post('/posts', { title: 'A', content: script })).statusCode).toBe(400);
  });

  it('needs the blog feature to write, but not to read', async () => {
    const o = await owner({ features: { blog: true } });
    const post = (await o.c.post('/posts', { title: 'Kept', content: doc('x') })).json<PostResponse>();
    await givePlan(o.tenantId, { features: { blog: false } });

    const denied = await o.c.post('/posts', { title: 'New', content: doc('x') });
    expect(denied.statusCode).toBe(403);
    expect(errorOf(denied).code).toBe('PLAN_FEATURE_UNAVAILABLE');
    expect((await o.c.post('/post-categories', { name: 'News' })).statusCode).toBe(403);
    expect((await o.c.get(`/posts/${post.id}`)).statusCode).toBe(200);
    expect((await o.c.get('/posts')).json<{ items: PostResponse[] }>().items).toHaveLength(1);
  });

  it('reorders categories', async () => {
    const o = await owner();
    const a = (await o.c.post('/post-categories', { name: 'A' })).json<CategoryResponse>();
    const b = (await o.c.post('/post-categories', { name: 'B' })).json<CategoryResponse>();
    const res = await o.c.put('/post-categories/order', { ids: [b.id, a.id] });
    expect(res.json<{ items: CategoryResponse[] }>().items.map((c) => [c.id, c.position])).toEqual([[b.id, 0], [a.id, 1]]);
    expect(errorOf(await o.c.put('/post-categories/order', { ids: [b.id] })).code).toBe('VALIDATION_FAILED');
  });
});

describe('portfolio (BLOG-2)', () => {
  it('keeps the gallery in order and replaces it on update', async () => {
    const o = await owner(null);
    const cat = (await o.c.post('/portfolio-categories', { name: 'Weddings' })).json<CategoryResponse>();
    const [i1, i2, i3] = [await image(o.tenantId), await image(o.tenantId), await image(o.tenantId)];
    const res = await o.c.post('/portfolio-items', {
      title: 'Lagos Wedding',
      categoryId: cat.id,
      coverImageId: i1,
      imageIds: [i2, i1],
      projectUrl: 'https://example.com/w',
      completedAt: '2026-11-02',
      isFeatured: true,
    });
    expect(res.statusCode).toBe(201);
    const item = res.json<PortfolioItemResponse>();
    expect(item).toMatchObject({ slug: 'lagos-wedding', imageIds: [i2, i1], completedAt: '2026-11-02', isFeatured: true, content: null });

    const updated = (await o.c.patch(`/portfolio-items/${item.id}`, { imageIds: [i3], content: doc('Story') })).json<PortfolioItemResponse>();
    expect(updated.imageIds).toEqual([i3]);
    expect(updated.content).toEqual(doc('Story'));
    expect((await o.c.patch(`/portfolio-items/${item.id}`, { content: null })).json<PortfolioItemResponse>().content).toBeNull();

    expect((await o.c.post('/portfolio-items', { title: 'X', imageIds: [i1, i1] })).statusCode).toBe(400);
    expect((await o.c.post('/portfolio-items', { title: 'X', projectUrl: 'javascript:alert(1)' })).statusCode).toBe(400);
    // A post category isn't a portfolio category.
    const o2 = await owner();
    const postCat = (await o2.c.post('/post-categories', { name: 'News' })).json<CategoryResponse>();
    expect(errorOf(await o2.c.post('/portfolio-items', { title: 'X', categoryId: postCat.id })).code).toBe('VALIDATION_FAILED');
  });

  it('works without the blog feature and reorders items', async () => {
    const o = await owner(null);
    const a = (await o.c.post('/portfolio-items', { title: 'A' })).json<PortfolioItemResponse>();
    const b = (await o.c.post('/portfolio-items', { title: 'B' })).json<PortfolioItemResponse>();
    const c = (await o.c.post('/portfolio-items', { title: 'C' })).json<PortfolioItemResponse>();
    expect([a.position, b.position, c.position]).toEqual([0, 1, 2]);
    await o.c.delete(`/portfolio-items/${b.id}`);
    const after = (await o.c.get('/portfolio-items')).json<{ items: PortfolioItemResponse[] }>().items;
    expect(after.map((i) => [i.id, i.position])).toEqual([[a.id, 0], [c.id, 1]]);
    const re = (await o.c.put('/portfolio-items/order', { ids: [c.id, a.id] })).json<{ items: PortfolioItemResponse[] }>().items;
    expect(re.map((i) => i.id)).toEqual([c.id, a.id]);
  });
});

describe('services, testimonials, team, FAQs (BLOG-3)', () => {
  it('services: price and currency go together, also after a partial update', async () => {
    const o = await owner(null);
    expect((await o.c.post('/services', { name: 'Logo design', priceMinor: 5000000 })).statusCode).toBe(400);
    const s = (await o.c.post('/services', { name: 'Logo design', priceMinor: 5000000, currency: 'NGN', iconKey: 'pen' })).json<ServiceResponse>();
    expect(s).toMatchObject({ slug: 'logo-design', priceMinor: 5000000, currency: 'NGN', description: null });
    expect(errorOf(await o.c.patch(`/services/${s.id}`, { currency: null })).code).toBe('VALIDATION_FAILED');
    expect((await o.c.patch(`/services/${s.id}`, { priceMinor: null, currency: null })).json<ServiceResponse>()).toMatchObject({ priceMinor: null, currency: null });
    expect((await o.c.patch(`/services/${s.id}`, { name: 'Branding' })).json<ServiceResponse>()).toMatchObject({ name: 'Branding', slug: 'logo-design' });
  });

  it('testimonials, team members and FAQs: create, update, list in order, delete', async () => {
    const o = await owner(null);
    const avatar = await image(o.tenantId);
    const t = (await o.c.post('/testimonials', { authorName: 'Bola', quote: 'Great work', rating: 5, avatarId: avatar })).json<TestimonialResponse>();
    expect(t).toMatchObject({ rating: 5, avatarId: avatar, isPublished: true, position: 0 });
    expect((await o.c.post('/testimonials', { authorName: 'X', quote: 'Y', rating: 6 })).statusCode).toBe(400);
    expect((await o.c.patch(`/testimonials/${t.id}`, { isPublished: false })).json<TestimonialResponse>().isPublished).toBe(false);

    const m = (await o.c.post('/team-members', { name: 'Chidi', role: 'Designer', socials: { linkedin: 'https://linkedin.com/in/chidi' } })).json<TeamMemberResponse>();
    expect(m.socials).toEqual({ linkedin: 'https://linkedin.com/in/chidi' });
    expect((await o.c.patch(`/team-members/${m.id}`, { socials: {} })).json<TeamMemberResponse>().socials).toEqual({});

    const f1 = (await o.c.post('/faqs', { question: 'Do you deliver?', answer: doc('Yes'), group: 'Orders' })).json<FaqResponse>();
    const f2 = (await o.c.post('/faqs', { question: 'Refunds?', answer: doc('Within 7 days') })).json<FaqResponse>();
    expect((await o.c.put('/faqs/order', { ids: [f2.id, f1.id] })).json<{ items: FaqResponse[] }>().items.map((f) => f.id)).toEqual([f2.id, f1.id]);
    expect((await o.c.patch(`/faqs/${f1.id}`, { answer: doc('Lagos only') })).json<FaqResponse>().answer).toEqual(doc('Lagos only'));
    expect((await o.c.patch(`/faqs/${f1.id}`, {})).statusCode).toBe(400);

    expect((await o.c.delete(`/faqs/${f2.id}`)).statusCode).toBe(204);
    expect((await o.c.get('/faqs')).json<{ items: FaqResponse[] }>().items.map((f) => [f.id, f.position])).toEqual([[f1.id, 0]]);
  });
});

describe('permissions (AUTH.md#tenant-staff-permissions)', () => {
  it('any member reads; writing needs content.manage', async () => {
    const o = await owner();
    const faq = (await o.c.post('/faqs', { question: 'Q', answer: doc('A') })).json<FaqResponse>();

    const viewer = await staffOf(o.tenantId, ['orders.view']);
    expect((await viewer.get('/faqs')).statusCode).toBe(200);
    expect((await viewer.get(`/faqs/${faq.id}`)).statusCode).toBe(200);
    expect((await viewer.post('/faqs', { question: 'Q', answer: doc('A') })).statusCode).toBe(403);
    expect((await viewer.post('/posts', { title: 'T', content: doc('A') })).statusCode).toBe(403);
    expect((await viewer.delete(`/faqs/${faq.id}`)).statusCode).toBe(403);

    const editor = await staffOf(o.tenantId, ['content.manage']);
    expect((await editor.post('/posts', { title: 'T', content: doc('A') })).statusCode).toBe(201);
    expect((await editor.patch(`/faqs/${faq.id}`, { question: 'Q2' })).statusCode).toBe(200);

    expect((await client(app).get('/faqs')).statusCode).toBe(401);
  });
});

describe('tenant isolation (MULTI-TENANCY.md §4)', () => {
  it("tenant B can't see, change, reorder or reference tenant A's content", async () => {
    const a = await owner();
    const b = await owner();
    const aImage = await image(a.tenantId);
    const aCat = (await a.c.post('/post-categories', { name: 'News' })).json<CategoryResponse>();
    const aPost = (await a.c.post('/posts', { title: 'Secret', content: doc('x') })).json<PostResponse>();
    const aItem = (await a.c.post('/portfolio-items', { title: 'Secret' })).json<PortfolioItemResponse>();
    const aService = (await a.c.post('/services', { name: 'Secret' })).json<ServiceResponse>();
    const aFaq = (await a.c.post('/faqs', { question: 'Q', answer: doc('A') })).json<FaqResponse>();

    for (const path of [`/posts/${aPost.id}`, `/portfolio-items/${aItem.id}`, `/services/${aService.id}`, `/faqs/${aFaq.id}`, `/post-categories/${aCat.id}`]) {
      expect((await b.c.get(path)).statusCode).toBe(404);
      expect((await b.c.delete(path)).statusCode).toBe(404);
    }
    expect((await b.c.patch(`/posts/${aPost.id}`, { title: 'Hacked' })).statusCode).toBe(404);
    expect((await b.c.patch(`/faqs/${aFaq.id}`, { question: 'Hacked' })).statusCode).toBe(404);

    for (const path of ['/posts', '/portfolio-items', '/services', '/faqs', '/post-categories']) {
      expect((await b.c.get(path)).json<{ items: unknown[] }>().items).toEqual([]);
    }
    expect(errorOf(await b.c.put('/faqs/order', { ids: [aFaq.id] })).code).toBe('VALIDATION_FAILED');

    // References into another tenant don't resolve; neither does a slug clash across tenants.
    expect(errorOf(await b.c.post('/posts', { title: 'X', content: doc('x'), categoryId: aCat.id })).code).toBe('VALIDATION_FAILED');
    expect(errorOf(await b.c.post('/posts', { title: 'X', content: doc('x'), coverImageId: aImage })).code).toBe('VALIDATION_FAILED');
    expect(errorOf(await b.c.post('/portfolio-items', { title: 'X', imageIds: [aImage] })).code).toBe('VALIDATION_FAILED');
    expect((await b.c.post('/posts', { title: 'Secret', content: doc('x') })).json<PostResponse>().slug).toBe('secret');

    // A's data is untouched.
    expect((await a.c.get(`/posts/${aPost.id}`)).json<PostResponse>().title).toBe('Secret');
    expect((await a.c.get(`/faqs/${aFaq.id}`)).json<FaqResponse>().question).toBe('Q');
  });
});
