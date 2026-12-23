// The public catalog on a tenant's site (SHOP-1/2): active categories and active products,
// priced for the customer. Images are resolved to URLs at read time (products have no
// draft/live copies: a saved product shows at once and revalidates its cached pages).
import type { Category, Prisma, Product, Variant } from '@brandloomia/db';
import {
  MediaVariant,
  PageSeo,
  RichText,
  toPage,
  type LiveMedia,
  type StorefrontProduct,
  type StorefrontProductQuery,
} from '@brandloomia/shared';
import type { ServiceContext } from '../../lib/context.js';
import { AppError } from '../../lib/errors.js';
import type { ObjectStorage } from '../../lib/storage.js';
import { inStock, priceOf, stockOf } from '../shop/pricing.js';

const POSITION = [{ position: 'asc' as const }, { id: 'asc' as const }];
export const SELLABLE = { status: 'active' as const, deletedAt: null };

/** Ready images of this tenant by id. Missing, failed or processing ones are left out. */
export async function readyMedia(db: ServiceContext['db'], storage: ObjectStorage | null, ids: Iterable<string>): Promise<Map<string, LiveMedia>> {
  const wanted = [...new Set(ids)];
  const out = new Map<string, LiveMedia>();
  if (!storage || wanted.length === 0) return out;
  const rows = await db.mediaAsset.findMany({
    where: { id: { in: wanted }, deletedAt: null, status: 'ready' },
    select: { id: true, storageKey: true, alt: true, width: true, height: true, variants: true },
  });
  for (const r of rows) {
    out.set(r.id, {
      id: r.id,
      alt: r.alt,
      url: storage.publicUrl(r.storageKey),
      width: r.width,
      height: r.height,
      variants: MediaVariant.array()
        .catch([])
        .parse(r.variants ?? [])
        .map((v) => ({ width: v.width, url: storage.publicUrl(v.key) })),
    });
  }
  return out;
}

type ProductRow = Product & {
  images: { mediaAssetId: string }[];
  variants: Variant[];
  category: Pick<Category, 'id' | 'slug' | 'name' | 'isActive'> | null;
};
export const productInclude = {
  images: { orderBy: POSITION, select: { mediaAssetId: true } },
  variants: { where: { isActive: true }, orderBy: POSITION },
  category: { select: { id: true, slug: true, name: true, isActive: true } },
} satisfies Prisma.ProductInclude;

function optionsOf(value: Prisma.JsonValue): Record<string, string> {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return {};
  return Object.fromEntries(Object.entries(value).filter((e): e is [string, string] => typeof e[1] === 'string'));
}

function toStorefrontProduct(p: ProductRow, media: Map<string, LiveMedia>): StorefrontProduct {
  const price = priceOf(p, null);
  const variants = p.variants.map((v) => {
    const vp = priceOf(p, v);
    return { id: v.id, name: v.name, options: optionsOf(v.options), priceMinor: vp.priceMinor, salePriceMinor: vp.salePriceMinor, inStock: inStock(stockOf(p, v)), imageId: v.imageId };
  });
  return {
    id: p.id,
    slug: p.slug,
    name: p.name,
    description: p.description === null ? null : RichText.catch({ type: 'doc', content: [] }).parse(p.description),
    priceMinor: price.priceMinor,
    salePriceMinor: price.salePriceMinor,
    currency: p.currency,
    inStock: variants.length ? variants.some((v) => v.inStock) : inStock(p.stock),
    isFeatured: p.isFeatured,
    category: p.category?.isActive ? { id: p.category.id, slug: p.category.slug, name: p.category.name } : null,
    images: [...p.images.map((i) => i.mediaAssetId), ...p.variants.map((v) => v.imageId).filter((id): id is string => id !== null)]
      .filter((id, i, all) => all.indexOf(id) === i)
      .flatMap((id) => media.get(id) ?? []),
    variants,
    seo: PageSeo.catch({ noindex: false }).parse(p.seo),
  };
}

async function present(ctx: ServiceContext, storage: ObjectStorage | null, rows: ProductRow[]): Promise<StorefrontProduct[]> {
  const ids = rows.flatMap((p) => [...p.images.map((i) => i.mediaAssetId), ...p.variants.flatMap((v) => (v.imageId ? [v.imageId] : []))]);
  const media = await readyMedia(ctx.db, storage, ids);
  return rows.map((p) => toStorefrontProduct(p, media));
}

export async function listCategories(ctx: ServiceContext, storage: ObjectStorage | null) {
  const rows = await ctx.db.category.findMany({ where: { isActive: true }, orderBy: POSITION });
  // A subcategory of a hidden parent is hidden too.
  const visible = rows.filter((c) => c.parentId === null || rows.some((p) => p.id === c.parentId));
  const media = await readyMedia(ctx.db, storage, visible.flatMap((c) => (c.imageId ? [c.imageId] : [])));
  const top = visible.filter((c) => c.parentId === null);
  return {
    items: top
      .flatMap((p) => [p, ...visible.filter((c) => c.parentId === p.id)])
      .map((c) => ({ id: c.id, slug: c.slug, name: c.name, description: c.description, parentId: c.parentId, image: (c.imageId && media.get(c.imageId)) || null })),
  };
}

export async function listProducts(ctx: ServiceContext, storage: ObjectStorage | null, query: StorefrontProductQuery) {
  let categoryIds: string[] | undefined;
  if (query.category) {
    const category = await ctx.db.category.findFirst({ where: { slug: query.category, isActive: true }, select: { id: true } });
    if (!category) return { items: [], nextCursor: null };
    const children = await ctx.db.category.findMany({ where: { parentId: category.id, isActive: true }, select: { id: true } });
    categoryIds = [category.id, ...children.map((c) => c.id)];
  }
  const rows = await ctx.db.product.findMany({
    where: {
      ...SELLABLE,
      ...(categoryIds ? { categoryId: { in: categoryIds } } : {}),
      ...(query.featured !== undefined ? { isFeatured: query.featured } : {}),
      ...(query.q ? { name: { contains: query.q, mode: 'insensitive' } } : {}),
    },
    include: productInclude,
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    take: query.limit + 1,
    ...(query.cursor ? { cursor: { id: query.cursor }, skip: 1 } : {}),
  });
  const page = toPage(rows, query.limit);
  return { items: await present(ctx, storage, page.items), nextCursor: page.nextCursor };
}

export async function getProduct(ctx: ServiceContext, storage: ObjectStorage | null, slug: string): Promise<StorefrontProduct> {
  const row = await ctx.db.product.findFirst({ where: { ...SELLABLE, slug }, include: productInclude });
  if (!row) throw new AppError('NOT_FOUND', 'Not found');
  const [product] = await present(ctx, storage, [row]);
  return product!;
}
