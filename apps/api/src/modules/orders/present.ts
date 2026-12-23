// Order shapes for the storefront (what the customer may see) and the dashboard.
import type { Order, OrderEvent, OrderItem, Payment, Prisma } from '@brandloomia/db';
import { Address, type OrderDetail, type OrderSummary, type StorefrontOrder } from '@brandloomia/shared';

export const orderInclude = { items: { orderBy: [{ createdAt: 'asc' as const }, { id: 'asc' as const }] } } satisfies Prisma.OrderInclude;
type WithItems = Order & { items: OrderItem[] };

const iso = (d: Date | null) => d?.toISOString() ?? null;
const addressOf = (value: Prisma.JsonValue | null) => (value === null ? null : Address.nullable().catch(null).parse(value));

const line = (i: OrderItem) => ({
  name: i.name,
  variantName: i.variantName,
  sku: i.sku,
  unitPriceMinor: i.unitPriceMinor,
  quantity: i.quantity,
  totalMinor: i.totalMinor,
});

export function toStorefrontOrder(o: WithItems): StorefrontOrder {
  return {
    reference: o.reference,
    number: o.number,
    status: o.status === 'paid_needs_attention' ? 'paid' : o.status,
    items: o.items.map(line),
    subtotalMinor: o.subtotalMinor,
    shippingMinor: o.shippingMinor,
    totalMinor: o.totalMinor,
    currency: o.currency,
    shippingMethodName: o.shippingMethodName,
    shippingAddress: addressOf(o.shippingAddress),
    trackingNumber: o.trackingNumber,
    createdAt: o.createdAt.toISOString(),
    paidAt: iso(o.paidAt),
  };
}

export function toOrderSummary(o: Order & { items: Pick<OrderItem, 'quantity'>[] }): OrderSummary {
  return {
    id: o.id,
    number: o.number,
    reference: o.reference,
    status: o.status,
    email: o.email,
    name: o.name,
    customerId: o.customerId,
    itemCount: o.items.reduce((n, i) => n + i.quantity, 0),
    totalMinor: o.totalMinor,
    currency: o.currency,
    createdAt: o.createdAt.toISOString(),
    paidAt: iso(o.paidAt),
  };
}

export function toOrderDetail(o: WithItems & { payments: Payment[]; events: OrderEvent[] }): OrderDetail {
  return {
    ...toOrderSummary(o),
    phone: o.phone,
    items: o.items.map((i) => ({ ...line(i), productId: i.productId, variantId: i.variantId })),
    subtotalMinor: o.subtotalMinor,
    shippingMinor: o.shippingMinor,
    discountMinor: o.discountMinor,
    taxMinor: o.taxMinor,
    shippingMethodName: o.shippingMethodName,
    shippingAddress: addressOf(o.shippingAddress),
    customerNote: o.customerNote,
    internalNote: o.internalNote,
    trackingNumber: o.trackingNumber,
    shippedAt: iso(o.shippedAt),
    deliveredAt: iso(o.deliveredAt),
    cancelledAt: iso(o.cancelledAt),
    payments: o.payments.map((p) => ({
      id: p.id,
      status: p.status,
      channel: p.channel,
      amountMinor: p.amountMinor,
      commissionMinor: p.commissionMinor,
      providerFeeMinor: p.providerFeeMinor,
      tenantAmountMinor: p.tenantAmountMinor,
      currency: p.currency,
      paidAt: iso(p.paidAt),
    })),
    events: o.events.map((e) => ({
      id: e.id,
      type: e.type,
      fromStatus: e.fromStatus,
      toStatus: e.toStatus,
      note: e.note,
      actorType: e.actorType,
      createdAt: e.createdAt.toISOString(),
    })),
  };
}
