// Portfolio items with a gallery (BLOG-2). The gallery is PortfolioImage rows in order;
// sending `imageIds` replaces it. Alt text comes from each MediaAsset.
import { Prisma, withTenantTransaction, type PortfolioItem } from '@brandloomia/db';
import {
  RichText,
  toPage,
  type CreatePortfolioItemInput,
  type PortfolioItemResponse,
  type UpdatePortfolioItemInput,
} from '@brandloomia/shared';
import type { ServiceContext } from '../../lib/context.js';
import { assertCategory } from './categories-service.js';
import { assertMedia, chooseSlug, compact, iso, isoDate, json, NOT_FOUND, nextPosition, reorder, type Tx } from './helpers.js';

type Row = PortfolioItem & { images: { mediaAssetId: string }[] };
export const withImages = { images: { orderBy: [{ position: 'asc' as const }, { id: 'asc' as const }], select: { mediaAssetId: true } } };
const ORDER = [{ position: 'asc' as const }, { id: 'asc' as const }];

export function toPortfolioResponse(p: Row): PortfolioItemResponse {
  return {
    id: p.id,
    title: p.title,
    slug: p.slug,
    summary: p.summary,
    content: p.content === null ? null : RichText.catch({ type: 'doc', content: [] }).parse(p.content),
    categoryId: p.categoryId,
    coverImageId: p.coverImageId,
    imageIds: p.images.map((i) => i.mediaAssetId),
    clientName: p.clientName,
    projectUrl: p.projectUrl,
    completedAt: isoDate(p.completedAt),
    isFeatured: p.isFeatured,
    isPublished: p.isPublished,
    position: p.position,
    createdAt: iso(p.createdAt),
    updatedAt: iso(p.updatedAt),
  };
}

const slugTaken = (tx: Tx, except?: string) => async (slug: string) =>
  (await tx.portfolioItem.findFirst({ where: { slug, ...(except ? { id: { not: except } } : {}) }, select: { id: true } })) !== null;

async function setGallery(tx: Tx, tenantId: string, itemId: string, imageIds: string[]): Promise<void> {
  await tx.portfolioImage.deleteMany({ where: { portfolioItemId: itemId } });
  if (imageIds.length > 0) {
    await tx.portfolioImage.createMany({
      data: imageIds.map((mediaAssetId, position) => ({ tenantId, portfolioItemId: itemId, mediaAssetId, position })),
    });
  }
}

const toDate = (d: string | null) => (d === null ? null : new Date(`${d}T00:00:00Z`));

export async function listPortfolioItems(ctx: ServiceContext, query: { cursor?: string | undefined; limit: number }) {
  const rows = await ctx.db.portfolioItem.findMany({
    include: withImages,
    orderBy: ORDER,
    take: query.limit + 1,
    ...(query.cursor ? { cursor: { id: query.cursor }, skip: 1 } : {}),
  });
  const page = toPage(rows, query.limit);
  return { items: page.items.map(toPortfolioResponse), nextCursor: page.nextCursor };
}

export async function getPortfolioItem(ctx: ServiceContext, id: string): Promise<PortfolioItemResponse> {
  const row = await ctx.db.portfolioItem.findFirst({ where: { id }, include: withImages });
  if (!row) throw NOT_FOUND();
  return toPortfolioResponse(row);
}

export async function createPortfolioItem(ctx: ServiceContext, input: CreatePortfolioItemInput): Promise<PortfolioItemResponse> {
  return withTenantTransaction(ctx.tenant.id, async (tx) => {
    await assertCategory(tx, 'portfolio', input.categoryId);
    await assertMedia(tx, 'coverImageId', [input.coverImageId]);
    await assertMedia(tx, 'imageIds', input.imageIds);
    const item = await tx.portfolioItem.create({
      data: {
        tenantId: ctx.tenant.id,
        slug: await chooseSlug(slugTaken(tx), input.slug, input.title),
        title: input.title,
        summary: input.summary,
        content: input.content === null ? Prisma.DbNull : json(input.content),
        categoryId: input.categoryId,
        coverImageId: input.coverImageId,
        clientName: input.clientName,
        projectUrl: input.projectUrl,
        completedAt: toDate(input.completedAt),
        isFeatured: input.isFeatured,
        isPublished: input.isPublished,
        position: await nextPosition(tx.portfolioItem),
      },
    });
    await setGallery(tx, ctx.tenant.id, item.id, input.imageIds);
    return toPortfolioResponse(await tx.portfolioItem.findUniqueOrThrow({ where: { id: item.id }, include: withImages }));
  });
}

export async function updatePortfolioItem(ctx: ServiceContext, id: string, input: UpdatePortfolioItemInput): Promise<PortfolioItemResponse> {
  return withTenantTransaction(ctx.tenant.id, async (tx) => {
    const existing = await tx.portfolioItem.findFirst({ where: { id } });
    if (!existing) throw NOT_FOUND();
    await assertCategory(tx, 'portfolio', input.categoryId);
    await assertMedia(tx, 'coverImageId', [input.coverImageId]);
    if (input.imageIds) await assertMedia(tx, 'imageIds', input.imageIds);
    await tx.portfolioItem.update({
      where: { id },
      data: {
        slug: await chooseSlug(slugTaken(tx, id), input.slug, input.title ?? existing.title, existing.slug),
        ...(input.title !== undefined ? { title: input.title } : {}),
        ...(input.summary !== undefined ? { summary: input.summary } : {}),
        ...(input.content !== undefined ? { content: input.content === null ? Prisma.DbNull : json(input.content) } : {}),
        ...(input.categoryId !== undefined ? { categoryId: input.categoryId } : {}),
        ...(input.coverImageId !== undefined ? { coverImageId: input.coverImageId } : {}),
        ...(input.clientName !== undefined ? { clientName: input.clientName } : {}),
        ...(input.projectUrl !== undefined ? { projectUrl: input.projectUrl } : {}),
        ...(input.completedAt !== undefined ? { completedAt: toDate(input.completedAt) } : {}),
        ...(input.isFeatured !== undefined ? { isFeatured: input.isFeatured } : {}),
        ...(input.isPublished !== undefined ? { isPublished: input.isPublished } : {}),
      },
    });
    if (input.imageIds) await setGallery(tx, ctx.tenant.id, id, input.imageIds);
    return toPortfolioResponse(await tx.portfolioItem.findUniqueOrThrow({ where: { id }, include: withImages }));
  });
}

export async function deletePortfolioItem(ctx: ServiceContext, id: string): Promise<void> {
  await withTenantTransaction(ctx.tenant.id, async (tx) => {
    const { count } = await tx.portfolioItem.deleteMany({ where: { id } });
    if (count === 0) throw NOT_FOUND();
    await compact(tx.portfolioItem);
  });
}

export async function reorderPortfolioItems(ctx: ServiceContext, ids: string[]): Promise<PortfolioItemResponse[]> {
  return withTenantTransaction(ctx.tenant.id, async (tx) => {
    await reorder(tx.portfolioItem, ids);
    return (await tx.portfolioItem.findMany({ include: withImages, orderBy: ORDER })).map(toPortfolioResponse);
  });
}
