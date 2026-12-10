// Platform billing (BILL-2, BILL-4): a tenant pays Brandloomia for a plan.
// docs/architecture/PAYMENTS.md#platform-billing-flow
import { z } from 'zod';
import { PlanKey } from './plans.js';

/**
 * Our payment references. One webhook route receives every Paystack event and routes it by
 * prefix (PAYMENTS.md#tenant-commerce-flow).
 */
export const REFERENCE_PREFIX = {
  subscription: 'BL-SUB-',
  order: 'BL-ORD-',
  booking: 'BL-BKG-',
  donation: 'BL-DON-',
} as const;

/** One plan term from `from`: calendar month or year, in UTC. */
export function addTerm(from: Date, term: 'monthly' | 'yearly'): Date {
  const d = new Date(from);
  if (term === 'yearly') d.setUTCFullYear(d.getUTCFullYear() + 1);
  else d.setUTCMonth(d.getUTCMonth() + 1);
  return d;
}

export const CheckoutInput = z.object({ planKey: PlanKey }).meta({ id: 'CheckoutInput' });
export type CheckoutInput = z.infer<typeof CheckoutInput>;

export const InvoiceStatus = z.enum(['pending', 'paid', 'failed', 'cancelled']);

export const InvoiceResponse = z
  .object({
    id: z.uuid(),
    /** Our payment reference; the return page polls GET /billing/invoices/:reference with it. */
    reference: z.string(),
    /** Human invoice number, assigned when paid (BL-2026-000123). */
    number: z.string().nullable(),
    status: InvoiceStatus,
    planKey: z.string(),
    planName: z.string(),
    amountMinor: z.number().int(),
    currency: z.string(),
    periodStart: z.iso.datetime().nullable(),
    periodEnd: z.iso.datetime().nullable(),
    channel: z.string().nullable(),
    paidAt: z.iso.datetime().nullable(),
    createdAt: z.iso.datetime(),
  })
  .meta({ id: 'Invoice' });
export type InvoiceResponse = z.infer<typeof InvoiceResponse>;
export const InvoiceList = z.object({ items: z.array(InvoiceResponse), nextCursor: z.uuid().nullable() }).meta({ id: 'InvoiceList' });

export const CheckoutResponse = z
  .object({
    invoice: InvoiceResponse,
    /** Send the browser here (Paystack's payment page). */
    redirectUrl: z.url(),
  })
  .meta({ id: 'CheckoutResponse' });
export type CheckoutResponse = z.infer<typeof CheckoutResponse>;
