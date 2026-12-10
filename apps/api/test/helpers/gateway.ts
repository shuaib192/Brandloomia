// A fake Paystack for tests (PAYMENTS.md#testing-payments): records initializations, lets a
// test decide what verifyPayment answers, and signs webhook bodies with the real HMAC check.
import { createHmac } from 'node:crypto';
import type { InitializeInput, PaymentGateway, VerifiedPayment } from '../../src/payments/gateway.js';
import { createPaystackGateway } from '../../src/payments/paystack.js';

export const FAKE_SECRET = 'sk_test_fake_secret_for_tests';

export function createFakeGateway() {
  const real = createPaystackGateway({ secretKey: FAKE_SECRET, baseUrl: 'http://paystack.invalid' });
  const verified = new Map<string, VerifiedPayment>();
  const initialized: InitializeInput[] = [];
  const state = { failInitialize: false, failVerify: false };
  let n = 0;

  const gateway: PaymentGateway = {
    provider: 'paystack',
    async initializePayment(input) {
      if (state.failInitialize) throw new Error('paystack down');
      initialized.push(input);
      return { redirectUrl: `https://checkout.paystack.test/${input.reference}` };
    },
    async verifyPayment(reference) {
      if (state.failVerify) throw new Error('paystack verify down');
      return verified.get(reference) ?? { status: 'pending', amountMinor: 0, currency: 'NGN', providerRef: 'none', channel: 'other', feesMinor: 0, paidAt: null };
    },
    verifyWebhook: (signature, raw) => real.verifyWebhook(signature, raw),
    parseWebhook: (raw) => real.parseWebhook(raw),
  };

  return {
    gateway,
    initialized,
    state,
    /** What Paystack's verify will say about this reference. */
    pay(reference: string, overrides: Partial<VerifiedPayment> = {}) {
      const init = initialized.find((i) => i.reference === reference);
      n += 1;
      verified.set(reference, {
        status: 'success',
        amountMinor: init?.amountMinor ?? 0,
        currency: init?.currency ?? 'NGN',
        providerRef: `trx_${Date.now()}_${n}`,
        channel: 'card',
        feesMinor: 100,
        paidAt: new Date(),
        ...overrides,
      });
    },
    /** A charge.success body for this reference, with card details Paystack would include. */
    chargeSuccess(reference: string, extra: Record<string, unknown> = {}) {
      return JSON.stringify({
        event: 'charge.success',
        data: { id: Math.floor(Math.random() * 1e9), reference, status: 'success', amount: 500000, currency: 'NGN', channel: 'card', authorization: { last4: '4081', bin: '408408' }, customer: { email: 'owner@example.test' }, ...extra },
      });
    },
    sign: (body: string) => createHmac('sha512', FAKE_SECRET).update(body).digest('hex'),
  };
}
