// BILL-2 fulfilment: called by the Paystack webhook (modules/webhooks) after the signature
// check, with the result of a server-side verifyPayment. PAYMENTS.md#platform-billing-flow
// steps 7-9. Idempotent: a paid invoice is never fulfilled twice (rule 2).
import { getPrisma, withTenantTransaction } from '@brandloomia/db';
import { addTerm, formatMinor, jobId } from '@brandloomia/shared';
import type { FastifyBaseLogger } from 'fastify';
import { writeAuditLog } from '../../lib/audit.js';
import { invalidateEntitlement } from '../../lib/entitlement.js';
import { enqueue } from '../../lib/queue.js';
import type { VerifiedPayment } from '../../payments/gateway.js';

const CURRENT = ['trialing', 'active', 'past_due'] as const;

export type FulfilOutcome = 'paid' | 'already-paid' | 'not-paid' | 'mismatch' | 'unknown-invoice';

/**
 * Renewal and plan change (Proposed, PAYMENTS.md#renewals): paying for the plan you're on
 * extends it from whichever is later, now or its current end, so paying early loses nothing.
 * Paying for a different plan starts it now and cancels the current membership (no proration).
 */
export async function fulfilSubscription(
  tenantId: string,
  reference: string,
  verified: VerifiedPayment,
  log: FastifyBaseLogger,
): Promise<FulfilOutcome> {
  const result = await withTenantTransaction(tenantId, async (tx) => {
    // Lock the invoice: two deliveries of the same payment can't both fulfil it.
    const [locked] = await tx.$queryRaw<{ id: string }[]>`SELECT "id" FROM "SubscriptionInvoice" WHERE "reference" = ${reference} FOR UPDATE`;
    if (!locked) return { outcome: 'unknown-invoice' as const };
    const invoice = await tx.subscriptionInvoice.findUniqueOrThrow({ where: { id: locked.id }, include: { plan: true } });
    if (invoice.status === 'paid') return { outcome: 'already-paid' as const };

    if (verified.status === 'pending') return { outcome: 'not-paid' as const };
    if (verified.status === 'failed') {
      await tx.subscriptionInvoice.update({ where: { id: invoice.id }, data: { status: 'failed' } });
      return { outcome: 'not-paid' as const };
    }

    // Rule 3: what the provider verified must be exactly what we asked for.
    if (verified.amountMinor !== invoice.amountMinor || verified.currency !== invoice.currency) {
      await writeAuditLog(
        {
          action: 'billing.payment.mismatch',
          actorType: 'system',
          tenantId,
          targetType: 'subscription_invoice',
          targetId: invoice.id,
          metadata: {
            expectedMinor: invoice.amountMinor,
            expectedCurrency: invoice.currency,
            verifiedMinor: verified.amountMinor,
            verifiedCurrency: verified.currency,
            providerRef: verified.providerRef,
          },
        },
        tx,
      );
      return { outcome: 'mismatch' as const };
    }

    const now = verified.paidAt ?? new Date();
    const plan = invoice.plan;
    const current = await tx.membership.findFirst({ where: { status: { in: [...CURRENT] } }, orderBy: { createdAt: 'desc' } });

    let membershipId: string;
    let periodStart: Date;
    let periodEnd: Date;
    if (current && current.planId === plan.id) {
      periodStart = current.expiresAt > now ? current.expiresAt : now;
      periodEnd = addTerm(periodStart, plan.term);
      await tx.membership.update({ where: { id: current.id }, data: { status: 'active', expiresAt: periodEnd } });
      membershipId = current.id;
    } else {
      await tx.membership.updateMany({ where: { status: { in: [...CURRENT] } }, data: { status: 'cancelled', cancelledAt: now } });
      periodStart = now;
      periodEnd = addTerm(now, plan.term);
      const created = await tx.membership.create({
        data: { tenantId, planId: plan.id, status: 'active', source: 'checkout', startsAt: now, expiresAt: periodEnd },
      });
      membershipId = created.id;
    }

    const [seq] = await tx.$queryRaw<{ n: bigint }[]>`SELECT nextval('subscription_invoice_number_seq') AS n`;
    const number = `BL-${now.getUTCFullYear()}-${String(seq?.n ?? 0).padStart(6, '0')}`;
    await tx.subscriptionInvoice.update({
      where: { id: invoice.id },
      data: {
        status: 'paid',
        number,
        membershipId,
        periodStart,
        periodEnd,
        providerRef: verified.providerRef,
        channel: verified.channel,
        paidAt: now,
      },
    });
    await writeAuditLog(
      {
        action: 'billing.subscription.paid',
        actorType: 'system',
        tenantId,
        targetType: 'subscription_invoice',
        targetId: invoice.id,
        metadata: { planKey: plan.key, membershipId, number, periodEnd: periodEnd.toISOString() },
      },
      tx,
    );
    return { outcome: 'paid' as const, invoiceId: invoice.id, number, planName: plan.name, amountMinor: invoice.amountMinor, currency: invoice.currency, periodEnd };
  });

  if (result.outcome === 'mismatch') {
    // An alert: Sentry picks up error logs. Nothing was fulfilled.
    log.error({ tenantId, reference }, 'subscription payment amount/currency mismatch: not fulfilled');
  }
  if (result.outcome !== 'paid') return result.outcome;

  invalidateEntitlement(tenantId);
  await sendReceipt(tenantId, result, log);
  return 'paid';
}

/** Receipt to the tenant's owner(s), after the commit. BILL-4's PDF comes later (TECH-STACK: Proposed). */
async function sendReceipt(
  tenantId: string,
  paid: { invoiceId: string; number: string; planName: string; amountMinor: number; currency: string; periodEnd: Date },
  log: FastifyBaseLogger,
): Promise<void> {
  const owners = await getPrisma().tenantMember.findMany({ where: { tenantId, role: 'owner' }, select: { user: { select: { email: true } } } });
  const until = paid.periodEnd.toISOString().slice(0, 10);
  for (const { user } of owners) {
    try {
      await enqueue(
        'email.send',
        {
          to: user.email,
          subject: `Payment received: ${paid.planName} (${paid.number})`,
          text: [
            `Thanks, we've received your payment of ${formatMinor(paid.amountMinor, paid.currency)} for the ${paid.planName} plan.`,
            '',
            `Invoice: ${paid.number}`,
            `Your plan is active until ${until}.`,
          ].join('\n'),
        },
        // One receipt per invoice per owner, however many times the webhook arrives.
        { jobId: jobId('receipt', paid.invoiceId, user.email) },
      );
    } catch (err) {
      log.error({ err, tenantId, invoiceId: paid.invoiceId }, 'could not enqueue receipt email');
    }
  }
}
