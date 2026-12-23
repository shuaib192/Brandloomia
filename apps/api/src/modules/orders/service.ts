// Orders and customers in the dashboard (SHOP-4, SHOP-7). Reading needs `orders.view` (or
// `orders.manage`); changing an order needs `orders.manage`. Status changes are OrderEvent rows.
import { withTenantTransaction, type OrderStatus, type Prisma } from '@brandloomia/db';
import type { CustomerDetail, CustomerListQuery, CustomerSummary, OrderDetail, OrderListQuery, UpdateOrderStatusInput } from '@brandloomia/shared';
import type { ServiceContext } from '../../lib/context.js';
import { AppError } from '../../lib/errors.js';
import { sendOrderStatusEmail } from './emails.js';
import { orderInclude, toOrderDetail, toOrderSummary } from './present.js';

const detailInclude = {
  ...orderInclude,
  payments: { orderBy: { createdAt: 'asc' as const } },
  events: { orderBy: [{ createdAt: 'asc' as const }, { id: 'asc' as const }] },
} satisfies Prisma.OrderInclude;
const countItems = { items: { select: { quantity: true } } };
const PAID_STATES: OrderStatus[] = ['paid', 'paid_needs_attention', 'processing', 'shipped', 'delivered'];

/** SHOP-4 workflow: forward only, from paid on; only unpaid orders can be cancelled. */
const NEXT: Record<OrderStatus, OrderStatus[]> = {
  pending: ['cancelled'],
  paid: ['processing', 'shipped', 'delivered'],
  paid_needs_attention: ['processing', 'shipped', 'delivered'],
  processing: ['shipped', 'delivered'],
  shipped: ['delivered'],
  delivered: [],
  cancelled: [],
  refunded: [],
};

export async function listOrders(ctx: ServiceContext, query: OrderListQuery) {
  const number = query.q && /^#?\d+$/.test(query.q) ? Number(query.q.replace('#', '')) : null;
  const rows = await ctx.db.order.findMany({
    where: {
      deletedAt: null,
      ...(query.status ? { status: query.status } : {}),
      ...(query.q
        ? {
            OR: [
              ...(number !== null && number <= 2_147_483_647 ? [{ number }] : []),
              { email: { contains: query.q, mode: 'insensitive' as const } },
              { name: { contains: query.q, mode: 'insensitive' as const } },
            ],
          }
        : {}),
    },
    include: countItems,
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    take: query.limit + 1,
    ...(query.cursor ? { cursor: { id: query.cursor }, skip: 1 } : {}),
  });
  const page = rows.slice(0, query.limit);
  return { items: page.map(toOrderSummary), nextCursor: rows.length > query.limit ? (page.at(-1)?.id ?? null) : null };
}

async function load(tx: Prisma.TransactionClient, id: string) {
  const order = await tx.order.findFirst({ where: { id, deletedAt: null }, include: detailInclude });
  if (!order) throw new AppError('NOT_FOUND', 'Not found');
  return order;
}

export async function getOrder(ctx: ServiceContext, id: string): Promise<OrderDetail> {
  return toOrderDetail(await withTenantTransaction(ctx.tenant.id, (tx) => load(tx, id)));
}

export async function updateStatus(ctx: ServiceContext, id: string, input: UpdateOrderStatusInput): Promise<OrderDetail> {
  const { order, changed } = await withTenantTransaction(ctx.tenant.id, async (tx) => {
    const [locked] = await tx.$queryRaw<{ id: string }[]>`SELECT "id" FROM "Order" WHERE "id" = ${id}::uuid AND "deletedAt" IS NULL FOR UPDATE`;
    if (!locked) throw new AppError('NOT_FOUND', 'Not found');
    const current = await load(tx, id);
    if (current.status === input.status) return { order: current, changed: false };
    if (!NEXT[current.status].includes(input.status)) {
      const why = input.status === 'cancelled' ? 'Only unpaid orders can be cancelled. Paid orders need a refund (not available yet).' : `A ${current.status.replaceAll('_', ' ')} order can't become ${input.status}.`;
      throw new AppError('BUSINESS_RULE', why);
    }
    const now = new Date();
    await tx.order.update({
      where: { id },
      data: {
        status: input.status,
        ...(input.trackingNumber !== undefined ? { trackingNumber: input.trackingNumber } : {}),
        ...(input.status === 'shipped' ? { shippedAt: now } : {}),
        ...(input.status === 'delivered' ? { deliveredAt: now, ...(current.shippedAt ? {} : { shippedAt: now }) } : {}),
        ...(input.status === 'cancelled' ? { cancelledAt: now } : {}),
      },
    });
    await tx.orderEvent.create({
      data: { tenantId: ctx.tenant.id, orderId: id, type: 'status_changed', fromStatus: current.status, toStatus: input.status, note: input.note ?? null, actorType: 'user', actorId: ctx.user?.id ?? null },
    });
    return { order: await load(tx, id), changed: true };
  });
  if (changed && (order.status === 'shipped' || order.status === 'delivered' || order.status === 'cancelled')) {
    await sendOrderStatusEmail(ctx.tenant.id, order, order.status, ctx.log);
  }
  return toOrderDetail(order);
}

/** A tenant-only note. The latest becomes the order's `internalNote`. */
export async function addNote(ctx: ServiceContext, id: string, note: string): Promise<OrderDetail> {
  return withTenantTransaction(ctx.tenant.id, async (tx) => {
    await load(tx, id);
    await tx.order.update({ where: { id }, data: { internalNote: note } });
    await tx.orderEvent.create({ data: { tenantId: ctx.tenant.id, orderId: id, type: 'note', note, actorType: 'user', actorId: ctx.user?.id ?? null } });
    return toOrderDetail(await load(tx, id));
  });
}

// ─── Customers (SHOP-7) ──────────────────────────────────────────────────────

async function spend(ctx: ServiceContext, customerIds: string[]): Promise<Map<string, { count: number; total: number }>> {
  if (customerIds.length === 0) return new Map();
  const rows = await ctx.db.order.groupBy({
    by: ['customerId'],
    where: { customerId: { in: customerIds }, status: { in: PAID_STATES }, deletedAt: null },
    _count: { _all: true },
    _sum: { totalMinor: true },
  });
  return new Map(rows.map((r) => [r.customerId ?? '', { count: r._count._all, total: r._sum.totalMinor ?? 0 }]));
}

type CustomerRow = { id: string; email: string; name: string | null; phone: string | null; emailVerifiedAt: Date | null; acceptsMarketing: boolean; createdAt: Date };
function toCustomer(c: CustomerRow, s: { count: number; total: number } | undefined): CustomerSummary {
  return {
    id: c.id,
    email: c.email,
    name: c.name,
    phone: c.phone,
    emailVerified: c.emailVerifiedAt !== null,
    acceptsMarketing: c.acceptsMarketing,
    orderCount: s?.count ?? 0,
    totalSpentMinor: s?.total ?? 0,
    createdAt: c.createdAt.toISOString(),
  };
}

export async function listCustomers(ctx: ServiceContext, query: CustomerListQuery) {
  const rows = await ctx.db.customer.findMany({
    where: {
      deletedAt: null,
      ...(query.q ? { OR: [{ email: { contains: query.q, mode: 'insensitive' } }, { name: { contains: query.q, mode: 'insensitive' } }] } : {}),
    },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    take: query.limit + 1,
    ...(query.cursor ? { cursor: { id: query.cursor }, skip: 1 } : {}),
  });
  const page = rows.slice(0, query.limit);
  const totals = await spend(ctx, page.map((c) => c.id));
  return { items: page.map((c) => toCustomer(c, totals.get(c.id))), nextCursor: rows.length > query.limit ? (page.at(-1)?.id ?? null) : null };
}

export async function getCustomer(ctx: ServiceContext, id: string): Promise<CustomerDetail> {
  const c = await ctx.db.customer.findFirst({ where: { id, deletedAt: null }, include: { addresses: { orderBy: [{ isDefault: 'desc' }, { createdAt: 'asc' }] } } });
  if (!c) throw new AppError('NOT_FOUND', 'Not found');
  const [totals, orders] = await Promise.all([
    spend(ctx, [id]),
    ctx.db.order.findMany({ where: { customerId: id, deletedAt: null }, include: countItems, orderBy: { createdAt: 'desc' }, take: 10 }),
  ]);
  return {
    ...toCustomer(c, totals.get(id)),
    addresses: c.addresses.map((a) => ({
      id: a.id,
      label: a.label,
      isDefault: a.isDefault,
      name: a.name,
      phone: a.phone,
      line1: a.line1,
      line2: a.line2,
      city: a.city,
      state: a.state,
      postalCode: a.postalCode,
      country: a.country,
    })),
    recentOrders: orders.map(toOrderSummary),
  };
}
