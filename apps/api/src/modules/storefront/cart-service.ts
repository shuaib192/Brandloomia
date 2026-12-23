// The storefront cart (SHOP-3). A guest's cart is found by the `bl_cart` cookie (only its hash
// is stored); a logged-in customer's cart also carries their id. Every read re-prices from the
// catalog and flags lines that can't be bought as they are; nothing is reserved (stock moves
// only on payment, PAYMENTS.md#tenant-commerce-flow).
import { createHash, randomBytes } from 'node:crypto';
import { withTenantTransaction, type Prisma } from '@brandloomia/db';
import { MAX_CART_LINES, MAX_LINE_QUANTITY, type AddCartItemInput, type CartLine, type CartResponse } from '@brandloomia/shared';
import type { ServiceContext } from '../../lib/context.js';
import { AppError } from '../../lib/errors.js';
import type { ObjectStorage } from '../../lib/storage.js';
import { priceOf, stockOf } from '../shop/pricing.js';
import { readyMedia } from './catalog-service.js';

export const CART_COOKIE = 'bl_cart';
export const CART_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const hash = (token: string) => createHash('sha256').update(token).digest('hex');

const lineInclude = {
  product: { include: { images: { orderBy: [{ position: 'asc' as const }], take: 1, select: { mediaAssetId: true } }, variants: { where: { isActive: true }, select: { id: true } } } },
  variant: true,
} satisfies Prisma.CartItemInclude;
type LineRow = Prisma.CartItemGetPayload<{ include: typeof lineInclude }>;

export interface PricedLine extends CartLine {
  requiresShipping: boolean;
  sku: string | null;
}

/** The active cart for this cookie, or null. */
export async function findCart(ctx: ServiceContext, token: string | undefined) {
  if (!token) return null;
  const cart = await ctx.db.cart.findFirst({ where: { tokenHash: hash(token), status: 'active', expiresAt: { gt: new Date() } }, select: { id: true, customerId: true } });
  if (cart && ctx.customer && cart.customerId === null) {
    await ctx.db.cart.update({ where: { id: cart.id }, data: { customerId: ctx.customer.id } });
  }
  return cart;
}

/** Re-prices every line. `problem` marks lines checkout would refuse. */
export async function priceLines(ctx: ServiceContext, storage: ObjectStorage | null, cartId: string): Promise<PricedLine[]> {
  const rows: LineRow[] = await ctx.db.cartItem.findMany({ where: { cartId }, include: lineInclude, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }] });
  const media = await readyMedia(
    ctx.db,
    storage,
    rows.flatMap((r) => [r.variant?.imageId, r.product.images[0]?.mediaAssetId].filter((id): id is string => typeof id === 'string')),
  );
  return rows.map((r) => {
    const p = r.product;
    const v = r.variant;
    const unavailable = p.status !== 'active' || p.deletedAt !== null || (v !== null && !v.isActive) || (v === null && p.variants.length > 0);
    const stock = stockOf(p, v);
    const { payMinor } = priceOf(p, v);
    const imageId = v?.imageId ?? p.images[0]?.mediaAssetId ?? null;
    return {
      id: r.id,
      productId: p.id,
      variantId: v?.id ?? null,
      slug: p.slug,
      name: p.name,
      variantName: v?.name ?? null,
      image: (imageId && media.get(imageId)) || null,
      unitPriceMinor: payMinor,
      quantity: r.quantity,
      totalMinor: payMinor * r.quantity,
      problem: unavailable ? 'unavailable' : stock !== null && stock < r.quantity ? 'insufficient_stock' : null,
      available: stock,
      requiresShipping: p.requiresShipping,
      sku: v?.sku ?? p.sku,
    };
  });
}

export function summarize(lines: PricedLine[], currency: string): CartResponse {
  const ok = lines.filter((l) => l.problem !== 'unavailable');
  return {
    items: lines.map((l) => ({
      id: l.id,
      productId: l.productId,
      variantId: l.variantId,
      slug: l.slug,
      name: l.name,
      variantName: l.variantName,
      image: l.image,
      unitPriceMinor: l.unitPriceMinor,
      quantity: l.quantity,
      totalMinor: l.totalMinor,
      problem: l.problem,
      available: l.available,
    })),
    itemCount: ok.reduce((n, l) => n + l.quantity, 0),
    subtotalMinor: ok.reduce((n, l) => n + l.totalMinor, 0),
    currency,
    requiresShipping: ok.some((l) => l.requiresShipping),
  };
}

const empty = (ctx: ServiceContext): CartResponse => ({ items: [], itemCount: 0, subtotalMinor: 0, currency: ctx.tenant.currency, requiresShipping: false });

export async function getCart(ctx: ServiceContext, storage: ObjectStorage | null, token: string | undefined): Promise<CartResponse> {
  const cart = await findCart(ctx, token);
  return cart ? summarize(await priceLines(ctx, storage, cart.id), ctx.tenant.currency) : empty(ctx);
}

/**
 * Adds to the line for the same product and variant (or creates it). Returns a new cookie token
 * when a cart had to be created.
 */
export async function addItem(
  ctx: ServiceContext,
  storage: ObjectStorage | null,
  token: string | undefined,
  input: AddCartItemInput,
): Promise<{ cart: CartResponse; newToken: string | null }> {
  const product = await ctx.db.product.findFirst({
    where: { id: input.productId, status: 'active', deletedAt: null },
    include: { variants: { where: { isActive: true }, select: { id: true, stock: true } } },
  });
  if (!product) throw new AppError('NOT_FOUND', 'This product is no longer available');
  const variant = input.variantId ? product.variants.find((v) => v.id === input.variantId) : null;
  if (input.variantId && !variant) throw new AppError('NOT_FOUND', 'This option is no longer available');
  if (!variant && product.variants.length > 0) {
    throw new AppError('VALIDATION_FAILED', 'Choose an option', { fieldErrors: { variantId: ['Choose an option'] } });
  }

  const existingCart = await findCart(ctx, token);
  const newToken = existingCart ? null : randomBytes(32).toString('base64url');
  const expiresAt = new Date(Date.now() + CART_TTL_MS);
  const id = await withTenantTransaction(ctx.tenant.id, async (tx) => {
    let cartId: string;
    if (existingCart) {
      cartId = existingCart.id;
      await tx.cart.update({ where: { id: cartId }, data: { expiresAt } });
    } else {
      const created = await tx.cart.create({
        data: { tenantId: ctx.tenant.id, tokenHash: hash(newToken!), currency: ctx.tenant.currency, expiresAt, customerId: ctx.customer?.id ?? null },
        select: { id: true },
      });
      cartId = created.id;
    }
    const existing = await tx.cartItem.findFirst({ where: { cartId, productId: product.id, variantId: variant?.id ?? null } });
    const quantity = Math.min((existing?.quantity ?? 0) + input.quantity, MAX_LINE_QUANTITY);
    const stock = stockOf(product, variant ?? null);
    if (stock !== null && stock < quantity) {
      throw new AppError('OUT_OF_STOCK', stock === 0 ? 'This is out of stock' : `Only ${stock} left`, { available: stock });
    }
    if (existing) {
      await tx.cartItem.update({ where: { id: existing.id }, data: { quantity } });
    } else {
      if ((await tx.cartItem.count({ where: { cartId } })) >= MAX_CART_LINES) {
        throw new AppError('BUSINESS_RULE', `A cart can hold up to ${MAX_CART_LINES} different items`);
      }
      await tx.cartItem.create({ data: { tenantId: ctx.tenant.id, cartId, productId: product.id, variantId: variant?.id ?? null, quantity } });
    }
    return cartId;
  });
  return { cart: summarize(await priceLines(ctx, storage, id), ctx.tenant.currency), newToken };
}

async function ownLine(ctx: ServiceContext, token: string | undefined, itemId: string) {
  const cart = await findCart(ctx, token);
  const line = cart ? await ctx.db.cartItem.findFirst({ where: { id: itemId, cartId: cart.id } }) : null;
  if (!cart || !line) throw new AppError('NOT_FOUND', 'Not found');
  return { cart, line };
}

/** Lowering is always allowed; raising is checked against stock. */
export async function setQuantity(ctx: ServiceContext, storage: ObjectStorage | null, token: string | undefined, itemId: string, quantity: number): Promise<CartResponse> {
  const { cart, line } = await ownLine(ctx, token, itemId);
  if (quantity > line.quantity) {
    const [priced] = (await priceLines(ctx, storage, cart.id)).filter((l) => l.id === itemId);
    if (priced?.available !== null && priced?.available !== undefined && priced.available < quantity) {
      throw new AppError('OUT_OF_STOCK', priced.available === 0 ? 'This is out of stock' : `Only ${priced.available} left`, { available: priced.available });
    }
  }
  await ctx.db.cartItem.update({ where: { id: itemId }, data: { quantity } });
  return summarize(await priceLines(ctx, storage, cart.id), ctx.tenant.currency);
}

export async function removeItem(ctx: ServiceContext, storage: ObjectStorage | null, token: string | undefined, itemId: string): Promise<CartResponse> {
  const { cart } = await ownLine(ctx, token, itemId);
  await ctx.db.cartItem.delete({ where: { id: itemId } });
  return summarize(await priceLines(ctx, storage, cart.id), ctx.tenant.currency);
}
