// Subscription checkout and the Paystack webhook (BILL-2, BILL-4). PAYMENTS.md rules:
// 1 only a verified webhook + verifyPayment changes state; 2 re-deliveries do nothing;
// 3 amount/currency must match; 4 raw-body signature.
import { getPrisma, withTenantTransaction } from '@brandloomia/db';
import { ErrorResponse, type CheckoutResponse, type InvoiceResponse, type MeResponse, type UsageResponse } from '@brandloomia/shared';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildTestApp, member, ROOT, sessionCookie, user } from './helpers/app.js';
import { client, GOOD_PASSWORD, uniqueEmail, uniqueSlug } from './helpers/auth.js';
import { createFakeGateway } from './helpers/gateway.js';

const fake = createFakeGateway();
let app: FastifyInstance;
beforeAll(async () => {
  app = await buildTestApp({ gateway: fake.gateway });
});
afterAll(() => app.close());

const errorOf = (res: { json: () => unknown }) => ErrorResponse.parse(res.json()).error;
const MONTH_MS = 28 * 24 * 60 * 60 * 1000;

async function publicPlan(priceMinor = 500_000, extra: { isPublic?: boolean; term?: 'monthly' | 'yearly' } = {}) {
  return getPrisma().plan.create({
    data: {
      key: `buy-${uniqueSlug()}`,
      name: 'Business',
      priceMinor,
      currency: 'NGN',
      term: extra.term ?? 'monthly',
      isPublic: extra.isPublic ?? true,
      features: { blog: true },
      limits: { pages: 10 },
    },
  });
}

async function owner({ verified = true } = {}) {
  const c = client(app);
  const res = await c.post('/auth/signup', { email: uniqueEmail(), password: GOOD_PASSWORD, tenant: { name: 'Ada Bakery', slug: uniqueSlug() } });
  expect(res.statusCode).toBe(201);
  const me = res.json<MeResponse>();
  if (verified) await getPrisma().user.update({ where: { id: me.user.id }, data: { emailVerifiedAt: new Date() } });
  return { c, tenantId: me.activeTenantId!, userId: me.user.id };
}

async function checkout(c: ReturnType<typeof client>, planKey: string) {
  const res = await c.post('/billing/checkout', { planKey });
  expect(res.statusCode).toBe(201);
  return res.json<CheckoutResponse>();
}

/** Paystack calling us (through Caddy on api-hooks.<root>). */
function webhook(body: string, signature: string | null = fake.sign(body)) {
  return app.inject({
    method: 'POST',
    url: '/webhooks/paystack',
    headers: { host: `api-hooks.${ROOT}`, 'content-type': 'application/json', ...(signature ? { 'x-paystack-signature': signature } : {}) },
    payload: body,
  });
}

/** Memberships other than the signup trial (every new business starts on one). */
const memberships = (tenantId: string) =>
  withTenantTransaction(tenantId, (tx) =>
    tx.membership.findMany({ where: { source: { not: 'trial' } }, orderBy: { createdAt: 'asc' }, include: { plan: { select: { key: true } } } }),
  );

describe('checkout → verified webhook → active plan (BILL-2)', () => {
  it('activates only on the verified webhook, once, and sends a receipt', async () => {
    const plan = await publicPlan();
    const o = await owner();
    const { invoice, redirectUrl } = await checkout(o.c, plan.key);
    expect(invoice).toMatchObject({ status: 'pending', amountMinor: 500_000, currency: 'NGN', planKey: plan.key, number: null });
    expect(invoice.reference).toMatch(/^BL-SUB-/);
    expect(redirectUrl).toContain(invoice.reference);
    expect(fake.initialized.at(-1)).toMatchObject({ amountMinor: 500_000, currency: 'NGN', callbackUrl: expect.stringContaining(`/billing/return?ref=${invoice.reference}`) });

    // The browser coming back says nothing: still pending, no plan.
    expect((await o.c.get(`/billing/invoices/${invoice.reference}`)).json<InvoiceResponse>().status).toBe('pending');
    expect((await o.c.get('/usage')).json<UsageResponse>().entitlement.planKey).not.toBe(plan.key);

    fake.pay(invoice.reference);
    const body = fake.chargeSuccess(invoice.reference);
    const res = await webhook(body);
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ received: true, outcome: 'paid' });

    const paid = (await o.c.get(`/billing/invoices/${invoice.reference}`)).json<InvoiceResponse>();
    expect(paid).toMatchObject({ status: 'paid', channel: 'card' });
    expect(paid.number).toMatch(/^BL-\d{4}-\d{6}$/);
    expect(new Date(paid.periodEnd!).getTime() - new Date(paid.periodStart!).getTime()).toBeGreaterThan(MONTH_MS);
    expect((await o.c.get('/usage')).json<UsageResponse>().entitlement).toMatchObject({ planKey: plan.key, status: 'active' });

    // Same delivery again: nothing changes (rule 2).
    expect((await webhook(body)).json()).toEqual({ received: true, outcome: 'duplicate' });
    const ms = await memberships(o.tenantId);
    expect(ms.filter((m) => m.status === 'active')).toHaveLength(1);

    const event = await getPrisma().webhookEvent.findFirst({ where: { reference: invoice.reference } });
    expect(event).toMatchObject({ status: 'processed', tenantId: o.tenantId, signatureValid: true });
    // Card and customer details are not stored (rule 7).
    expect(JSON.stringify(event!.payload)).not.toContain('4081');
    expect(JSON.stringify(event!.payload)).not.toContain('owner@example.test');
    expect(await getPrisma().auditLog.count({ where: { tenantId: o.tenantId, action: 'billing.subscription.paid' } })).toBe(1);
  });

  it('paying for the same plan again extends it from its end; another plan replaces it', async () => {
    const business = await publicPlan();
    const pro = await publicPlan(900_000, { term: 'yearly' });
    const o = await owner();
    for (let i = 0; i < 2; i += 1) {
      const { invoice } = await checkout(o.c, business.key);
      fake.pay(invoice.reference);
      await webhook(fake.chargeSuccess(invoice.reference));
    }
    let ms = await memberships(o.tenantId);
    expect(ms).toHaveLength(1);
    expect(ms[0]!.expiresAt.getTime() - ms[0]!.startsAt.getTime()).toBeGreaterThan(2 * MONTH_MS);

    const { invoice } = await checkout(o.c, pro.key);
    fake.pay(invoice.reference);
    await webhook(fake.chargeSuccess(invoice.reference));
    ms = await memberships(o.tenantId);
    expect(ms.map((m) => [m.plan.key, m.status])).toEqual([[business.key, 'cancelled'], [pro.key, 'active']]);
    expect(ms[1]!.expiresAt.getTime() - ms[1]!.startsAt.getTime()).toBeGreaterThan(360 * 24 * 60 * 60 * 1000);
    const list = (await o.c.get('/billing/invoices')).json<{ items: InvoiceResponse[] }>().items;
    expect(list.map((i) => i.status)).toEqual(['paid', 'paid', 'paid']);
  });
});

describe('trials (PLANS-AND-GATING.md#trials)', () => {
  it('paying for the trial plan during the trial starts the paid term when the trial ends', async () => {
    const plan = await publicPlan();
    const o = await owner();
    // Put this tenant's trial on the plan it's about to buy (the test trial plan isn't for sale).
    const trialEnds = new Date(Date.now() + 10 * 24 * 60 * 60 * 1000);
    await withTenantTransaction(o.tenantId, async (tx) => {
      await tx.membership.updateMany({ where: { source: 'trial' }, data: { planId: plan.id, expiresAt: trialEnds } });
    });
    const { invoice } = await checkout(o.c, plan.key);
    fake.pay(invoice.reference);
    await webhook(fake.chargeSuccess(invoice.reference));

    const paid = (await o.c.get(`/billing/invoices/${invoice.reference}`)).json<InvoiceResponse>();
    expect(paid.periodStart).toBe(trialEnds.toISOString());
    const all = await withTenantTransaction(o.tenantId, (tx) => tx.membership.findMany());
    expect(all.map((m) => [m.source, m.status])).toEqual([['trial', 'active']]);
    expect((await o.c.get('/usage')).json<UsageResponse>().entitlement).toMatchObject({ status: 'active', planKey: plan.key });
  });

  it('paying for another plan ends the trial now', async () => {
    const plan = await publicPlan();
    const o = await owner();
    const { invoice } = await checkout(o.c, plan.key);
    fake.pay(invoice.reference);
    await webhook(fake.chargeSuccess(invoice.reference));
    const all = await withTenantTransaction(o.tenantId, (tx) => tx.membership.findMany({ orderBy: { createdAt: 'asc' } }));
    expect(all.map((m) => [m.source, m.status])).toEqual([['trial', 'cancelled'], ['checkout', 'active']]);
  });
});

describe('what never activates a plan (PAYMENTS.md rules)', () => {
  it('a bad or missing signature: 401, logged, nothing changes', async () => {
    const plan = await publicPlan();
    const o = await owner();
    const { invoice } = await checkout(o.c, plan.key);
    fake.pay(invoice.reference);
    const body = fake.chargeSuccess(invoice.reference);
    expect((await webhook(body, 'f'.repeat(128))).statusCode).toBe(401);
    expect((await webhook(fake.chargeSuccess(invoice.reference, { id: 1 }), null)).statusCode).toBe(401);
    expect(await memberships(o.tenantId)).toEqual([]);
    const events = await getPrisma().webhookEvent.findMany({ where: { reference: invoice.reference } });
    expect(events.every((e) => !e.signatureValid && e.status === 'ignored')).toBe(true);
    // The genuine delivery of the same body is still handled, not taken for a duplicate.
    expect((await webhook(body)).json()).toEqual({ received: true, outcome: 'paid' });
  });

  it('an amount or currency mismatch: not fulfilled, audited as an alert', async () => {
    const plan = await publicPlan();
    const o = await owner();
    const { invoice } = await checkout(o.c, plan.key);
    fake.pay(invoice.reference, { amountMinor: 100 });
    const res = await webhook(fake.chargeSuccess(invoice.reference));
    expect(res.json()).toEqual({ received: true, outcome: 'mismatch' });
    expect((await o.c.get(`/billing/invoices/${invoice.reference}`)).json<InvoiceResponse>().status).toBe('pending');
    expect(await memberships(o.tenantId)).toEqual([]);
    expect(await getPrisma().auditLog.count({ where: { tenantId: o.tenantId, action: 'billing.payment.mismatch' } })).toBe(1);

    const { invoice: usd } = await checkout(o.c, plan.key);
    fake.pay(usd.reference, { currency: 'USD' });
    expect((await webhook(fake.chargeSuccess(usd.reference))).json<{ outcome: string }>().outcome).toBe('mismatch');
  });

  it('a webhook Paystack does not confirm: pending stays pending, failed becomes failed', async () => {
    const plan = await publicPlan();
    const o = await owner();
    const { invoice } = await checkout(o.c, plan.key);
    expect((await webhook(fake.chargeSuccess(invoice.reference))).json<{ outcome: string }>().outcome).toBe('not-paid');
    expect((await o.c.get(`/billing/invoices/${invoice.reference}`)).json<InvoiceResponse>().status).toBe('pending');

    const { invoice: second } = await checkout(o.c, plan.key);
    fake.pay(second.reference, { status: 'failed' });
    await webhook(fake.chargeSuccess(second.reference));
    expect((await o.c.get(`/billing/invoices/${second.reference}`)).json<InvoiceResponse>().status).toBe('failed');
    expect(await memberships(o.tenantId)).toEqual([]);
  });

  it('Paystack verify down: 5xx so Paystack retries; the retry then fulfils', async () => {
    const plan = await publicPlan();
    const o = await owner();
    const { invoice } = await checkout(o.c, plan.key);
    fake.pay(invoice.reference);
    const body = fake.chargeSuccess(invoice.reference);
    fake.state.failVerify = true;
    try {
      expect((await webhook(body)).statusCode).toBe(500);
    } finally {
      fake.state.failVerify = false;
    }
    expect((await getPrisma().webhookEvent.findFirst({ where: { reference: invoice.reference } }))!.status).toBe('failed');
    expect((await webhook(body)).json()).toEqual({ received: true, outcome: 'paid' });
  });

  it('ignores events and references it does not handle', async () => {
    const unknown = JSON.stringify({ event: 'charge.success', data: { reference: 'BL-SUB-00000000-0000-0000-0000-000000000000', amount: 1 } });
    expect((await webhook(unknown)).json<{ outcome: string }>().outcome).toBe('unknown-reference');
    const other = JSON.stringify({ event: 'transfer.success', data: { reference: `x-${uniqueSlug()}` } });
    expect((await webhook(other)).json<{ outcome: string }>().outcome).toBe('unhandled-event');
    // Store orders are handled (commerce.int.test.ts); an order we never created is ignored.
    const order = JSON.stringify({ event: 'charge.success', data: { reference: 'BL-ORD-00000000-0000-0000-0000-000000000000' } });
    expect((await webhook(order)).json<{ outcome: string }>().outcome).toBe('unknown-reference');
    const booking = JSON.stringify({ event: 'charge.success', data: { reference: `BL-BKG-${uniqueSlug()}` } });
    expect((await webhook(booking)).json<{ outcome: string }>().outcome).toBe('unhandled-reference');
    expect((await webhook('not json')).statusCode).toBe(400);
  });
});

describe('who can pay', () => {
  it('owner with a verified email only; public paid plans only', async () => {
    const plan = await publicPlan();
    const unverified = await owner({ verified: false });
    expect(errorOf(await unverified.c.post('/billing/checkout', { planKey: plan.key })).code).toBe('EMAIL_NOT_VERIFIED');

    const o = await owner();
    const u = await user();
    await member(u.id, o.tenantId, 'staff', ['site.edit', 'site.publish', 'content.manage']);
    const staff = client(app);
    staff.setCookie(await sessionCookie(u.id, o.tenantId));
    expect((await staff.post('/billing/checkout', { planKey: plan.key })).statusCode).toBe(403);
    expect((await staff.get('/billing/invoices')).statusCode).toBe(403);

    const hidden = await publicPlan(500_000, { isPublic: false });
    expect(errorOf(await o.c.post('/billing/checkout', { planKey: hidden.key })).code).toBe('VALIDATION_FAILED');
    const free = await publicPlan(0);
    expect(errorOf(await o.c.post('/billing/checkout', { planKey: free.key })).code).toBe('BUSINESS_RULE');
  });

  it('503 when payments are off or Paystack is down (invoice cancelled)', async () => {
    const plan = await publicPlan();
    const o = await owner();
    fake.state.failInitialize = true;
    try {
      expect(errorOf(await o.c.post('/billing/checkout', { planKey: plan.key })).code).toBe('SERVICE_UNAVAILABLE');
    } finally {
      fake.state.failInitialize = false;
    }
    expect((await o.c.get('/billing/invoices')).json<{ items: InvoiceResponse[] }>().items.map((i) => i.status)).toEqual(['cancelled']);

    const off = await buildTestApp();
    try {
      const res = await off.inject({ method: 'POST', url: '/webhooks/paystack', headers: { host: `api-hooks.${ROOT}`, 'content-type': 'application/json' }, payload: '{}' });
      expect(res.statusCode).toBe(503);
    } finally {
      await off.close();
    }
  });
});

describe('tenant isolation (MULTI-TENANCY.md §4)', () => {
  it("tenant B can't see or poll tenant A's invoices", async () => {
    const plan = await publicPlan();
    const a = await owner();
    const b = await owner();
    const { invoice } = await checkout(a.c, plan.key);
    expect((await b.c.get(`/billing/invoices/${invoice.reference}`)).statusCode).toBe(404);
    expect((await b.c.get('/billing/invoices')).json<{ items: unknown[] }>().items).toEqual([]);
    // A's payment lands on A only.
    fake.pay(invoice.reference);
    await webhook(fake.chargeSuccess(invoice.reference));
    expect(await memberships(b.tenantId)).toEqual([]);
    expect((await memberships(a.tenantId)).map((m) => m.status)).toEqual(['active']);
  });
});
