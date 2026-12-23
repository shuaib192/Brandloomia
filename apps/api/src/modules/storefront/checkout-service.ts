// Storefront checkout (SHOP-3, PAYMENTS.md#tenant-commerce-flow step 1). Re-prices the cart from
// the database, creates a pending order with its totals fixed, then sends the customer to
// Paystack with the tenant's subaccount and the platform commission (ADR-0007). Nothing is
// reserved and nothing is paid here: only the verified webhook marks the order paid.
import { randomUUID } from 'node:crypto';
import { withTenantTransaction, type Prisma } from '@brandloomia/db';
import { REFERENCE_PREFIX, type StorefrontCheckoutInput, type StorefrontCheckoutResponse } from '@brandloomia/shared';
import type { ServiceContext } from '../../lib/context.js';
import { AppError } from '../../lib/errors.js';
import type { ObjectStorage } from '../../lib/storage.js';
import type { PaymentGateway } from '../../payments/gateway.js';
import { orderInclude, toStorefrontOrder } from '../orders/present.js';
import { commissionBps, requireGateway } from '../shop/payout-service.js';
import { shippingPrice, zoneCovers } from '../shop/shipping-service.js';
import { findCart, priceLines } from './cart-service.js';

const FIRST_ORDER_NUMBER = 1001;

/** Our commission on a sale: the plan's rate, rounded down (BILL-7). */
export const commissionOf = (totalMinor: number, bps: number) => Math.floor((totalMinor * bps) / 10_000);

/** Per-tenant order numbers (#1001, #1002…), serialised per tenant. */
async function nextOrderNumber(tx: Prisma.TransactionClient, tenantId: string): Promise<number> {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`order-number:${tenantId}`}, 0))`;
  const { _max } = await tx.order.aggregate({ _max: { number: true } });
  return (_max.number ?? FIRST_ORDER_NUMBER - 1) + 1;
}

export async function checkout(
  ctx: ServiceContext,
  deps: { gateway: PaymentGateway | null; storage: ObjectStorage | null; storeUrl: string },
  cartToken: string | undefined,
  input: StorefrontCheckoutInput,
): Promise<StorefrontCheckoutResponse> {
  const gateway = requireGateway(deps.gateway);

  // ADR-0007: selling needs a verified payout account with a Paystack subaccount.
  const payout = await ctx.db.tenantPayoutAccount.findFirst({ select: { status: true, paystackSubaccountCode: true } });
  if (payout?.status !== 'verified' || !payout.paystackSubaccountCode) {
    throw new AppError('STORE_NOT_ACCEPTING_PAYMENTS', "This store isn't accepting payments yet");
  }

  const cart = await findCart(ctx, cartToken);
  const lines = cart ? await priceLines(ctx, deps.storage, cart.id) : [];
  if (lines.length === 0) throw new AppError('BUSINESS_RULE', 'Your cart is empty');
  const problems = lines.filter((l) => l.problem !== null).map((l) => ({ id: l.id, problem: l.problem, available: l.available }));
  if (problems.some((p) => p.problem === 'unavailable')) {
    throw new AppError('BUSINESS_RULE', 'Some items are no longer available. Remove them to continue.', { items: problems });
  }
  if (problems.length) throw new AppError('OUT_OF_STOCK', 'Some items have less stock than you asked for', { items: problems });

  const subtotalMinor = lines.reduce((n, l) => n + l.totalMinor, 0);
  const requiresShipping = lines.some((l) => l.requiresShipping);

  let shipping: { id: string; name: string; priceMinor: number } | null = null;
  if (requiresShipping) {
    if (!input.shippingAddress) throw new AppError('VALIDATION_FAILED', 'Enter a delivery address', { fieldErrors: { shippingAddress: ['Required'] } });
    if (!input.shippingMethodId) throw new AppError('VALIDATION_FAILED', 'Choose a delivery option', { fieldErrors: { shippingMethodId: ['Required'] } });
    const method = await ctx.db.shippingMethod.findFirst({ where: { id: input.shippingMethodId, isActive: true, zone: { isActive: true } }, include: { zone: true } });
    if (!method || !zoneCovers(method.zone, input.shippingAddress.country, input.shippingAddress.state)) {
      throw new AppError('VALIDATION_FAILED', "This delivery option isn't available for your address", { fieldErrors: { shippingMethodId: ['Not available for this address'] } });
    }
    shipping = { id: method.id, name: method.name, priceMinor: shippingPrice(method, subtotalMinor) };
  }

  const totalMinor = subtotalMinor + (shipping?.priceMinor ?? 0);
  if (totalMinor <= 0) throw new AppError('BUSINESS_RULE', 'There is nothing to pay for');
  // ordersPerMonth is never enforced at checkout (PLANS-AND-GATING.md): the tenant is warned
  // after payment instead.
  const commissionMinor = commissionOf(totalMinor, await commissionBps(ctx.entitlement.planKey));

  const reference = `${REFERENCE_PREFIX.order}${randomUUID()}`;
  const order = await withTenantTransaction(ctx.tenant.id, async (tx) => {
    const created = await tx.order.create({
      data: {
        tenantId: ctx.tenant.id,
        number: await nextOrderNumber(tx, ctx.tenant.id),
        reference,
        customerId: ctx.customer?.id ?? null,
        email: input.email,
        name: input.name,
        phone: input.phone,
        currency: ctx.tenant.currency,
        subtotalMinor,
        shippingMinor: shipping?.priceMinor ?? 0,
        totalMinor,
        shippingMethodId: shipping?.id ?? null,
        shippingMethodName: shipping?.name ?? null,
        shippingAddress: requiresShipping && input.shippingAddress ? (input.shippingAddress as Prisma.InputJsonObject) : undefined,
        customerNote: input.customerNote,
        cartId: cart?.id ?? null,
        items: {
          create: lines.map((l) => ({
            tenantId: ctx.tenant.id,
            productId: l.productId,
            variantId: l.variantId,
            name: l.name,
            variantName: l.variantName,
            sku: l.sku,
            unitPriceMinor: l.unitPriceMinor,
            quantity: l.quantity,
            totalMinor: l.totalMinor,
            currency: ctx.tenant.currency,
          })),
        },
        events: { create: { tenantId: ctx.tenant.id, type: 'created', toStatus: 'pending', actorType: 'system' } },
      },
      include: orderInclude,
    });
    return created;
  });

  try {
    const { redirectUrl } = await gateway.initializePayment({
      amountMinor: totalMinor,
      currency: ctx.tenant.currency,
      email: input.email,
      reference,
      // The return page polls GET /storefront/orders/:reference; it never marks anything paid.
      callbackUrl: `${deps.storeUrl}/checkout/complete?reference=${encodeURIComponent(reference)}`,
      metadata: { tenantId: ctx.tenant.id, orderId: order.id },
      subaccount: payout.paystackSubaccountCode,
      transactionChargeMinor: commissionMinor,
      // The store pays Paystack's fee out of its share (PAYMENTS.md#payment-rows).
      bearer: 'subaccount',
    });
    ctx.log.info({ orderId: order.id, number: order.number }, 'storefront checkout started');
    return { order: toStorefrontOrder(order), redirectUrl };
  } catch (err) {
    ctx.log.error({ err, orderId: order.id }, 'payment initialize failed');
    await withTenantTransaction(ctx.tenant.id, async (tx) => {
      await tx.order.update({ where: { id: order.id }, data: { status: 'cancelled', cancelledAt: new Date() } });
      await tx.orderEvent.create({
        data: { tenantId: ctx.tenant.id, orderId: order.id, type: 'status_changed', fromStatus: 'pending', toStatus: 'cancelled', note: 'Payment could not be started', actorType: 'system' },
      });
    });
    throw new AppError('SERVICE_UNAVAILABLE', 'Payment is not available right now. Please try again.');
  }
}

/** The order-complete page polls this (the reference is unguessable). */
export async function getOrderByReference(ctx: ServiceContext, reference: string) {
  const order = await ctx.db.order.findFirst({ where: { reference, deletedAt: null }, include: orderInclude });
  if (!order) throw new AppError('NOT_FOUND', 'Not found');
  return toStorefrontOrder(order);
}

/** SHOP-7: a logged-in customer's own orders, newest first. */
export async function listCustomerOrders(ctx: ServiceContext, query: { cursor?: string | undefined; limit: number }) {
  if (!ctx.customer) throw new AppError('UNAUTHENTICATED', 'Log in to continue');
  const rows = await ctx.db.order.findMany({
    where: { customerId: ctx.customer.id, deletedAt: null },
    include: orderInclude,
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    take: query.limit + 1,
    ...(query.cursor ? { cursor: { id: query.cursor }, skip: 1 } : {}),
  });
  const page = rows.slice(0, query.limit);
  return { items: page.map(toStorefrontOrder), nextCursor: rows.length > query.limit ? (page.at(-1)?.id ?? null) : null };
}

/** Delivery options for an address, priced for the current cart. */
export async function shippingOptions(ctx: ServiceContext, storage: ObjectStorage | null, cartToken: string | undefined, country: string, state: string | undefined) {
  const cart = await findCart(ctx, cartToken);
  const lines = cart ? (await priceLines(ctx, storage, cart.id)).filter((l) => l.problem !== 'unavailable') : [];
  const subtotalMinor = lines.reduce((n, l) => n + l.totalMinor, 0);
  const zones = await ctx.db.shippingZone.findMany({
    where: { isActive: true },
    include: { methods: { where: { isActive: true }, orderBy: [{ position: 'asc' }, { id: 'asc' }] } },
    orderBy: [{ position: 'asc' }, { id: 'asc' }],
  });
  return {
    items: zones
      .filter((z) => zoneCovers(z, country, state))
      .flatMap((z) => z.methods)
      .map((m) => ({ id: m.id, name: m.name, description: m.description, priceMinor: shippingPrice(m, subtotalMinor), currency: m.currency, minDays: m.minDays, maxDays: m.maxDays })),
  };
}
