// The one Paystack webhook (PAYMENTS.md; ADR-0007). Every event is logged (rule 7) in
// WebhookEvent, deduped on (provider, eventId) (rule 2), and routed by our reference prefix.
// prismaAdmin is used only to find which tenant a reference belongs to; the work itself runs
// tenant-scoped (CLAUDE.md, MULTI-TENANCY.md#platform-level-access).
import { createHash } from 'node:crypto';
import { getPrisma, Prisma, type WebhookStatus } from '@brandloomia/db';
import { getPrismaAdmin } from '@brandloomia/db/admin';
import { REFERENCE_PREFIX } from '@brandloomia/shared';
import type { FastifyBaseLogger } from 'fastify';
import { AppError } from '../../lib/errors.js';
import type { GatewayEvent, PaymentGateway } from '../../payments/gateway.js';
import { fulfilSubscription } from '../billing/fulfil-service.js';
import { fulfilOrder } from '../orders/fulfil-service.js';

export type WebhookResult = { status: 200 | 401; outcome: string };

/** Paystack events carry no id, so the event id is a hash of the exact body. */
const eventIdOf = (rawBody: Buffer) => createHash('sha256').update(rawBody).digest('hex');

export async function handlePaystackWebhook(
  gateway: PaymentGateway | null,
  signature: string | undefined,
  rawBody: Buffer,
  log: FastifyBaseLogger,
): Promise<WebhookResult> {
  if (!gateway) throw new AppError('SERVICE_UNAVAILABLE', 'Payments are not configured');
  const signatureValid = gateway.verifyWebhook(signature, rawBody);

  let event: GatewayEvent;
  try {
    event = gateway.parseWebhook(rawBody);
  } catch {
    log.warn({ signatureValid }, 'webhook body is not a Paystack event');
    throw new AppError('VALIDATION_FAILED', 'Invalid webhook body');
  }

  const prisma = getPrisma(); // WebhookEvent is a platform table (no RLS)
  const eventId = eventIdOf(rawBody);
  const logFields = { eventType: event.type, reference: event.reference, signatureValid };

  let stored: { id: string; status: WebhookStatus; signatureValid: boolean };
  try {
    stored = await prisma.webhookEvent.create({
      data: {
        provider: 'paystack',
        eventId,
        eventType: event.type,
        reference: event.reference,
        signatureValid,
        status: signatureValid ? 'received' : 'ignored',
        payload: event.safePayload as Prisma.InputJsonObject,
        ...(signatureValid ? {} : { error: 'invalid signature', processedAt: new Date() }),
      },
      select: { id: true, status: true, signatureValid: true },
    });
  } catch (err) {
    if (!(err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002')) throw err;
    stored = await prisma.webhookEvent.findUniqueOrThrow({
      where: { provider_eventId: { provider: 'paystack', eventId } },
      select: { id: true, status: true, signatureValid: true },
    });
    if (!signatureValid) {
      log.warn({ ...logFields, webhookEventId: stored.id }, 'webhook signature invalid (repeat)');
      return { status: 401, outcome: 'invalid-signature' };
    }
    if (!stored.signatureValid) {
      // The same body arrived unsigned or badly signed before (a forgery attempt, or a key
      // fixed since). It must not block the genuine delivery: handle this one.
      stored = await prisma.webhookEvent.update({
        where: { id: stored.id },
        data: { signatureValid: true, status: 'received', error: null, processedAt: null },
        select: { id: true, status: true, signatureValid: true },
      });
    } else if (stored.status === 'processed' || stored.status === 'ignored') {
      // Re-delivery of something already handled: do nothing (rule 2). A delivery that failed
      // before (e.g. Paystack's verify was down) is processed again.
      log.info({ ...logFields, webhookEventId: stored.id }, 'webhook duplicate ignored');
      return { status: 200, outcome: 'duplicate' };
    }
  }

  if (!signatureValid) {
    log.warn({ ...logFields, webhookEventId: stored.id }, 'webhook signature invalid');
    return { status: 401, outcome: 'invalid-signature' };
  }

  const finish = (status: WebhookStatus, outcome: string, extra: { tenantId?: string; error?: string } = {}) =>
    prisma.webhookEvent.update({ where: { id: stored.id }, data: { status, processedAt: new Date(), ...extra } }).then(() => {
      log.info({ ...logFields, webhookEventId: stored.id, outcome }, 'webhook handled');
      return { status: 200 as const, outcome };
    });

  try {
    const reference = event.reference;
    if (event.type !== 'charge.success' || !reference) return await finish('ignored', 'unhandled-event');

    if (reference.startsWith(REFERENCE_PREFIX.subscription)) {
      // Cross-tenant lookup only: which tenant owns this reference.
      const invoice = await getPrismaAdmin().subscriptionInvoice.findUnique({ where: { reference }, select: { tenantId: true } });
      if (!invoice) return await finish('ignored', 'unknown-reference');
      await prisma.webhookEvent.update({ where: { id: stored.id }, data: { tenantId: invoice.tenantId } });
      // Rule 1: the webhook alone isn't proof; ask Paystack.
      const verified = await gateway.verifyPayment(reference);
      const outcome = await fulfilSubscription(invoice.tenantId, reference, verified, log);
      if (outcome === 'mismatch') return await finish('failed', outcome, { tenantId: invoice.tenantId, error: 'amount or currency mismatch' });
      return await finish('processed', outcome, { tenantId: invoice.tenantId });
    }

    if (reference.startsWith(REFERENCE_PREFIX.order)) {
      // Cross-tenant lookup only: which tenant owns this order. The work runs tenant-scoped.
      const order = await getPrismaAdmin().order.findUnique({ where: { reference }, select: { tenantId: true } });
      if (!order) return await finish('ignored', 'unknown-reference');
      await prisma.webhookEvent.update({ where: { id: stored.id }, data: { tenantId: order.tenantId } });
      const verified = await gateway.verifyPayment(reference);
      const outcome = await fulfilOrder(order.tenantId, reference, verified, log);
      if (outcome === 'mismatch') return await finish('failed', outcome, { tenantId: order.tenantId, error: 'amount or currency mismatch' });
      return await finish('processed', outcome, { tenantId: order.tenantId });
    }

    // BL-BKG/BL-DON arrive with bookings and donations (v1.1+).
    return await finish('ignored', 'unhandled-reference');
  } catch (err) {
    // Not marked processed, so Paystack's retry (it retries non-2xx) runs it again.
    await prisma.webhookEvent.update({ where: { id: stored.id }, data: { status: 'failed', error: err instanceof Error ? err.message.slice(0, 500) : 'error' } });
    log.error({ err, ...logFields, webhookEventId: stored.id }, 'webhook processing failed');
    throw err;
  }
}
