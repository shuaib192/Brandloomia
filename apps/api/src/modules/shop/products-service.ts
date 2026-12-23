// Products, their gallery and variants (SHOP-2). Products are soft-deleted (DATA-MODEL.md:
// orders keep pointing at them). The `products` limit counts draft and active products, so
// creating one and bringing one back from `archived` are both checked (PLANS-AND-GATING.md).
// Saving a product the storefront can show asks web to drop its cached pages.
import { Prisma, withTenantTransaction, type Product, type Variant } from '@brandloomia/db';
import {
  PageSeo,
  RichText,
  toPage,
  type CreateProductInput,
  type CreateVariantInput,
  type ProductListQuery,
  type ProductResponse,
  type UpdateProductInput,
  type UpdateVariantInput,
  type VariantResponse,
} from '@brandloomia/shared';
import type { ServiceContext } from '../../lib/context.js';
import { AppError } from '../../lib/errors.js';
import { assertWithinLimit } from '../../lib/plan-limits.js';
import { assertMedia, chooseSlug, compact, invalidField, iso, json, NOT_FOUND, nextPosition, type Tx } from '../content/helpers.js';
import { enqueueRevalidate } from '../site/publish-service.js';

type Row = Product & { images: { mediaAssetId: string }[]; variants: Variant[] };
const POSITION = [{ position: 'asc' as const }, { id: 'asc' as const }];
const withParts = { images: { orderBy: POSITION, select: { mediaAssetId: true } }, variants: { orderBy: POSITION } };
const LIVE = { deletedAt: null };

export function toVariantResponse(v: Variant): VariantResponse {
  return {
    id: v.id,
    name: v.name,
    options: optionsOf(v.options),
    sku: v.sku,
    priceMinor: v.priceMinor,
    salePriceMinor: v.salePriceMinor,
    stock: v.stock,
    imageId: v.imageId,
    isActive: v.isActive,
    position: v.position,
  };
}

function optionsOf(value: Prisma.JsonValue): Record<string, string> {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return {};
  return Object.fromEntries(Object.entries(value).filter((e): e is [string, string] => typeof e[1] === 'string'));
}

function toResponse(p: Row): ProductResponse {
  return {
    id: p.id,
    name: p.name,
    slug: p.slug,
    description: p.description === null ? null : RichText.catch({ type: 'doc', content: [] }).parse(p.description),
    categoryId: p.categoryId,
    priceMinor: p.priceMinor,
    salePriceMinor: p.salePriceMinor,
    currency: p.currency,
    sku: p.sku,
    stock: p.stock,
    weightGrams: p.weightGrams,
    requiresShipping: p.requiresShipping,
    isFeatured: p.isFeatured,
    status: p.status,
    imageIds: p.images.map((i) => i.mediaAssetId),
    seo: PageSeo.catch({ noindex: false }).parse(p.seo),
    variants: p.variants.map(toVariantResponse),
    createdAt: iso(p.createdAt),
    updatedAt: iso(p.updatedAt),
  };
}

/** SKUs are unique per tenant across products and variants (DB unique per table). */
function skuConflict(err: unknown): never {
  if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
    throw new AppError('CONFLICT', 'Another product already uses this SKU', { fieldErrors: { sku: ['Already used'] } });
  }
  throw err;
}

function assertSalePrice(price: number | null, sale: number | null, field = 'salePriceMinor'): void {
  if (price !== null && sale !== null && sale >= price) throw invalidField(field, 'The sale price must be lower than the price');
}

const slugTaken = (tx: Tx, except?: string) => async (slug: string) =>
  (await tx.product.findFirst({ where: { slug, ...(except ? { id: { not: except } } : {}) }, select: { id: true } })) !== null;

async function assertCategory(tx: Tx, categoryId: string | null | undefined): Promise<void> {
  if (!categoryId) return;
  if (!(await tx.category.findFirst({ where: { id: categoryId }, select: { id: true } }))) throw invalidField('categoryId', 'That category no longer exists');
}

async function setGallery(tx: Tx, tenantId: string, productId: string, imageIds: string[]): Promise<void> {
  await tx.productImage.deleteMany({ where: { productId } });
  if (imageIds.length) {
    await tx.productImage.createMany({ data: imageIds.map((mediaAssetId, position) => ({ tenantId, productId, mediaAssetId, position })) });
  }
}

async function load(tx: Tx, id: string): Promise<Row> {
  const row = await tx.product.findFirst({ where: { id, ...LIVE }, include: withParts });
  if (!row) throw NOT_FOUND();
  return row;
}

/** Only changes the storefront can see need web's cache dropped. */
async function revalidateIfVisible(ctx: ServiceContext, productId: string, ...statuses: string[]): Promise<void> {
  if (statuses.includes('active')) await enqueueRevalidate(ctx, { tenantId: ctx.tenant.id, productIds: [productId] });
}

export async function listProducts(ctx: ServiceContext, query: ProductListQuery) {
  const rows = await ctx.db.product.findMany({
    where: {
      ...LIVE,
      ...(query.status ? { status: query.status } : {}),
      ...(query.categoryId ? { categoryId: query.categoryId } : {}),
      ...(query.q ? { OR: [{ name: { contains: query.q, mode: 'insensitive' } }, { sku: { contains: query.q, mode: 'insensitive' } }] } : {}),
    },
    include: withParts,
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    take: query.limit + 1,
    ...(query.cursor ? { cursor: { id: query.cursor }, skip: 1 } : {}),
  });
  const page = toPage(rows, query.limit);
  return { items: page.items.map(toResponse), nextCursor: page.nextCursor };
}

export async function getProduct(ctx: ServiceContext, id: string): Promise<ProductResponse> {
  return toResponse(await withTenantTransaction(ctx.tenant.id, (tx) => load(tx, id)));
}

export async function createProduct(ctx: ServiceContext, input: CreateProductInput): Promise<ProductResponse> {
  assertSalePrice(input.priceMinor, input.salePriceMinor);
  const product = await withTenantTransaction(ctx.tenant.id, async (tx) => {
    await assertCategory(tx, input.categoryId);
    await assertMedia(tx, 'imageIds', input.imageIds);
    if (input.status !== 'archived') await assertWithinLimit(tx, ctx, 'products');
    const created = await tx.product
      .create({
        data: {
          tenantId: ctx.tenant.id,
          slug: await chooseSlug(slugTaken(tx), input.slug, input.name),
          name: input.name,
          description: input.description === null ? Prisma.DbNull : json(input.description),
          categoryId: input.categoryId,
          priceMinor: input.priceMinor,
          salePriceMinor: input.salePriceMinor,
          currency: ctx.tenant.currency,
          sku: input.sku,
          stock: input.stock,
          weightGrams: input.weightGrams,
          requiresShipping: input.requiresShipping,
          isFeatured: input.isFeatured,
          status: input.status,
          seo: json(input.seo),
        },
      })
      .catch(skuConflict);
    await setGallery(tx, ctx.tenant.id, created.id, input.imageIds);
    return load(tx, created.id);
  });
  await revalidateIfVisible(ctx, product.id, product.status);
  return toResponse(product);
}

export async function updateProduct(ctx: ServiceContext, id: string, input: UpdateProductInput): Promise<ProductResponse> {
  const { before, after } = await withTenantTransaction(ctx.tenant.id, async (tx) => {
    const current = await load(tx, id);
    assertSalePrice(input.priceMinor ?? current.priceMinor, input.salePriceMinor === undefined ? current.salePriceMinor : input.salePriceMinor);
    if (input.categoryId !== undefined) await assertCategory(tx, input.categoryId);
    if (input.imageIds !== undefined) await assertMedia(tx, 'imageIds', input.imageIds);
    // Coming back from archived counts against the limit again.
    if (current.status === 'archived' && input.status !== undefined && input.status !== 'archived') await assertWithinLimit(tx, ctx, 'products');

    await tx.product
      .update({
        where: { id },
        data: {
          ...(input.name !== undefined ? { name: input.name } : {}),
          ...(input.slug !== undefined ? { slug: await chooseSlug(slugTaken(tx, id), input.slug, current.name, current.slug) } : {}),
          ...(input.description !== undefined ? { description: input.description === null ? Prisma.DbNull : json(input.description) } : {}),
          ...(input.categoryId !== undefined ? { categoryId: input.categoryId } : {}),
          ...(input.priceMinor !== undefined ? { priceMinor: input.priceMinor } : {}),
          ...(input.salePriceMinor !== undefined ? { salePriceMinor: input.salePriceMinor } : {}),
          ...(input.sku !== undefined ? { sku: input.sku } : {}),
          ...(input.stock !== undefined ? { stock: input.stock } : {}),
          ...(input.weightGrams !== undefined ? { weightGrams: input.weightGrams } : {}),
          ...(input.requiresShipping !== undefined ? { requiresShipping: input.requiresShipping } : {}),
          ...(input.isFeatured !== undefined ? { isFeatured: input.isFeatured } : {}),
          ...(input.status !== undefined ? { status: input.status } : {}),
          ...(input.seo !== undefined ? { seo: json(input.seo) } : {}),
        },
      })
      .catch(skuConflict);
    if (input.imageIds !== undefined) await setGallery(tx, ctx.tenant.id, id, input.imageIds);
    return { before: current, after: await load(tx, id) };
  });
  await revalidateIfVisible(ctx, id, before.status, after.status);
  return toResponse(after);
}

/** Soft delete: past orders keep their snapshot; carts holding it drop the line. */
export async function deleteProduct(ctx: ServiceContext, id: string): Promise<void> {
  const before = await withTenantTransaction(ctx.tenant.id, async (tx) => {
    const current = await load(tx, id);
    await tx.product.update({ where: { id }, data: { deletedAt: new Date(), status: 'archived', sku: null } });
    await tx.variant.updateMany({ where: { productId: id }, data: { isActive: false, sku: null } });
    await tx.cartItem.deleteMany({ where: { productId: id } });
    return current;
  });
  await revalidateIfVisible(ctx, id, before.status);
}

// ─── Variants ────────────────────────────────────────────────────────────────

const assertVariantImage = (tx: Tx, imageId: string | null | undefined) => assertMedia(tx, 'imageId', [imageId]);

export async function createVariant(ctx: ServiceContext, productId: string, input: CreateVariantInput): Promise<ProductResponse> {
  const product = await withTenantTransaction(ctx.tenant.id, async (tx) => {
    const current = await load(tx, productId);
    assertSalePrice(input.priceMinor ?? current.priceMinor, input.salePriceMinor);
    await assertVariantImage(tx, input.imageId);
    await tx.variant
      .create({
        data: {
          tenantId: ctx.tenant.id,
          productId,
          name: input.name,
          options: json(input.options),
          sku: input.sku,
          priceMinor: input.priceMinor,
          salePriceMinor: input.salePriceMinor,
          stock: input.stock,
          imageId: input.imageId,
          isActive: input.isActive,
          position: await nextPosition(tx.variant, { productId }),
        },
      })
      .catch(skuConflict);
    return load(tx, productId);
  });
  await revalidateIfVisible(ctx, productId, product.status);
  return toResponse(product);
}

export async function updateVariant(ctx: ServiceContext, productId: string, variantId: string, input: UpdateVariantInput): Promise<ProductResponse> {
  const product = await withTenantTransaction(ctx.tenant.id, async (tx) => {
    const current = await load(tx, productId);
    const variant = current.variants.find((v) => v.id === variantId);
    if (!variant) throw NOT_FOUND();
    const price = input.priceMinor === undefined ? variant.priceMinor : input.priceMinor;
    assertSalePrice(price ?? current.priceMinor, input.salePriceMinor === undefined ? variant.salePriceMinor : input.salePriceMinor);
    if (input.imageId !== undefined) await assertVariantImage(tx, input.imageId);
    await tx.variant
      .update({
        where: { id: variantId },
        data: {
          ...(input.name !== undefined ? { name: input.name } : {}),
          ...(input.options !== undefined ? { options: json(input.options) } : {}),
          ...(input.sku !== undefined ? { sku: input.sku } : {}),
          ...(input.priceMinor !== undefined ? { priceMinor: input.priceMinor } : {}),
          ...(input.salePriceMinor !== undefined ? { salePriceMinor: input.salePriceMinor } : {}),
          ...(input.stock !== undefined ? { stock: input.stock } : {}),
          ...(input.imageId !== undefined ? { imageId: input.imageId } : {}),
          ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
        },
      })
      .catch(skuConflict);
    return load(tx, productId);
  });
  await revalidateIfVisible(ctx, productId, product.status);
  return toResponse(product);
}

/** Past order lines keep their snapshot (variantId set to null by the FK). */
export async function deleteVariant(ctx: ServiceContext, productId: string, variantId: string): Promise<ProductResponse> {
  const product = await withTenantTransaction(ctx.tenant.id, async (tx) => {
    const current = await load(tx, productId);
    if (!current.variants.some((v) => v.id === variantId)) throw NOT_FOUND();
    await tx.variant.delete({ where: { id: variantId } });
    await compact(tx.variant, { productId });
    return load(tx, productId);
  });
  await revalidateIfVisible(ctx, productId, product.status);
  return toResponse(product);
}
