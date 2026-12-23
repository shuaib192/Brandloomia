// Order fulfilment from the Paystack webhook (PAYMENTS.md#tenant-commerce-flow step 2). Runs
// after the signature check, with a server-side verifyPayment (rule 1). Idempotent: an order is
// paid once, and Payment is unique on (provider, providerRef) (rule 2).
//
// Stock moves only here, with a check (stock >= qty) under row locks. If anything ran out the
// money is still taken: nothing is decremented and the order becomes `paid_needs_attention` for
// the store to sort out with the customer.
import { getPrisma, withTenantTransaction, type Prisma } from '@brandloomia/db';
import type { FastifyBaseLogger } from 'fastify';
import { writeAuditLog } from '../../lib/audit.js';
import { getEntitlement } from '../../lib/entitlement.js';
import { countUsage } from '../../lib/plan-limits.js';
import type { VerifiedPayment } from '../../payments/gateway.js';
import { commissionOf } from '../storefront/checkout-service.js';
import { commissionBps } from '../shop/payout-service.js';
import { enqueueRevalidate } from '../site/publish-service.js';
import { sendOrderLimitWarning, sendOrderPaidEmails } from './emails.js';

export type OrderFulfilOutcome = 'paid' | 'paid-needs-attention' | 'already-paid' | 'not-paid' | 'mismatch' | 'unknown-order';

type Tx = Prisma.TransactionClient;
interface Need {
  table: 'Variant' | 'Product';
  id: string;
  quantity: number;
  productId: string;
}

/** Locks the stock rows, then decrements all of them, or none if any is short. */
async function takeStock(tx: Tx, needs: Need[]): Promise<{ short: boolean; productIds: string[] }> {
  const merged = new Map<string, Need>();
  for (const n of needs) {
    const key = `${n.table}:${n.id}`;
    const prev = merged.get(key);
    merged.set(key, prev ? { ...prev, quantity: prev.quantity + n.quantity } : n);
  }
  // Lock in a fixed order so two orders for the same items can't deadlock.
  const ordered = [...merged.values()].sort((a, b) => `${a.table}:${a.id}`.localeCompare(`${b.table}:${b.id}`));
  const stockById = new Map<string, number | null>();
  for (const n of ordered) {
    const rows =
      n.table === 'Variant'
        ? await tx.$queryRaw<{ stock: number | null }[]>`SELECT "stock" FROM "Variant" WHERE "id" = ${n.id}::uuid FOR UPDATE`
        : await tx.$queryRaw<{ stock: number | null }[]>`SELECT "stock" FROM "Product" WHERE "id" = ${n.id}::uuid FOR UPDATE`;
    // A deleted variant/product has no stock to take; the order line keeps its snapshot.
    stockById.set(`${n.table}:${n.id}`, rows[0]?.stock ?? null);
  }
  const tracked = ordered.filter((n) => stockById.get(`${n.table}:${n.id}`) !== null);
  if (tracked.some((n) => (stockById.get(`${n.table}:${n.id}`) ?? 0) < n.quantity)) return { short: true, productIds: [] };
  for (const n of tracked) {
    // The CHECK (stock >= 0) is the last line of defence; the lock above makes this exact.
    if (n.table === 'Variant') await tx.variant.update({ where: { id: n.id }, data: { stock: { decrement: n.quantity } } });
    else await tx.product.update({ where: { id: n.id }, data: { stock: { decrement: n.quantity } } });
  }
  return { short: false, productIds: [...new Set(tracked.map((n) => n.productId))] };
}

export async function fulfilOrder(tenantId: string, reference: string, verified: VerifiedPayment, log: FastifyBaseLogger): Promise<OrderFulfilOutcome> {
  const planKey = (await getEntitlement(tenantId)).planKey;
  const bps = await commissionBps(planKey);

  const result = await withTenantTransaction(tenantId, async (tx) => {
    const [locked] = await tx.$queryRaw<{ id: string }[]>`SELECT "id" FROM "Order" WHERE "reference" = ${reference} FOR UPDATE`;
    if (!locked) return { outcome: 'unknown-order' as const };
    const order = await tx.order.findUniqueOrThrow({ where: { id: locked.id }, include: { items: true } });
    // Already paid (or moved on since): nothing to do.
    if (order.status !== 'pending' && order.status !== 'cancelled') return { outcome: 'already-paid' as const };

    if (verified.status !== 'success') {
      if (verified.status === 'failed') {
        await tx.orderEvent.create({ data: { tenantId, orderId: order.id, type: 'payment_failed', note: 'Paystack reported the payment failed', actorType: 'system' } });
      }
      return { outcome: 'not-paid' as const };
    }

    // Rule 3: exactly what we asked for, or nothing happens.
    if (verified.amountMinor !== order.totalMinor || verified.currency !== order.currency) {
      await writeAuditLog(
        {
          action: 'shop.payment.mismatch',
          actorType: 'system',
          tenantId,
          targetType: 'order',
          targetId: order.id,
          metadata: { expectedMinor: order.totalMinor, expectedCurrency: order.currency, verifiedMinor: verified.amountMinor, verifiedCurrency: verified.currency, providerRef: verified.providerRef },
        },
        tx,
      );
      return { outcome: 'mismatch' as const };
    }

    if (await tx.payment.findFirst({ where: { provider: 'paystack', providerRef: verified.providerRef }, select: { id: true } })) {
      return { outcome: 'already-paid' as const };
    }
    const commissionMinor = verified.commissionMinor ?? commissionOf(verified.amountMinor, bps);
    const providerFeeMinor = verified.feesMinor;
    await tx.payment.create({
      data: {
        tenantId,
        orderId: order.id,
        provider: 'paystack',
        providerRef: verified.providerRef,
        reference,
        channel: verified.channel,
        status: 'success',
        amountMinor: verified.amountMinor,
        commissionMinor,
        providerFeeMinor,
        // The store bears Paystack's fee (bearer: subaccount).
        tenantAmountMinor: verified.subaccountMinor ?? verified.amountMinor - commissionMinor - providerFeeMinor,
        currency: verified.currency,
        paidAt: verified.paidAt ?? new Date(),
      },
    });

    const needs: Need[] = order.items.flatMap((i): Need[] => {
      if (i.variantId) return [{ table: 'Variant', id: i.variantId, quantity: i.quantity, productId: i.productId ?? i.variantId }];
      if (i.productId) return [{ table: 'Product', id: i.productId, quantity: i.quantity, productId: i.productId }];
      return [];
    });
    const stock = await takeStock(tx, needs);
    const wasCancelled = order.status === 'cancelled';
    const status = stock.short || wasCancelled ? ('paid_needs_attention' as const) : ('paid' as const);
    const paidAt = verified.paidAt ?? new Date();
    await tx.order.update({ where: { id: order.id }, data: { status, paidAt, ...(wasCancelled ? { cancelledAt: null } : {}) } });
    await tx.orderEvent.create({
      data: {
        tenantId,
        orderId: order.id,
        type: 'status_changed',
        fromStatus: order.status,
        toStatus: status,
        note: stock.short ? 'Paid, but some items ran out of stock: nothing was taken from stock' : wasCancelled ? 'Paid after the order was cancelled' : 'Payment verified',
        actorType: 'system',
      },
    });
    if (order.cartId) await tx.cart.updateMany({ where: { id: order.cartId, status: 'active' }, data: { status: 'converted' } });
    await writeAuditLog(
      { action: 'shop.order.paid', actorType: 'system', tenantId, targetType: 'order', targetId: order.id, metadata: { number: order.number, status, providerRef: verified.providerRef } },
      tx,
    );
    return { outcome: status === 'paid' ? ('paid' as const) : ('paid-needs-attention' as const), order: { ...order, status }, productIds: stock.productIds };
  });

  if (result.outcome === 'mismatch') log.error({ tenantId, reference }, 'order payment amount/currency mismatch: not fulfilled');
  if (result.outcome !== 'paid' && result.outcome !== 'paid-needs-attention') return result.outcome;

  // After the commit: emails, cached product pages (stock changed), the monthly limit warning.
  await sendOrderPaidEmails(tenantId, result.order, result.outcome === 'paid-needs-attention', log);
  if (result.productIds.length) await enqueueRevalidate({ log }, { tenantId, productIds: result.productIds });
  await warnIfOverOrderLimit(tenantId, log);
  return result.outcome;
}

async function warnIfOverOrderLimit(tenantId: string, log: FastifyBaseLogger): Promise<void> {
  try {
    const entitlement = await getEntitlement(tenantId);
    const limit = entitlement.limits.ordersPerMonth;
    if (limit === null) return;
    const tenant = await getPrisma().tenant.findUnique({ where: { id: tenantId }, select: { id: true, timezone: true } });
    if (!tenant) return;
    const used = await withTenantTransaction(tenantId, (tx) => countUsage(tx, tenant, 'ordersPerMonth'));
    if (used <= limit) return;
    const month = new Intl.DateTimeFormat('en-CA', { timeZone: tenant.timezone, year: 'numeric', month: '2-digit' }).format(new Date());
    await sendOrderLimitWarning(tenantId, limit, month, log);
  } catch (err) {
    log.error({ err, tenantId }, 'order limit check failed');
  }
}
