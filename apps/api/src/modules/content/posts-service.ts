// Blog posts (BLOG-1). Writing needs the plan's `blog` feature (route guard); reading
// doesn't, so a downgraded tenant still sees its posts (PLANS-AND-GATING.md#downgrades-and-expiry).
// Posts are hard-deleted: DATA-MODEL.md keeps soft delete to tenants, products and orders.
//
// Each post publishes on its own (SITE-BUILDER.md#draft-vs-live, decided 2026-12-10): the
// draft fields are what the editor changes; `live`/`liveSlug` are the post as last published
// and change only through publish, unpublish, archive or delete.
import { Prisma, withTenantTransaction, type Post } from '@brandloomia/db';
import {
  collectReferences,
  LivePost,
  PageSeo,
  RichText,
  toPage,
  type CreatePostInput,
  type PostListQuery,
  type PostResponse,
  type UpdatePostInput,
} from '@brandloomia/shared';
import type { z } from 'zod';
import type { ServiceContext } from '../../lib/context.js';
import { AppError } from '../../lib/errors.js';
import { resolveLiveMedia } from '../../lib/live-media.js';
import type { ObjectStorage } from '../../lib/storage.js';
import { enqueueRevalidate } from '../site/publish-service.js';
import { assertCategory } from './categories-service.js';
import { assertMedia, chooseSlug, iso, json, NOT_FOUND, type Tx } from './helpers.js';

const EMPTY_DOC = { type: 'doc' as const, content: [] };

/** The fields a publish copies, from the draft or from the live copy, to compare them. */
function publishable(p: { slug: string; title: string; excerpt: string | null; content: unknown; categoryId: string | null; coverImageId: string | null; seo: unknown }) {
  return JSON.stringify([
    p.slug,
    p.title,
    p.excerpt,
    RichText.catch(EMPTY_DOC).parse(p.content),
    p.categoryId,
    p.coverImageId,
    PageSeo.catch({ noindex: false }).parse(p.seo ?? {}),
  ]);
}

function liveOf(p: Post) {
  return p.live === null ? null : LivePost.safeParse(p.live).data ?? null;
}

function toResponse(p: Post): PostResponse {
  const live = liveOf(p);
  return {
    id: p.id,
    title: p.title,
    slug: p.slug,
    excerpt: p.excerpt,
    content: RichText.catch(EMPTY_DOC).parse(p.content),
    categoryId: p.categoryId,
    coverImageId: p.coverImageId,
    seo: PageSeo.catch({ noindex: false }).parse(p.seo ?? {}),
    status: p.status,
    publishedAt: p.publishedAt ? iso(p.publishedAt) : null,
    live: live ? { slug: live.slug, publishedAt: live.updatedAt } : null,
    hasUnpublishedChanges: live !== null && publishable(p) !== publishable(live),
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

/** Posts start as drafts; nothing here touches the live copy. */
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
        status: 'draft',
        authorId: ctx.user?.id ?? null,
      },
    });
    return toResponse(post);
  });
}

/** Edits the draft only. A live post keeps showing its last published version. */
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
      },
    });
    return toResponse(post);
  });
}

/** Copies the draft into the live copy and revalidates this post and the post list. */
export async function publishPost(ctx: ServiceContext, storage: ObjectStorage | null, id: string): Promise<PostResponse> {
  const post = await withTenantTransaction(ctx.tenant.id, async (tx) => {
    const existing = await tx.post.findFirst({ where: { id, deletedAt: null } });
    if (!existing) throw NOT_FOUND();
    const clash = await tx.post.findFirst({ where: { liveSlug: existing.slug, id: { not: id } }, select: { id: true } });
    if (clash) {
      throw new AppError('CONFLICT', 'Another live post already uses this address', { fieldErrors: { slug: ['Another live post already uses this address'] } });
    }
    const content = RichText.catch(EMPTY_DOC).parse(existing.content);
    const seo = PageSeo.catch({ noindex: false }).parse(existing.seo ?? {});
    const ids = [...collectReferences(content).mediaIds, existing.coverImageId, seo.ogImageMediaId].filter((v): v is string => typeof v === 'string');
    const { media, problems } = await resolveLiveMedia(tx, storage, ids);
    if (problems.length > 0) {
      throw new AppError('BUSINESS_RULE', 'Fix these before publishing', { problems: problems.map((p) => ({ where: { field: 'media' }, message: p.message })) });
    }
    const now = new Date();
    const publishedAt = existing.publishedAt ?? now;
    const live: LivePost = {
      id,
      slug: existing.slug,
      title: existing.title,
      excerpt: existing.excerpt,
      content,
      categoryId: existing.categoryId,
      coverImageId: existing.coverImageId,
      seo,
      publishedAt: iso(publishedAt),
      updatedAt: iso(now),
      media,
    };
    return tx.post.update({ where: { id }, data: { live: json(LivePost.parse(live)), liveSlug: live.slug, status: 'published', publishedAt } });
  });
  await enqueueRevalidate(ctx, { tenantId: ctx.tenant.id, postId: id });
  return toResponse(post);
}

/** Takes the post off the live site: back to draft, or archived. Edits are kept. */
export async function takeDownPost(ctx: ServiceContext, id: string, status: 'draft' | 'archived'): Promise<PostResponse> {
  const { post, wasLive } = await withTenantTransaction(ctx.tenant.id, async (tx) => {
    const existing = await tx.post.findFirst({ where: { id, deletedAt: null }, select: { live: true } });
    if (!existing) throw NOT_FOUND();
    const updated = await tx.post.update({ where: { id }, data: { live: Prisma.DbNull, liveSlug: null, status } });
    return { post: updated, wasLive: existing.live !== null };
  });
  if (wasLive) await enqueueRevalidate(ctx, { tenantId: ctx.tenant.id, postId: id });
  return toResponse(post);
}

export async function deletePost(ctx: ServiceContext, id: string): Promise<void> {
  const deleted = await withTenantTransaction(ctx.tenant.id, async (tx) => {
    const existing = await tx.post.findFirst({ where: { id }, select: { live: true } });
    if (!existing) throw NOT_FOUND();
    await tx.post.delete({ where: { id } });
    return existing;
  });
  if (deleted.live !== null) await enqueueRevalidate(ctx, { tenantId: ctx.tenant.id, postId: id });
}
