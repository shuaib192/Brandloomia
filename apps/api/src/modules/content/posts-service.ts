// Blog posts (BLOG-1). Writing needs the plan's `blog` feature (route guard); reading
// doesn't, so a downgraded tenant still sees its posts (PLANS-AND-GATING.md#downgrades-and-expiry).
// Posts are hard-deleted: DATA-MODEL.md keeps soft delete to tenants, products and orders.
import { withTenantTransaction, type Post } from '@brandloomia/db';
import {
  PageSeo,
  RichText,
  toPage,
  type CreatePostInput,
  type PostResponse,
  type UpdatePostInput,
} from '@brandloomia/shared';
import type { z } from 'zod';
import type { PostListQuery } from '@brandloomia/shared';
import type { ServiceContext } from '../../lib/context.js';
import { assertCategory } from './categories-service.js';
import { assertMedia, chooseSlug, iso, json, NOT_FOUND, type Tx } from './helpers.js';

function toResponse(p: Post): PostResponse {
  return {
    id: p.id,
    title: p.title,
    slug: p.slug,
    excerpt: p.excerpt,
    content: RichText.catch({ type: 'doc', content: [] }).parse(p.content),
    categoryId: p.categoryId,
    coverImageId: p.coverImageId,
    seo: PageSeo.catch({ noindex: false }).parse(p.seo ?? {}),
    status: p.status,
    publishedAt: p.publishedAt ? iso(p.publishedAt) : null,
    authorId: p.authorId,
    createdAt: iso(p.createdAt),
    updatedAt: iso(p.updatedAt),
  };
}

const slugTaken = (tx: Tx, except?: string) => async (slug: string) =>
  (await tx.post.findFirst({ where: { slug, ...(except ? { id: { not: except } } : {}) }, select: { id: true } })) !== null;

export async function listPosts(ctx: ServiceContext, query: z.infer<typeof PostListQuery>) {
  const rows = await ctx.db.post.findMany({
    where: { deletedAt: null, ...(query.status ? { status: query.status } : {}), ...(query.categoryId ? { categoryId: query.categoryId } : {}) },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    take: query.limit + 1,
    ...(query.cursor ? { cursor: { id: query.cursor }, skip: 1 } : {}),
  });
  const page = toPage(rows, query.limit);
  return { items: page.items.map(toResponse), nextCursor: page.nextCursor };
}

export async function getPost(ctx: ServiceContext, id: string): Promise<PostResponse> {
  const post = await ctx.db.post.findFirst({ where: { id, deletedAt: null } });
  if (!post) throw NOT_FOUND();
  return toResponse(post);
}

export async function createPost(ctx: ServiceContext, input: CreatePostInput): Promise<PostResponse> {
  return withTenantTransaction(ctx.tenant.id, async (tx) => {
    await assertCategory(tx, 'post', input.categoryId);
    await assertMedia(tx, 'coverImageId', [input.coverImageId, input.seo.ogImageMediaId]);
    const post = await tx.post.create({
      data: {
        tenantId: ctx.tenant.id,
        slug: await chooseSlug(slugTaken(tx), input.slug, input.title),
        title: input.title,
        excerpt: input.excerpt,
        content: json(input.content),
        categoryId: input.categoryId,
        coverImageId: input.coverImageId,
        seo: json(input.seo),
        status: input.status,
        publishedAt: input.status === 'published' ? new Date() : null,
        authorId: ctx.user?.id ?? null,
      },
    });
    return toResponse(post);
  });
}

export async function updatePost(ctx: ServiceContext, id: string, input: UpdatePostInput): Promise<PostResponse> {
  return withTenantTransaction(ctx.tenant.id, async (tx) => {
    const existing = await tx.post.findFirst({ where: { id, deletedAt: null } });
    if (!existing) throw NOT_FOUND();
    await assertCategory(tx, 'post', input.categoryId);
    await assertMedia(tx, 'coverImageId', [input.coverImageId, input.seo?.ogImageMediaId]);
    const post = await tx.post.update({
      where: { id },
      data: {
        slug: await chooseSlug(slugTaken(tx, id), input.slug, input.title ?? existing.title, existing.slug),
        ...(input.title !== undefined ? { title: input.title } : {}),
        ...(input.excerpt !== undefined ? { excerpt: input.excerpt } : {}),
        ...(input.content !== undefined ? { content: json(input.content) } : {}),
        ...(input.categoryId !== undefined ? { categoryId: input.categoryId } : {}),
        ...(input.coverImageId !== undefined ? { coverImageId: input.coverImageId } : {}),
        ...(input.seo !== undefined ? { seo: json(input.seo) } : {}),
        ...(input.status !== undefined ? { status: input.status } : {}),
        // First publish sets the date; later unpublish/republish keeps it (stable permalinks, feeds).
        ...(input.status === 'published' && !existing.publishedAt ? { publishedAt: new Date() } : {}),
      },
    });
    return toResponse(post);
  });
}

export async function deletePost(ctx: ServiceContext, id: string): Promise<void> {
  const { count } = await ctx.db.post.deleteMany({ where: { id } });
  if (count === 0) throw NOT_FOUND();
}
