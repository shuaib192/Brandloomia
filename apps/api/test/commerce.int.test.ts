// Commerce end to end (SHOP-1..7, PAYMENTS.md, ADR-0007): catalog, shipping and payout setup in
// the dashboard; the storefront cart and checkout; the verified webhook paying the order; then
// order handling and customers. Tenant A/B isolation per MULTI-TENANCY.md §4.
import { randomInt } from 'node:crypto';
import { getPrisma, withTenantTransaction } from '@brandloomia/db';
import {
  ErrorResponse,
  QUEUE_NAME,
  type CartResponse,
  type CustomerDetail,
  type CustomerList,
  type MeResponse,
  type OrderDetail,
  type OrderList,
  type PayoutAccountResponse,
  type ProductCategoryList,
  type ProductCategoryResponse,
  type ProductList,
  type ProductResponse,
  type ShippingOptionList,
  type ShippingZoneResponse,
  type StorefrontCheckoutResponse,
  type StorefrontOrder,
  type StorefrontOrderList,
  type StorefrontProductList,
} from '@brandloomia/shared';
import { Queue } from 'bullmq';
import type { FastifyInstance, LightMyRequestResponse } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { getRedis } from '../src/lib/queue.js';
import { buildTestApp, member, ROOT, sessionCookie, user } from './helpers/app.js';
import { client, GOOD_PASSWORD, uniqueEmail, uniqueSlug } from './helpers/auth.js';
import { createFakeGateway } from './helpers/gateway.js';
import { givePlan, type PlanShape } from './helpers/plans.js';

const fake = createFakeGateway();
let app: FastifyInstance;
beforeAll(async () => {
  app = await buildTestApp({ gateway: fake.gateway });
});
afterAll(() => app.close());

const errorOf = (res: { json: () => unknown }) => ErrorResponse.parse(res.json()).error;

const SHOP: PlanShape = {
  features: { ecommerce: true },
  limits: { products: 10, categories: 5, subcategories: 5, ordersPerMonth: null, pages: 5 },
};

/** A signed-up, verified owner on a plan with e-commerce (commission 2.5% by default). */
async function shopOwner(plan: PlanShape = SHOP, commissionBps = 250) {
  const c = client(app);
  const slug = uniqueSlug();
  const email = uniqueEmail();
  const res = await c.post('/auth/signup', { email, password: GOOD_PASSWORD, tenant: { name: 'Ada Store', slug } });
  expect(res.statusCode).toBe(201);
  const me = res.json<MeResponse>();
  await getPrisma().user.update({ where: { id: me.user.id }, data: { emailVerifiedAt: new Date() } });
  const planKey = await givePlan(me.activeTenantId!, plan);
  await getPrisma().plan.update({ where: { key: planKey }, data: { commissionBps } });
  return { c, email, tenantId: me.activeTenantId!, userId: me.user.id, host: `${slug}.${ROOT}` };
}
type Owner = Awaited<ReturnType<typeof shopOwner>>;

/** Marks the site live without building pages (the storefront only needs it published). */
const publish = (tenantId: string) =>
  withTenantTransaction(tenantId, (tx) => tx.site.updateMany({ data: { status: 'published', publishedAt: new Date() } }));

async function payout(o: Owner) {
  const res = await o.c.put('/payout-account', { bankCode: '057', accountNumber: '1234567890' });
  expect(res.statusCode).toBe(200);
  return res.json<PayoutAccountResponse>();
}

async function product(o: Owner, body: Record<string, unknown> = {}) {
  const res = await o.c.post('/products', { name: 'Ankara Tote', priceMinor: 500_000, status: 'active', ...body });
  expect(res.statusCode).toBe(201);
  return res.json<ProductResponse>();
}

async function lagosZone(o: Owner, method: Record<string, unknown> = {}) {
  const zone = (await o.c.post('/shipping-zones', { name: 'Lagos', countries: ['NG'], regions: ['Lagos'] })).json<ShippingZoneResponse>();
  const res = await o.c.post(`/shipping-zones/${zone.id}/methods`, { name: 'Dispatch', priceMinor: 150_000, ...method });
  expect(res.statusCode).toBe(201);
  return res.json<ShippingZoneResponse>();
}

/** A ready store: published, e-commerce plan, verified payout account, Lagos delivery. */
async function openStore(plan: PlanShape = SHOP, commissionBps = 250) {
  const o = await shopOwner(plan, commissionBps);
  await payout(o);
  await publish(o.tenantId);
  const zone = await lagosZone(o);
  return { ...o, zone, methodId: zone.methods[0]!.id };
}

/** A shopper on the tenant site with a cookie jar for both bl_cart and bl_cust. */
function shopper(host: string) {
  const ip = `10.${randomInt(255)}.${randomInt(255)}.${randomInt(1, 255)}`;
  const jar = new Map<string, string>();
  async function send(method: 'GET' | 'POST' | 'PATCH' | 'DELETE', url: string, payload?: unknown): Promise<LightMyRequestResponse> {
    const cookie = [...jar].map(([k, v]) => `${k}=${v}`).join('; ');
    const res = await app.inject({
      method,
      url,
      headers: {
        host,
        origin: `http://${host}`,
        'x-forwarded-for': ip,
        ...(cookie ? { cookie } : {}),
        ...(payload !== undefined ? { 'content-type': 'application/json' } : {}),
      },
      ...(payload !== undefined ? { payload: JSON.stringify(payload) } : {}),
    });
    for (const c of res.cookies) {
      if (c.value) jar.set(c.name, c.value);
      else jar.delete(c.name);
    }
    return res;
  }
  return {
    jar,
    get: (url: string) => send('GET', url),
    post: (url: string, payload: unknown = {}) => send('POST', url, payload),
    patch: (url: string, payload: unknown = {}) => send('PATCH', url, payload),
    delete: (url: string) => send('DELETE', url),
  };
}
type Shopper = ReturnType<typeof shopper>;

const ADDRESS = { name: 'Chidi Okeke', line1: '12 Allen Avenue', city: 'Ikeja', state: 'Lagos', country: 'NG' };

async function addToCart(s: Shopper, productId: string, quantity = 1, variantId: string | null = null) {
  const res = await s.post('/storefront/cart/items', { productId, variantId, quantity });
  expect(res.statusCode).toBe(200);
  return res.json<CartResponse>();
}

async function checkout(s: Shopper, methodId: string, extra: Record<string, unknown> = {}) {
  const res = await s.post('/storefront/checkout', { email: 'chidi@example.test', name: 'Chidi Okeke', shippingAddress: ADDRESS, shippingMethodId: methodId, ...extra });
  expect(res.statusCode, res.body).toBe(201);
  return res.json<StorefrontCheckoutResponse>();
}

function webhook(body: string) {
  return app.inject({
    method: 'POST',
    url: '/webhooks/paystack',
    headers: { host: `api-hooks.${ROOT}`, 'content-type': 'application/json', 'x-paystack-signature': fake.sign(body) },
    payload: body,
  });
}

/** Paystack confirms the charge: verify answers success, then the signed webhook arrives. */
async function pay(reference: string, overrides: Parameters<typeof fake.pay>[1] = {}) {
  fake.pay(reference, overrides);
  const res = await webhook(fake.chargeSuccess(reference));
  expect(res.statusCode).toBe(200);
}

const stockOf = (tenantId: string, productId: string) =>
  withTenantTransaction(tenantId, (tx) => tx.product.findUniqueOrThrow({ where: { id: productId }, select: { stock: true } })).then((p) => p.stock);

async function emailsTo(to: string) {
  const queue = new Queue(QUEUE_NAME, { connection: getRedis() });
  const jobs = await queue.getJobs(['waiting', 'delayed', 'prioritized'], 0, 1000);
  return jobs.filter((j) => j.name === 'email.send' && (j.data as { to: string }).to === to).map((j) => j.data as { subject: string; text: string });
}

async function staffOf(o: Owner, permissions: string[]) {
  const u = await user();
  await member(u.id, o.tenantId, 'staff', permissions);
  const c = client(app);
  c.setCookie(await sessionCookie(u.id, o.tenantId));
  return c;
}

// ─── Dashboard: catalog ─────────────────────────────────────────────────────

describe('product categories (SHOP-2)', () => {
  it('creates one level of subcategories, refuses deeper nesting, and counts toward plan limits', async () => {
    const o = await shopOwner({ features: { ecommerce: true }, limits: { categories: 1, subcategories: 1, products: 5 } });
    const bags = (await o.c.post('/product-categories', { name: 'Bags' })).json<ProductCategoryResponse>();
    expect(bags).toMatchObject({ slug: 'bags', parentId: null, productCount: 0 });

    expect(errorOf(await o.c.post('/product-categories', { name: 'Shoes' })).code).toBe('PLAN_LIMIT_REACHED');
    const totes = (await o.c.post('/product-categories', { name: 'Totes', parentId: bags.id })).json<ProductCategoryResponse>();
    expect(totes.parentId).toBe(bags.id);
    expect(errorOf(await o.c.post('/product-categories', { name: 'Mini totes', parentId: totes.id })).code).toBe('VALIDATION_FAILED'); // one level deep

    expect((await o.c.get('/product-categories')).json<ProductCategoryList>().items.map((c) => c.id)).toEqual([bags.id, totes.id]);
    expect((await o.c.delete(`/product-categories/${bags.id}`)).statusCode).toBe(422); // has children
    expect((await o.c.delete(`/product-categories/${totes.id}`)).statusCode).toBe(204);
  });
});

describe('products and variants (SHOP-1)', () => {
  it('creates, lists, updates and soft-deletes products; SKUs are unique', async () => {
    const o = await shopOwner();
    const p = await product(o, { sku: 'TOTE-1', stock: 5 });
    expect(p).toMatchObject({ slug: 'ankara-tote', currency: 'NGN', status: 'active', stock: 5, variants: [] });
    expect(errorOf(await o.c.post('/products', { name: 'Copy', priceMinor: 100, sku: 'TOTE-1' })).code).toBe('CONFLICT');
    expect((await o.c.post('/products', { name: 'Bad sale', priceMinor: 100, salePriceMinor: 200 })).statusCode).toBe(400);

    const updated = (await o.c.patch(`/products/${p.id}`, { salePriceMinor: 450_000 })).json<ProductResponse>();
    expect(updated).toMatchObject({ priceMinor: 500_000, salePriceMinor: 450_000 });
    expect((await o.c.get('/products?q=ankara')).json<ProductList>().items.map((x) => x.id)).toEqual([p.id]);

    expect((await o.c.delete(`/products/${p.id}`)).statusCode).toBe(204);
    expect((await o.c.get(`/products/${p.id}`)).statusCode).toBe(404); // deleted products are gone from the dashboard
    // The SKU is freed with the delete.
    expect((await o.c.post('/products', { name: 'Again', priceMinor: 100, sku: 'TOTE-1' })).statusCode).toBe(201);
  });

  it('adds variants with their own price and stock', async () => {
    const o = await shopOwner();
    const p = await product(o);
    const res = await o.c.post(`/products/${p.id}/variants`, { name: 'Large / Red', options: { size: 'L', colour: 'Red' }, priceMinor: 600_000, stock: 2 });
    expect(res.statusCode).toBe(201);
    const v = res.json<ProductResponse>().variants[0]!;
    expect(v).toMatchObject({ options: { size: 'L', colour: 'Red' }, priceMinor: 600_000, stock: 2, isActive: true });
    expect((await o.c.patch(`/products/${p.id}/variants/${v.id}`, { stock: 0 })).json<ProductResponse>().variants[0]!.stock).toBe(0);
    expect((await o.c.delete(`/products/${p.id}/variants/${v.id}`)).json<ProductResponse>().variants).toEqual([]);
  });

  it('enforces the products limit and needs the ecommerce feature and products.manage', async () => {
    const o = await shopOwner({ features: { ecommerce: true }, limits: { products: 1 } });
    await product(o);
    expect(errorOf(await o.c.post('/products', { name: 'Two', priceMinor: 100 })).code).toBe('PLAN_LIMIT_REACHED');

    const noShop = await shopOwner({ features: { ecommerce: false }, limits: { products: 5 } });
    expect(errorOf(await noShop.c.post('/products', { name: 'X', priceMinor: 100 })).code).toBe('PLAN_FEATURE_UNAVAILABLE');

    const viewer = await staffOf(o, []);
    expect((await viewer.post('/products', { name: 'X', priceMinor: 100 })).statusCode).toBe(403);
    expect((await viewer.get('/products')).statusCode).toBe(200);
  });
});

describe('shipping zones (SHOP-6)', () => {
  it('manages zones and methods', async () => {
    const o = await shopOwner();
    const zone = await lagosZone(o, { rateType: 'free_over', priceMinor: 150_000, freeOverMinor: 1_000_000 });
    expect(zone).toMatchObject({ countries: ['NG'], regions: ['Lagos'], methods: [{ rateType: 'free_over', freeOverMinor: 1_000_000, currency: 'NGN' }] });
    const m = zone.methods[0]!;
    expect((await o.c.patch(`/shipping-zones/${zone.id}/methods/${m.id}`, { priceMinor: 200_000 })).json<ShippingZoneResponse>().methods[0]!.priceMinor).toBe(200_000);
    expect((await o.c.delete(`/shipping-zones/${zone.id}`)).statusCode).toBe(204);
    expect((await o.c.get('/shipping-zones')).json<{ items: unknown[] }>().items).toEqual([]);
  });
});

describe('payout account (SHOP-5, ADR-0007)', () => {
  it('resolves the account name, creates a subaccount with the plan commission, and masks the number', async () => {
    const o = await shopOwner(SHOP, 300);
    expect((await o.c.get('/payout-account')).json<PayoutAccountResponse>()).toEqual({ account: null, canAcceptPayments: false });
    expect((await o.c.get('/payout-account/banks')).json<{ items: unknown[] }>().items).toHaveLength(2);
    expect((await o.c.post('/payout-account/resolve', { bankCode: '057', accountNumber: '1234567890' })).json()).toEqual({ accountName: 'ACCOUNT 7890', accountLast4: '7890' });
    expect((await o.c.post('/payout-account/resolve', { bankCode: '057', accountNumber: '0234567890' })).statusCode).toBe(400);

    const saved = await payout(o);
    expect(saved).toMatchObject({ account: { bankCode: '057', bankName: 'Zenith Bank', accountName: 'ACCOUNT 7890', accountLast4: '7890', status: 'verified' }, canAcceptPayments: true });
    expect(JSON.stringify(saved)).not.toContain('1234567890');
    expect(fake.subaccounts.at(-1)?.input).toMatchObject({ bankCode: '057', accountNumber: '1234567890', percentageCharge: 3 });

    // Changing the account updates the same subaccount.
    const code = fake.subaccounts.at(-1)!.code;
    await o.c.put('/payout-account', { bankCode: '044', accountNumber: '9999999999' });
    expect(fake.subaccounts.at(-1)).toMatchObject({ code, input: { bankCode: '044' } });
    const audit = await getPrisma().auditLog.findMany({ where: { tenantId: o.tenantId, action: { startsWith: 'payout_account.' } }, orderBy: { createdAt: 'asc' } });
    expect(audit.map((a) => a.action)).toEqual(['payout_account.created', 'payout_account.updated']);
  });

  it('is owner-only', async () => {
    const o = await shopOwner();
    const s = await staffOf(o, ['products.manage', 'orders.manage']);
    expect((await s.put('/payout-account', { bankCode: '057', accountNumber: '1234567890' })).statusCode).toBe(403);
  });
});

// ─── Storefront ─────────────────────────────────────────────────────────────

describe('storefront availability', () => {
  it('is 404 until the site is published, on a plan with e-commerce', async () => {
    const o = await shopOwner();
    expect((await shopper(o.host).get('/storefront/products')).statusCode).toBe(404);
    await publish(o.tenantId);
    expect((await shopper(o.host).get('/storefront/products')).statusCode).toBe(200);

    const noShop = await shopOwner({ features: { ecommerce: false } });
    await publish(noShop.tenantId);
    expect((await shopper(noShop.host).get('/storefront/products')).statusCode).toBe(404);
  });

  it('lists only active products, filtered by category slug including subcategories', async () => {
    const o = await shopOwner();
    await publish(o.tenantId);
    const bags = (await o.c.post('/product-categories', { name: 'Bags' })).json<ProductCategoryResponse>();
    const totes = (await o.c.post('/product-categories', { name: 'Totes', parentId: bags.id })).json<ProductCategoryResponse>();
    const tote = await product(o, { categoryId: totes.id, salePriceMinor: 400_000 });
    await product(o, { name: 'Draft thing', status: 'draft' });
    await product(o, { name: 'Shoe' });

    const all = (await shopper(o.host).get('/storefront/products')).json<StorefrontProductList>();
    expect(all.items.map((p) => p.name).sort()).toEqual(['Ankara Tote', 'Shoe']);
    const inBags = (await shopper(o.host).get('/storefront/products?category=bags')).json<StorefrontProductList>();
    expect(inBags.items).toMatchObject([{ id: tote.id, priceMinor: 500_000, salePriceMinor: 400_000, inStock: true, category: { slug: 'totes' } }]);
    expect((await shopper(o.host).get(`/storefront/products/${tote.slug}`)).statusCode).toBe(200);
    expect((await shopper(o.host).get('/storefront/products/draft-thing')).statusCode).toBe(404);
  });
});

describe('cart (SHOP-3)', () => {
  it('keeps a guest cart in bl_cart and re-prices it from the catalog on every read', async () => {
    const o = await openStore();
    const p = await product(o, { stock: 3 });
    const s = shopper(o.host);
    const cart = await addToCart(s, p.id, 2);
    expect(s.jar.has('bl_cart')).toBe(true);
    expect(cart).toMatchObject({ itemCount: 2, subtotalMinor: 1_000_000, currency: 'NGN', requiresShipping: true, items: [{ unitPriceMinor: 500_000, quantity: 2, problem: null, available: 3 }] });

    await o.c.patch(`/products/${p.id}`, { salePriceMinor: 300_000 });
    expect((await s.get('/storefront/cart')).json<CartResponse>().subtotalMinor).toBe(600_000);

    // Adding the same item again adds to its line; more than the stock is refused.
    expect(errorOf(await s.post('/storefront/cart/items', { productId: p.id, quantity: 2 })).code).toBe('OUT_OF_STOCK');
    const itemId = cart.items[0]!.id;
    expect((await s.patch(`/storefront/cart/items/${itemId}`, { quantity: 3 })).json<CartResponse>().itemCount).toBe(3);
    expect(errorOf(await s.patch(`/storefront/cart/items/${itemId}`, { quantity: 4 })).code).toBe('OUT_OF_STOCK');
    expect((await s.delete(`/storefront/cart/items/${itemId}`)).json<CartResponse>().items).toEqual([]);

    // A stranger can't touch this cart's lines.
    const line = (await addToCart(s, p.id)).items[0]!.id;
    expect((await shopper(o.host).delete(`/storefront/cart/items/${line}`)).statusCode).toBe(404);
  });

  it('asks for an option when the product has variants, and flags lines that became unavailable', async () => {
    const o = await openStore();
    const p = await product(o);
    const withVariant = (await o.c.post(`/products/${p.id}/variants`, { name: 'Red', priceMinor: 550_000 })).json<ProductResponse>();
    const s = shopper(o.host);
    expect(errorOf(await s.post('/storefront/cart/items', { productId: p.id })).code).toBe('VALIDATION_FAILED');
    const cart = await addToCart(s, p.id, 1, withVariant.variants[0]!.id);
    expect(cart.items[0]).toMatchObject({ variantName: 'Red', unitPriceMinor: 550_000 });

    await o.c.patch(`/products/${p.id}`, { status: 'draft' });
    expect((await s.get('/storefront/cart')).json<CartResponse>().items[0]!.problem).toBe('unavailable');
    expect(errorOf(await s.post('/storefront/checkout', { email: 'a@example.test', name: 'A', shippingAddress: ADDRESS, shippingMethodId: o.methodId })).code).toBe('BUSINESS_RULE');
  });
});

describe('checkout (SHOP-3, ADR-0007)', () => {
  it('creates a pending order and starts a split payment with our commission charged to the subaccount', async () => {
    const o = await openStore(SHOP, 250);
    const p = await product(o, { stock: 5 });
    const s = shopper(o.host);
    await addToCart(s, p.id, 2);

    const options = (await s.get('/storefront/shipping-options?country=NG&state=Lagos')).json<ShippingOptionList>();
    expect(options.items).toMatchObject([{ id: o.methodId, priceMinor: 150_000 }]);
    expect((await s.get('/storefront/shipping-options?country=GH')).json<ShippingOptionList>().items).toEqual([]);

    const { order, redirectUrl } = await checkout(s, o.methodId);
    expect(order).toMatchObject({ status: 'pending', number: 1001, subtotalMinor: 1_000_000, shippingMinor: 150_000, totalMinor: 1_150_000, shippingMethodName: 'Dispatch', paidAt: null });
    expect(order.reference).toMatch(/^BL-ORD-/);
    expect(redirectUrl).toContain(order.reference);
    const subaccount = fake.subaccounts.find((x) => x.input.accountNumber === '1234567890' && x.code)?.code;
    expect(fake.initialized.at(-1)).toMatchObject({
      reference: order.reference,
      amountMinor: 1_150_000,
      currency: 'NGN',
      email: 'chidi@example.test',
      transactionChargeMinor: 28_750, // floor(1_150_000 × 2.5%)
      bearer: 'subaccount',
      callbackUrl: `http://${o.host}/checkout/complete?reference=${order.reference}`,
    });
    expect(subaccount).toBeDefined();

    // Nothing is reserved at checkout.
    expect(await stockOf(o.tenantId, p.id)).toBe(5);
    // Order numbers count up per tenant.
    await addToCart(s, p.id);
    expect((await checkout(s, o.methodId)).order.number).toBe(1002);
  });

  it('refuses when the store has no payout account, when stock is short, or the address is out of zone', async () => {
    const o = await shopOwner();
    await publish(o.tenantId);
    const zone = await lagosZone(o);
    const p = await product(o, { stock: 1 });
    const s = shopper(o.host);
    await addToCart(s, p.id);
    expect(errorOf(await s.post('/storefront/checkout', { email: 'a@example.test', name: 'A', shippingAddress: ADDRESS, shippingMethodId: zone.methods[0]!.id })).code).toBe('STORE_NOT_ACCEPTING_PAYMENTS');

    await payout(o);
    const abuja = { ...ADDRESS, state: 'FCT' };
    const outOfZone = await s.post('/storefront/checkout', { email: 'a@example.test', name: 'A', shippingAddress: abuja, shippingMethodId: zone.methods[0]!.id });
    expect(errorOf(outOfZone).code).toBe('VALIDATION_FAILED');
    expect(errorOf(await s.post('/storefront/checkout', { email: 'a@example.test', name: 'A' })).code).toBe('VALIDATION_FAILED');

    await o.c.patch(`/products/${p.id}`, { stock: 0 });
    const short = await s.post('/storefront/checkout', { email: 'a@example.test', name: 'A', shippingAddress: ADDRESS, shippingMethodId: zone.methods[0]!.id });
    expect(errorOf(short).code).toBe('OUT_OF_STOCK');
  });

  it('needs no address for digital-only carts, and cancels the order if Paystack is down', async () => {
    const o = await openStore();
    const ebook = await product(o, { name: 'E-book', requiresShipping: false, priceMinor: 200_000 });
    const s = shopper(o.host);
    await addToCart(s, ebook.id);
    fake.state.failInitialize = true;
    try {
      expect(errorOf(await s.post('/storefront/checkout', { email: 'a@example.test', name: 'A' })).code).toBe('SERVICE_UNAVAILABLE');
    } finally {
      fake.state.failInitialize = false;
    }
    const orders = (await o.c.get('/orders')).json<OrderList>();
    expect(orders.items[0]).toMatchObject({ status: 'cancelled', totalMinor: 200_000 });

    const { order } = await checkout(s, o.methodId, { shippingAddress: undefined, shippingMethodId: undefined });
    expect(order).toMatchObject({ shippingMinor: 0, shippingAddress: null, totalMinor: 200_000 });
  });
});

describe('payment webhook pays the order (PAYMENTS.md rules 1-3)', () => {
  it('pays only on the verified webhook: stock goes down once, the cart converts, emails go out', async () => {
    const o = await openStore();
    const p = await product(o, { stock: 5 });
    const s = shopper(o.host);
    await addToCart(s, p.id, 2);
    const { order } = await checkout(s, o.methodId);

    // The browser returning says nothing.
    expect((await s.get(`/storefront/orders/${order.reference}`)).json<StorefrontOrder>().status).toBe('pending');

    await pay(order.reference, { feesMinor: 17_250, commissionMinor: 28_750, subaccountMinor: 1_104_000 });
    const after = (await s.get(`/storefront/orders/${order.reference}`)).json<StorefrontOrder>();
    expect(after.status).toBe('paid');
    expect(after.paidAt).not.toBeNull();
    expect(await stockOf(o.tenantId, p.id)).toBe(3);
    expect((await s.get('/storefront/cart')).json<CartResponse>().items).toEqual([]); // converted cart is gone

    const detail = (await o.c.get(`/orders/${(await o.c.get('/orders')).json<OrderList>().items[0]!.id}`)).json<OrderDetail>();
    expect(detail.payments).toMatchObject([{ status: 'success', amountMinor: 1_150_000, commissionMinor: 28_750, providerFeeMinor: 17_250, tenantAmountMinor: 1_104_000 }]);
    expect(detail.events.map((e) => [e.type, e.toStatus])).toEqual([
      ['created', 'pending'],
      ['status_changed', 'paid'],
    ]);

    expect((await emailsTo('chidi@example.test')).some((m) => m.subject.includes(`#${order.number}`))).toBe(true);
    expect((await emailsTo(o.email)).some((m) => m.subject.includes(`#${order.number}`))).toBe(true);

    // A re-delivered webhook (same body) and a fresh one for the same charge both do nothing.
    await webhook(fake.chargeSuccess(order.reference));
    await pay(order.reference);
    expect(await stockOf(o.tenantId, p.id)).toBe(3);
    expect((await o.c.get(`/orders/${detail.id}`)).json<OrderDetail>().payments).toHaveLength(1);
  });

  it('does not fulfil on an amount mismatch, and raises an audit alert', async () => {
    const o = await openStore();
    const p = await product(o, { stock: 5 });
    const s = shopper(o.host);
    await addToCart(s, p.id);
    const { order } = await checkout(s, o.methodId);
    await pay(order.reference, { amountMinor: 100 });
    expect((await s.get(`/storefront/orders/${order.reference}`)).json<StorefrontOrder>().status).toBe('pending');
    expect(await stockOf(o.tenantId, p.id)).toBe(5);
    const alerts = await getPrisma().auditLog.findMany({ where: { tenantId: o.tenantId, action: 'shop.payment.mismatch' } });
    expect(alerts).toHaveLength(1);
  });

  it('marks the order paid_needs_attention when stock ran out before payment (shown as paid to the shopper)', async () => {
    const o = await openStore();
    const p = await product(o, { stock: 1 });
    const first = shopper(o.host);
    const second = shopper(o.host);
    await addToCart(first, p.id);
    await addToCart(second, p.id);
    const a = (await checkout(first, o.methodId)).order;
    const b = (await checkout(second, o.methodId)).order;

    await pay(a.reference);
    await pay(b.reference);
    expect(await stockOf(o.tenantId, p.id)).toBe(0);
    expect((await second.get(`/storefront/orders/${b.reference}`)).json<StorefrontOrder>().status).toBe('paid');
    const list = (await o.c.get('/orders?status=paid_needs_attention')).json<OrderList>();
    expect(list.items.map((x) => x.reference)).toEqual([b.reference]);
  });
});

// ─── Dashboard: orders and customers ────────────────────────────────────────

async function paidOrder(o: Awaited<ReturnType<typeof openStore>>, s: Shopper = shopper(o.host), extra: Record<string, unknown> = {}) {
  const p = await product(o, { name: `Item ${uniqueSlug()}` });
  await addToCart(s, p.id);
  const { order } = await checkout(s, o.methodId, extra);
  await pay(order.reference);
  const id = (await o.c.get(`/orders?q=${order.number}`)).json<OrderList>().items[0]!.id;
  return { ...order, id };
}

describe('orders (SHOP-4)', () => {
  it('moves a paid order through processing → shipped → delivered and emails the customer', async () => {
    const o = await openStore();
    const order = await paidOrder(o);
    expect((await o.c.post(`/orders/${order.id}/status`, { status: 'processing' })).json<OrderDetail>().status).toBe('processing');
    const shipped = (await o.c.post(`/orders/${order.id}/status`, { status: 'shipped', trackingNumber: 'GIG-123' })).json<OrderDetail>();
    expect(shipped).toMatchObject({ status: 'shipped', trackingNumber: 'GIG-123' });
    expect(shipped.shippedAt).not.toBeNull();
    expect(errorOf(await o.c.post(`/orders/${order.id}/status`, { status: 'cancelled' })).code).toBe('BUSINESS_RULE');
    expect((await o.c.post(`/orders/${order.id}/status`, { status: 'delivered' })).json<OrderDetail>().deliveredAt).not.toBeNull();

    const mails = await emailsTo('chidi@example.test');
    expect(mails.some((m) => m.text.includes('GIG-123'))).toBe(true);

    const note = await o.c.post(`/orders/${order.id}/notes`, { note: 'Customer called' });
    expect(note.statusCode).toBe(201);
    expect(note.json<OrderDetail>().internalNote).toBe('Customer called');
  });

  it('can only cancel a pending order from pending; staff need orders permissions', async () => {
    const o = await openStore();
    const p = await product(o);
    const s = shopper(o.host);
    await addToCart(s, p.id);
    const { order } = await checkout(s, o.methodId);
    const id = (await o.c.get('/orders')).json<OrderList>().items[0]!.id;
    expect(errorOf(await o.c.post(`/orders/${id}/status`, { status: 'shipped' })).code).toBe('BUSINESS_RULE');
    expect((await o.c.post(`/orders/${id}/status`, { status: 'cancelled' })).json<OrderDetail>().status).toBe('cancelled');
    expect((await s.get(`/storefront/orders/${order.reference}`)).json<StorefrontOrder>().status).toBe('cancelled');

    const nobody = await staffOf(o, []);
    expect((await nobody.get('/orders')).statusCode).toBe(403);
    const viewer = await staffOf(o, ['orders.view']);
    expect((await viewer.get('/orders')).statusCode).toBe(200);
    expect((await viewer.post(`/orders/${id}/notes`, { note: 'x' })).statusCode).toBe(403);
  });
});

describe('customers (SHOP-7) and a logged-in shopper', () => {
  it('links orders to the signed-in customer and shows their paid spend', async () => {
    const o = await openStore();
    const s = shopper(o.host);
    const email = uniqueEmail();
    expect((await s.post('/storefront/account/signup', { email, password: GOOD_PASSWORD, name: 'Chidi' })).statusCode).toBe(201);
    const order = await paidOrder(o, s, { email });

    const mine = (await s.get('/storefront/account/orders')).json<StorefrontOrderList>();
    expect(mine.items.map((x) => x.reference)).toEqual([order.reference]);
    expect((await shopper(o.host).get('/storefront/account/orders')).statusCode).toBe(401);

    const list = (await o.c.get(`/customers?q=${encodeURIComponent(email)}`)).json<CustomerList>();
    expect(list.items).toMatchObject([{ email, orderCount: 1, totalSpentMinor: order.totalMinor }]);
    const detail = (await o.c.get(`/customers/${list.items[0]!.id}`)).json<CustomerDetail>();
    expect(detail.recentOrders.map((x) => x.reference)).toEqual([order.reference]);
  });
});

// ─── Tenant isolation (MULTI-TENANCY.md §4) ─────────────────────────────────

describe('tenant isolation', () => {
  it("another tenant's products, zones, orders and customers are 404 and never listed", async () => {
    const A = await openStore();
    const B = await openStore();
    const pA = await product(A);
    const orderA = await paidOrder(A);

    expect((await B.c.get(`/products/${pA.id}`)).statusCode).toBe(404);
    expect((await B.c.patch(`/products/${pA.id}`, { name: 'Mine now' })).statusCode).toBe(404);
    expect((await B.c.delete(`/products/${pA.id}`)).statusCode).toBe(404);
    expect((await B.c.post(`/products/${pA.id}/variants`, { name: 'X' })).statusCode).toBe(404);
    expect((await B.c.get('/products')).json<ProductList>().items.map((p) => p.id)).not.toContain(pA.id);

    expect((await B.c.patch(`/shipping-zones/${A.zone.id}`, { name: 'x' })).statusCode).toBe(404);
    expect((await B.c.post(`/shipping-zones/${A.zone.id}/methods`, { name: 'x' })).statusCode).toBe(404);

    expect((await B.c.get(`/orders/${orderA.id}`)).statusCode).toBe(404);
    expect((await B.c.post(`/orders/${orderA.id}/status`, { status: 'processing' })).statusCode).toBe(404);
    expect((await B.c.get('/orders')).json<OrderList>().items.map((x) => x.id)).not.toContain(orderA.id);
    expect((await B.c.get('/customers')).json<CustomerList>().items).toEqual([]);

    // A category from A can't be used by B's products: it reads as missing, like an unknown id.
    const catA = (await A.c.post('/product-categories', { name: 'Bags' })).json<ProductCategoryResponse>();
    const foreign = errorOf(await B.c.post('/products', { name: 'X', priceMinor: 100, categoryId: catA.id }));
    const unknown = errorOf(await B.c.post('/products', { name: 'X', priceMinor: 100, categoryId: '00000000-0000-4000-8000-000000000000' }));
    expect(foreign).toEqual(unknown);
  });

  it("the storefront never sells, carts or shows another tenant's products or orders", async () => {
    const A = await openStore();
    const B = await openStore();
    const pA = await product(A);
    const onB = shopper(B.host);
    expect((await onB.post('/storefront/cart/items', { productId: pA.id })).statusCode).toBe(404);
    expect((await onB.get(`/storefront/products/${pA.slug}`)).statusCode).toBe(404);

    // A cart cookie from A means nothing on B.
    const onA = shopper(A.host);
    await addToCart(onA, pA.id);
    onB.jar.set('bl_cart', onA.jar.get('bl_cart')!);
    expect((await onB.get('/storefront/cart')).json<CartResponse>().items).toEqual([]);

    const { order } = await checkout(onA, A.methodId);
    expect((await onB.get(`/storefront/orders/${order.reference}`)).statusCode).toBe(404);
    // A's shipping method can't be used for a checkout on B.
    const pB = await product(B);
    await addToCart(onB, pB.id);
    expect(errorOf(await onB.post('/storefront/checkout', { email: 'a@example.test', name: 'A', shippingAddress: ADDRESS, shippingMethodId: A.methodId })).code).toBe('VALIDATION_FAILED');
  });
});
