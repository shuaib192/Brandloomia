// BILL-2: subscription checkout (PAYMENTS.md#platform-billing-flow). This only starts a
// payment. Nothing is activated here or by the browser's return; only the verified webhook
// does that (fulfil-service.ts, PAYMENTS.md rule 1).
import { randomUUID } from 'node:crypto';
import { getPrisma, withTenantTransaction, type Plan, type SubscriptionInvoice } from '@brandloomia/db';
import { REFERENCE_PREFIX, toPage, type CheckoutInput, type CheckoutResponse, type InvoiceResponse } from '@brandloomia/shared';
import type { ServiceContext } from '../../lib/context.js';
import { AppError } from '../../lib/errors.js';
import type { PaymentGateway } from '../../payments/gateway.js';

type InvoiceRow = SubscriptionInvoice & { plan: Pick<Plan, 'key' | 'name'> };
const withPlan = { plan: { select: { key: true, name: true } } } as const;

export function toInvoiceResponse(i: InvoiceRow): InvoiceResponse {
  return {
    id: i.id,
    reference: i.reference,
    number: i.number,
    status: i.status,
    planKey: i.plan.key,
    planName: i.plan.name,
    amountMinor: i.amountMinor,
    currency: i.currency,
    periodStart: i.periodStart?.toISOString() ?? null,
    periodEnd: i.periodEnd?.toISOString() ?? null,
    channel: i.channel,
    paidAt: i.paidAt?.toISOString() ?? null,
    createdAt: i.createdAt.toISOString(),
  };
}

export function requireGateway(gateway: PaymentGateway | null): PaymentGateway {
  if (!gateway) throw new AppError('SERVICE_UNAVAILABLE', 'Payments are not configured');
  return gateway;
}

export async function startCheckout(
  ctx: ServiceContext,
  gateway: PaymentGateway | null,
  appUrl: string,
  input: CheckoutInput,
): Promise<CheckoutResponse> {
  const gw = requireGateway(gateway);
  if (!ctx.user) throw new AppError('UNAUTHENTICATED', 'Log in to continue');
  // Only plans on the pricing page can be bought; private plans are assigned by an admin (BILL-6).
  const plan = await getPrisma().plan.findUnique({ where: { key: input.planKey } });
  if (!plan || !plan.isActive || !plan.isPublic) {
    throw new AppError('VALIDATION_FAILED', 'Unknown plan', { fieldErrors: { planKey: ['Unknown plan'] } });
  }
  if (plan.priceMinor <= 0) throw new AppError('BUSINESS_RULE', 'This plan is free; there is nothing to pay');

  const reference = `${REFERENCE_PREFIX.subscription}${randomUUID()}`;
  // Amount and currency are fixed now, from the database; the webhook must confirm exactly
  // these (PAYMENTS.md rule 3).
  const invoice = await withTenantTransaction(ctx.tenant.id, (tx) =>
    tx.subscriptionInvoice.create({
      data: {
        tenantId: ctx.tenant.id,
        planId: plan.id,
        reference,
        subtotalMinor: plan.priceMinor,
        amountMinor: plan.priceMinor,
        currency: plan.currency,
      },
      include: withPlan,
    }),
  );

  try {
    const { redirectUrl } = await gw.initializePayment({
      amountMinor: invoice.amountMinor,
      currency: invoice.currency,
      email: ctx.user.email,
      reference,
      // The return page only polls GET /billing/invoices/:reference; it never activates anything.
      callbackUrl: `${appUrl}/billing/return?ref=${encodeURIComponent(reference)}`,
      metadata: { tenantId: ctx.tenant.id, invoiceId: invoice.id, planKey: plan.key },
    });
    ctx.log.info({ invoiceId: invoice.id, planKey: plan.key }, 'checkout started');
    return { invoice: toInvoiceResponse(invoice), redirectUrl };
  } catch (err) {
    ctx.log.error({ err, invoiceId: invoice.id }, 'payment initialize failed');
    await ctx.db.subscriptionInvoice.update({ where: { id: invoice.id }, data: { status: 'cancelled' } });
    throw new AppError('SERVICE_UNAVAILABLE', 'The payment provider is not available right now. Please try again.');
  }
}

export async function listInvoices(ctx: ServiceContext, query: { cursor?: string | undefined; limit: number }) {
  const rows = await ctx.db.subscriptionInvoice.findMany({
    include: withPlan,
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    take: query.limit + 1,
    ...(query.cursor ? { cursor: { id: query.cursor }, skip: 1 } : {}),
  });
  const page = toPage(rows, query.limit);
  return { items: page.items.map(toInvoiceResponse), nextCursor: page.nextCursor };
}

/** The return page polls this until `status` is `paid` (or `failed`). */
export async function getInvoice(ctx: ServiceContext, reference: string): Promise<InvoiceResponse> {
  const invoice = await ctx.db.subscriptionInvoice.findFirst({ where: { reference }, include: withPlan });
  if (!invoice) throw new AppError('NOT_FOUND', 'Not found');
  return toInvoiceResponse(invoice);
}
