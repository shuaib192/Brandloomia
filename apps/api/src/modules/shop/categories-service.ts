// Product categories and subcategories (SHOP-1). One level of nesting: a subcategory's parent
// is top-level. Creating checks the `categories` or `subcategories` limit (PLANS-AND-GATING.md).
import { withTenantTransaction, type Category } from '@brandloomia/db';
import type { CreateProductCategoryInput, ProductCategoryResponse, UpdateProductCategoryInput } from '@brandloomia/shared';
import type { ServiceContext } from '../../lib/context.js';
import { AppError } from '../../lib/errors.js';
import { assertWithinLimit } from '../../lib/plan-limits.js';
import { assertMedia, chooseSlug, compact, invalidField, iso, NOT_FOUND, nextPosition, reorder, type Tx } from '../content/helpers.js';
import { lockList } from '../site/helpers.js';

type Row = Category & { _count: { products: number } };
const withCount = { _count: { select: { products: { where: { deletedAt: null } } } } };
const ORDER = [{ position: 'asc' as const }, { id: 'asc' as const }];

function toResponse(c: Row): ProductCategoryResponse {
  return {
    id: c.id,
    name: c.name,
    slug: c.slug,
    description: c.description,
    parentId: c.parentId,
    imageId: c.imageId,
    isActive: c.isActive,
    position: c.position,
    productCount: c._count.products,
    createdAt: iso(c.createdAt),
    updatedAt: iso(c.updatedAt),
  };
}

const slugTaken = (tx: Tx, except?: string) => async (slug: string) =>
  (await tx.category.findFirst({ where: { slug, ...(except ? { id: { not: except } } : {}) }, select: { id: true } })) !== null;

/** A parent must exist, be top-level, and not be the category itself. */
async function assertParent(tx: Tx, parentId: string | null, selfId?: string): Promise<void> {
  if (parentId === null) return;
  if (parentId === selfId) throw invalidField('parentId', "A category can't be its own parent");
  const parent = await tx.category.findFirst({ where: { id: parentId }, select: { parentId: true } });
  if (!parent) throw invalidField('parentId', 'That category no longer exists');
  if (parent.parentId !== null) throw invalidField('parentId', 'Subcategories can only be one level deep');
}

/** Parents first, each followed by its subcategories, in their own order. */
export async function listCategories(ctx: ServiceContext): Promise<ProductCategoryResponse[]> {
  const rows = await ctx.db.category.findMany({ include: withCount, orderBy: ORDER });
  const top = rows.filter((r) => r.parentId === null);
  return top.flatMap((p) => [p, ...rows.filter((r) => r.parentId === p.id)]).map(toResponse);
}

export async function getCategory(ctx: ServiceContext, id: string): Promise<ProductCategoryResponse> {
  const row = await ctx.db.category.findFirst({ where: { id }, include: withCount });
  if (!row) throw NOT_FOUND();
  return toResponse(row);
}

export async function createCategory(ctx: ServiceContext, input: CreateProductCategoryInput): Promise<ProductCategoryResponse> {
  return withTenantTransaction(ctx.tenant.id, async (tx) => {
    await assertParent(tx, input.parentId);
    await assertMedia(tx, 'imageId', [input.imageId]);
    await assertWithinLimit(tx, ctx, input.parentId ? 'subcategories' : 'categories');
    await lockList(tx, `product-categories:${input.parentId ?? 'top'}`);
    const row = await tx.category.create({
      data: {
        tenantId: ctx.tenant.id,
        name: input.name,
        slug: await chooseSlug(slugTaken(tx), input.slug, input.name),
        description: input.description,
        parentId: input.parentId,
        imageId: input.imageId,
        isActive: input.isActive,
        position: await nextPosition(tx.category, { parentId: input.parentId }),
      },
      include: withCount,
    });
    return toResponse(row);
  });
}

export async function updateCategory(ctx: ServiceContext, id: string, input: UpdateProductCategoryInput): Promise<ProductCategoryResponse> {
  return withTenantTransaction(ctx.tenant.id, async (tx) => {
    const current = await tx.category.findFirst({ where: { id }, include: { _count: { select: { children: true } } } });
    if (!current) throw NOT_FOUND();
    const parentId = input.parentId === undefined ? current.parentId : input.parentId;
    if (parentId !== current.parentId) {
      await assertParent(tx, parentId, id);
      if (parentId !== null && current._count.children > 0) {
        throw new AppError('BUSINESS_RULE', 'Move or delete its subcategories first: subcategories are one level deep');
      }
      // Moving between levels uses the other limit.
      await assertWithinLimit(tx, ctx, parentId ? 'subcategories' : 'categories');
    }
    if (input.imageId !== undefined) await assertMedia(tx, 'imageId', [input.imageId]);
    const row = await tx.category.update({
      where: { id },
      data: {
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.slug !== undefined ? { slug: await chooseSlug(slugTaken(tx, id), input.slug, current.name, current.slug) } : {}),
        ...(input.description !== undefined ? { description: input.description } : {}),
        ...(input.imageId !== undefined ? { imageId: input.imageId } : {}),
        ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
        ...(parentId !== current.parentId ? { parentId, position: await nextPosition(tx.category, { parentId }) } : {}),
      },
      include: withCount,
    });
    if (parentId !== current.parentId) await compact(tx.category, { parentId: current.parentId });
    return toResponse(row);
  });
}

/** Products in it keep existing, uncategorised. Subcategories must go first. */
export async function deleteCategory(ctx: ServiceContext, id: string): Promise<void> {
  await withTenantTransaction(ctx.tenant.id, async (tx) => {
    const current = await tx.category.findFirst({ where: { id }, include: { _count: { select: { children: true } } } });
    if (!current) throw NOT_FOUND();
    if (current._count.children > 0) throw new AppError('BUSINESS_RULE', 'Delete or move its subcategories first');
    await tx.category.delete({ where: { id } });
    await compact(tx.category, { parentId: current.parentId });
  });
}

/** `ids`: every category with this parent (null = top level), in the new order. */
export async function reorderCategories(ctx: ServiceContext, parentId: string | null, ids: string[]): Promise<ProductCategoryResponse[]> {
  await withTenantTransaction(ctx.tenant.id, async (tx) => {
    await lockList(tx, `product-categories:${parentId ?? 'top'}`);
    await reorder(tx.category, ids, { parentId });
  });
  return listCategories(ctx);
}
