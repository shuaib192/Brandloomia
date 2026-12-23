// Admin console: tenants (ADM-1, MVP "admin can create a tenant"), payment gateway key (ADM-3),
// marketing SEO (ADM-7), stats (ADM-8), audit log (ADM-9), failed emails (NOT-4), phishing list.
import { randomBytes } from 'node:crypto';
import { getPrisma, withTenantTransaction } from '@brandloomia/db';
import {
  DEFAULT_FLAG_WORDS,
  ErrorResponse,
  PAYSTACK_SECRET_SETTING,
  QUEUE_NAME,
  type AdminTenantDetail,
  type AdminTenantList,
  type AuditLogEntry,
  type EmailFailure,
  type MarketingSeo,
  type MeResponse,
  type PaymentGatewayStatus,
  type PlatformStats,
} from '@brandloomia/shared';
import { Queue, Worker } from 'bullmq';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { getRedis } from '../src/lib/queue.js';
import { decryptSecret } from '../src/lib/secrets.js';
import type { PaymentGateway } from '../src/payments/gateway.js';
import { createGatewayProvider } from '../src/payments/provider.js';
import { buildTestApp } from './helpers/app.js';
import { ADMIN_HOST, client, GOOD_PASSWORD, latestEmail, makeAdmin, uniqueEmail, uniqueSlug } from './helpers/auth.js';
import { TEST_TRIAL_PLAN } from './helpers/constants.js';

let app: FastifyInstance;
beforeAll(async () => {
  app = await buildTestApp();
});
afterAll(() => app.close());

const errorOf = (res: { json: () => unknown }) => ErrorResponse.parse(res.json()).error;

async function loggedInAdmin(on: FastifyInstance = app) {
  const creds = await makeAdmin();
  const c = client(on, { host: ADMIN_HOST, cookieName: 'bl_admin' });
  expect((await c.post('/admin/auth/login', { email: creds.email, password: creds.password })).statusCode).toBe(200);
  return { c, ...creds };
}

async function signup(name = 'Owner Shop', slug = uniqueSlug()) {
  const owner = client(app);
  const email = uniqueEmail();
  const res = await owner.post('/auth/signup', { email, password: GOOD_PASSWORD, tenant: { name, slug } });
  expect(res.statusCode).toBe(201);
  const me = res.json<MeResponse>();
  return { owner, email, slug, userId: me.user.id, tenantId: me.activeTenantId! };
}

async function paidPlan(currency: string, priceMinor: number, term: 'monthly' | 'yearly') {
  return getPrisma().plan.create({
    data: { key: `plan-${uniqueSlug()}`, name: 'Paid', priceMinor, currency, term, isPublic: false, features: {}, limits: {} },
  });
}

describe('tenants (ADM-1)', () => {
  it('lists, searches and pages tenants with owner and current plan', async () => {
    const { c } = await loggedInAdmin();
    const marker = `zq${Date.now().toString(36)}`;
    const a = await signup('Alpha Store', `${marker}-a`);
    const b = await signup('Beta Store', `${marker}-b`);

    const res = await c.get(`/admin/tenants?q=${marker}`);
    expect(res.statusCode).toBe(200);
    const list = res.json<AdminTenantList>();
    expect(list.items.map((t) => t.id)).toEqual([b.tenantId, a.tenantId]); // newest first
    expect(list.items[0]).toMatchObject({
      slug: `${marker}-b`,
      status: 'active',
      owner: { id: b.userId, email: b.email },
      plan: { key: TEST_TRIAL_PLAN, status: 'trialing' },
      flags: [],
    });

    const byEmail = (await c.get(`/admin/tenants?q=${encodeURIComponent(a.email)}`)).json<AdminTenantList>();
    expect(byEmail.items.map((t) => t.id)).toEqual([a.tenantId]);

    const page1 = (await c.get(`/admin/tenants?q=${marker}&limit=1`)).json<AdminTenantList>();
    expect(page1.items.map((t) => t.id)).toEqual([b.tenantId]);
    const page2 = (await c.get(`/admin/tenants?q=${marker}&limit=1&cursor=${page1.nextCursor!}`)).json<AdminTenantList>();
    expect(page2.items.map((t) => t.id)).toEqual([a.tenantId]);
    expect(page2.nextCursor).toBeNull();
  });

  it('flags names and slugs from the phishing word list, which admins can edit', async () => {
    const { c } = await loggedInAdmin();
    expect((await c.get('/admin/flag-words')).json<{ words: string[] }>().words).toEqual(expect.arrayContaining([...DEFAULT_FLAG_WORDS]));

    const marker = `fw${Date.now().toString(36)}`;
    const shady = await signup('GTBank Support Desk', `${marker}-help`);
    await signup('Mama Put', `${marker}-food`);

    const flagged = (await c.get(`/admin/tenants?q=${marker}&flagged=true`)).json<AdminTenantList>();
    expect(flagged.items.map((t) => [t.id, t.flags])).toEqual([[shady.tenantId, ['gtbank']]]);
    expect((await c.get(`/admin/tenants?q=${marker}&flagged=false`)).json<AdminTenantList>().items).toHaveLength(1);

    // Restore the list afterwards: other tests in the file read it.
    const before = (await c.get('/admin/flag-words')).json<{ words: string[] }>().words;
    expect((await c.put('/admin/flag-words', { words: ['gt-bank'] })).statusCode).toBe(400); // letters and numbers only
    expect((await c.put('/admin/flag-words', { words: ['Mama', 'mama'] })).json<{ words: string[] }>().words).toEqual(['mama']);
    expect((await c.get(`/admin/tenants?q=${marker}&flagged=true`)).json<AdminTenantList>().items[0]?.flags).toEqual(['mama']);
    expect((await c.put('/admin/flag-words', { words: before })).statusCode).toBe(200);
  });

  it('shows one tenant in detail, and 404s an unknown one', async () => {
    const { c } = await loggedInAdmin();
    const t = await signup();
    const res = await c.get(`/admin/tenants/${t.tenantId}`);
    expect(res.statusCode).toBe(200);
    const detail = res.json<AdminTenantDetail>();
    expect(detail).toMatchObject({
      id: t.tenantId,
      members: [{ userId: t.userId, email: t.email, role: 'owner', emailVerified: false }],
      domains: [{ host: `${t.slug}.brandloomia.test`, type: 'subdomain', status: 'verified', isPrimary: true }],
      site: { status: 'draft', publishedAt: null },
      memberships: [{ planKey: TEST_TRIAL_PLAN, status: 'trialing', source: 'trial' }],
      invoices: [],
      payoutAccount: null,
    });
    expect((await c.get('/admin/tenants/00000000-0000-4000-8000-000000000000')).statusCode).toBe(404);
  });

  it('is admin-only and admin-host-only', async () => {
    expect((await client(app, { host: ADMIN_HOST, cookieName: 'bl_admin' }).get('/admin/tenants')).statusCode).toBe(401);
    expect((await client(app).get('/admin/tenants')).statusCode).toBe(404);
    const t = await signup();
    expect((await t.owner.get('/admin/tenants')).statusCode).toBe(404);
  });
});

describe('creating a tenant (MVP: admin creates a tenant and assigns a plan)', () => {
  it('creates the owner account, emails a set-password link, and starts the trial', async () => {
    const { c, id: adminId } = await loggedInAdmin();
    const email = uniqueEmail();
    const slug = uniqueSlug();
    const res = await c.post('/admin/tenants', { name: 'Bank Transfer Co', slug, owner: { email, name: 'Ada' } });
    expect(res.statusCode).toBe(201);
    const t = res.json<AdminTenantDetail>();
    expect(t).toMatchObject({ slug, owner: { email, name: 'Ada' }, plan: { key: TEST_TRIAL_PLAN, status: 'trialing' } });

    const user = await getPrisma().user.findUniqueOrThrow({ where: { email } });
    expect(user.passwordHash).toBeNull();
    const mail = await latestEmail(email);
    expect(mail.subject).toBe('Your Brandloomia account is ready');

    // The link sets a password (and verifies the email); then the owner can log in.
    expect((await client(app).post('/auth/password/reset', { token: mail.token, password: GOOD_PASSWORD })).statusCode).toBe(200);
    const login = await client(app).post('/auth/login', { email, password: GOOD_PASSWORD });
    expect(login.statusCode).toBe(200);
    expect(login.json<MeResponse>()).toMatchObject({ user: { emailVerified: true }, activeTenantId: t.id });

    const audit = await getPrisma().auditLog.findFirstOrThrow({ where: { tenantId: t.id, action: 'tenant.created' } });
    expect(audit).toMatchObject({ actorType: 'admin', actorId: adminId });
  });

  it('assigns a plan when asked, and reuses an existing user who owns no business', async () => {
    const { c } = await loggedInAdmin();
    const plan = await paidPlan('NGN', 500_000, 'monthly');
    const existing = await getPrisma().user.create({ data: { email: uniqueEmail() } });

    const res = await c.post('/admin/tenants', {
      name: 'Paid By Transfer',
      slug: uniqueSlug(),
      owner: { email: existing.email },
      planKey: plan.key,
      note: 'GTB transfer 0042',
    });
    expect(res.statusCode).toBe(201);
    const t = res.json<AdminTenantDetail>();
    expect(t.owner?.id).toBe(existing.id);
    expect(t.plan).toMatchObject({ key: plan.key, status: 'active' });
    expect(t.memberships[0]).toMatchObject({ planKey: plan.key, source: 'admin', note: 'GTB transfer 0042' });
    expect(t.memberships[1]).toMatchObject({ planKey: TEST_TRIAL_PLAN, status: 'cancelled' });
  });

  it('refuses an owner who already has a business, a taken slug, and a note without a plan', async () => {
    const { c } = await loggedInAdmin();
    const t = await signup();
    const owned = await c.post('/admin/tenants', { name: 'Second Shop', slug: uniqueSlug(), owner: { email: t.email } });
    expect(owned.statusCode).toBe(409);
    expect(errorOf(owned).details).toMatchObject({ fieldErrors: { 'owner.email': expect.any(Array) } });

    expect((await c.post('/admin/tenants', { name: 'Copy Cat', slug: t.slug, owner: { email: uniqueEmail() } })).statusCode).toBe(409);
    expect((await c.post('/admin/tenants', { name: 'No Plan', slug: uniqueSlug(), owner: { email: uniqueEmail() }, note: 'x' })).statusCode).toBe(400);
    expect((await c.post('/admin/tenants', { name: 'Bad Plan', slug: uniqueSlug(), owner: { email: uniqueEmail() }, planKey: 'no-such-plan' })).statusCode).toBe(400);
  });
});

describe('suspend, ban and reactivate (ADM-1, SECURITY.md#abuse)', () => {
  it('takes the site and dashboard offline, then restores them; audited with the reason', async () => {
    const { c } = await loggedInAdmin();
    const t = await signup();
    const host = `${t.slug}.brandloomia.test`;
    const resolve = () => app.inject({ method: 'GET', url: `/internal/sites/resolve?host=${host}`, headers: { host: 'api:4000' } });
    expect((await resolve()).statusCode).toBe(200);
    expect((await t.owner.get('/usage')).statusCode).toBe(200);

    const reason = 'Phishing page reported by GTBank';
    const banned = await c.put(`/admin/tenants/${t.tenantId}/status`, { status: 'banned', reason });
    expect(banned.statusCode).toBe(200);
    expect(banned.json<AdminTenantDetail>().status).toBe('banned');
    expect((await resolve()).statusCode).toBe(404);
    expect((await t.owner.get('/usage')).statusCode).not.toBe(200);

    const back = await c.put(`/admin/tenants/${t.tenantId}/status`, { status: 'active', reason: 'Owner proved ownership' });
    expect(back.json<AdminTenantDetail>().status).toBe('active');
    expect((await resolve()).statusCode).toBe(200);
    expect((await t.owner.get('/usage')).statusCode).toBe(200);

    const audit = await getPrisma().auditLog.findMany({ where: { tenantId: t.tenantId, action: { startsWith: 'admin.tenant.' } }, orderBy: { createdAt: 'asc' } });
    expect(audit.map((a) => [a.action, (a.metadata as { reason: string }).reason])).toEqual([
      ['admin.tenant.banned', reason],
      ['admin.tenant.reactivated', 'Owner proved ownership'],
    ]);
  });

  it('needs a reason and refuses deleted tenants', async () => {
    const { c } = await loggedInAdmin();
    const t = await signup();
    expect((await c.put(`/admin/tenants/${t.tenantId}/status`, { status: 'suspended', reason: 'short' })).statusCode).toBe(400);
    await getPrisma().tenant.update({ where: { id: t.tenantId }, data: { status: 'deleted' } });
    expect(errorOf(await c.put(`/admin/tenants/${t.tenantId}/status`, { status: 'active', reason: 'Bring it back please' })).code).toBe('BUSINESS_RULE');
  });
});

describe('payment gateway key (ADM-3)', () => {
  function gatewayApp(encryptionKey: Buffer | null, envSecretKey: string | null = null) {
    const made: string[] = [];
    const payments = createGatewayProvider({
      envSecretKey,
      encryptionKey,
      create: (secretKey) => {
        made.push(secretKey);
        return { provider: 'paystack' } as PaymentGateway;
      },
    });
    return { payments, made };
  }

  it('stores the key encrypted, never returns it, and uses it over the env key', async () => {
    const key = randomBytes(32);
    const { payments, made } = gatewayApp(key, 'sk_test_fromenv0001');
    const gwApp = await buildTestApp({ payments });
    try {
      const { c } = await loggedInAdmin(gwApp);
      expect((await c.get('/admin/payment-gateway')).json<PaymentGatewayStatus>()).toEqual({
        provider: 'paystack',
        source: 'env',
        mode: 'test',
        keyLast4: '0001',
        updatedAt: null,
        canStoreKeys: true,
      });

      expect((await c.put('/admin/payment-gateway', { secretKey: 'pk_test_wrongkind' })).statusCode).toBe(400);
      const secretKey = 'sk_live_adminsaved9876';
      const saved = await c.put('/admin/payment-gateway', { secretKey });
      expect(saved.statusCode).toBe(200);
      expect(saved.body).not.toContain(secretKey);
      expect(saved.json<PaymentGatewayStatus>()).toMatchObject({ source: 'admin', mode: 'live', keyLast4: '9876' });

      const row = await getPrisma().platformSetting.findUniqueOrThrow({ where: { key: PAYSTACK_SECRET_SETTING } });
      expect(row.isSecret).toBe(true);
      expect(row.valueEncrypted).not.toContain(secretKey);
      expect(decryptSecret(key, row.valueEncrypted!)).toBe(secretKey);

      await payments.get();
      expect(made.at(-1)).toBe(secretKey);

      const audit = await getPrisma().auditLog.findFirstOrThrow({ where: { action: 'admin.gateway.updated' }, orderBy: { createdAt: 'desc' } });
      expect(JSON.stringify(audit.metadata)).not.toContain(secretKey);
      expect(audit.metadata).toMatchObject({ keyLast4: '9876', mode: 'live' });

      const cleared = await c.delete('/admin/payment-gateway');
      expect(cleared.json<PaymentGatewayStatus>()).toMatchObject({ source: 'env', keyLast4: '0001' });
      await payments.get();
      expect(made.at(-1)).toBe('sk_test_fromenv0001');
    } finally {
      await getPrisma().platformSetting.deleteMany({ where: { key: PAYSTACK_SECRET_SETTING } });
      await gwApp.close();
    }
  });

  it('refuses to save keys without ENCRYPTION_KEY', async () => {
    const { payments } = gatewayApp(null);
    const gwApp = await buildTestApp({ payments });
    try {
      const { c } = await loggedInAdmin(gwApp);
      expect((await c.get('/admin/payment-gateway')).json<PaymentGatewayStatus>()).toMatchObject({ source: null, canStoreKeys: false });
      const res = await c.put('/admin/payment-gateway', { secretKey: 'sk_test_abc123' });
      expect(res.statusCode).toBe(503);
    } finally {
      await gwApp.close();
    }
  });
});

describe('marketing SEO (ADM-7)', () => {
  it('serves defaults publicly, and admins replace them', async () => {
    const { c } = await loggedInAdmin();
    const pub = () => client(app, { host: 'brandloomia.test' }).get('/marketing/seo');
    expect((await pub()).statusCode).toBe(200);

    expect((await c.put('/admin/marketing-seo', { titleTemplate: 'no placeholder' })).statusCode).toBe(400);
    const body = {
      defaultTitle: 'Brandloomia — websites for Nigerian businesses',
      titleTemplate: '%s · Brandloomia',
      description: 'Build a site and sell online.',
      twitterHandle: '@brandloomia',
      allowIndexing: false,
      sitemapExcludedPaths: ['/careers'],
    };
    const saved = await c.put('/admin/marketing-seo', body);
    expect(saved.statusCode).toBe(200);
    expect((await pub()).json<MarketingSeo>()).toEqual({ ...body, ogImageUrl: null });
    await getPrisma().platformSetting.deleteMany({ where: { key: 'marketing.seo' } });
  });
});

describe('platform stats (ADM-8)', () => {
  it('counts tenants and sums MRR and revenue per currency', async () => {
    const { c } = await loggedInAdmin();
    // A currency no other test uses, so parallel test files don't change these sums.
    const monthly = await paidPlan('XTS', 5_000, 'monthly');
    const yearly = await paidPlan('XTS', 120_000, 'yearly');
    const before = (await c.get('/admin/stats')).json<PlatformStats>();

    for (const plan of [monthly, yearly]) {
      const t = await signup();
      await c.post(`/admin/tenants/${t.tenantId}/memberships`, { planKey: plan.key });
      await withTenantTransaction(t.tenantId, (tx) =>
        tx.subscriptionInvoice.create({
          data: { tenantId: t.tenantId, planId: plan.id, reference: `BL-SUB-${uniqueSlug()}`, status: 'paid', subtotalMinor: plan.priceMinor, amountMinor: plan.priceMinor, currency: 'XTS', paidAt: new Date() },
        }),
      );
    }

    const res = await c.get('/admin/stats');
    expect(res.statusCode).toBe(200);
    const after = res.json<PlatformStats>();
    expect(after.tenants.total).toBeGreaterThanOrEqual(before.tenants.total + 2);
    expect(after.tenants.newLast7Days).toBeGreaterThanOrEqual(2);
    expect(after.plans.active).toBeGreaterThanOrEqual(2);
    expect(after.mrr).toContainEqual({ currency: 'XTS', amountMinor: 5_000 + 10_000 });
    expect(after.revenue.last30Days).toContainEqual({ currency: 'XTS', amountMinor: 125_000 });
    expect(after.revenue.allTime).toContainEqual({ currency: 'XTS', amountMinor: 125_000 });
  });
});

describe('audit log (ADM-9)', () => {
  it('filters by tenant and action prefix, newest first, with paging', async () => {
    const { c } = await loggedInAdmin();
    const t = await signup();
    await c.put(`/admin/tenants/${t.tenantId}/status`, { status: 'suspended', reason: 'Checking the audit log' });
    await c.put(`/admin/tenants/${t.tenantId}/status`, { status: 'active', reason: 'Checking the audit log' });

    const res = await c.get(`/admin/audit-logs?tenantId=${t.tenantId}&action=admin.tenant.`);
    expect(res.statusCode).toBe(200);
    const { items } = res.json<{ items: AuditLogEntry[] }>();
    expect(items.map((e) => e.action)).toEqual(['admin.tenant.reactivated', 'admin.tenant.suspended']);

    const all = (await c.get(`/admin/audit-logs?tenantId=${t.tenantId}&limit=1`)).json<{ items: AuditLogEntry[]; nextCursor: string }>();
    expect(all.items).toHaveLength(1);
    const next = (await c.get(`/admin/audit-logs?tenantId=${t.tenantId}&limit=1&cursor=${all.nextCursor}`)).json<{ items: AuditLogEntry[] }>();
    expect(next.items[0]?.id).not.toBe(all.items[0]?.id);
    expect((await c.get('/admin/audit-logs?action=Bad Action')).statusCode).toBe(400);
  });
});

describe('failed emails (NOT-4)', () => {
  it('lists failed sends without their body and queues one again', async () => {
    const { c } = await loggedInAdmin();
    const to = uniqueEmail();
    const queue = new Queue(QUEUE_NAME, { connection: getRedis() });
    // Fail exactly this job: LIFO puts it next in line, and a worker that isn't running takes
    // only it (other test files' queued emails stay put).
    const added = await queue.add('email.send', { to, subject: 'Your order', text: 'secret link https://x/?token=abc' }, { lifo: true, attempts: 1 });
    const worker = new Worker(QUEUE_NAME, null, { connection: { url: process.env.REDIS_URL!, maxRetriesPerRequest: null }, autorun: false });
    const job = await worker.getNextJob('test-token');
    expect(job?.id).toBe(added.id);
    await job!.moveToFailed(new Error('SMTP 550 mailbox unavailable'), 'test-token', false);
    await worker.close();

    const res = await c.get('/admin/email-failures?limit=100');
    expect(res.statusCode).toBe(200);
    expect(res.body).not.toContain('token=abc');
    const mine = res.json<{ items: EmailFailure[] }>().items.find((f) => f.to === to);
    expect(mine).toMatchObject({ jobId: added.id, subject: 'Your order', error: 'SMTP 550 mailbox unavailable', tenantId: null });

    expect((await c.post(`/admin/email-failures/${added.id!}/retry`)).statusCode).toBe(202);
    const again = (await c.get('/admin/email-failures?limit=100')).json<{ items: EmailFailure[] }>().items;
    expect(again.find((f) => f.to === to)).toBeUndefined();
    expect((await c.post(`/admin/email-failures/${added.id!}/retry`)).statusCode).toBe(404);
    await (await queue.getJob(added.id!))?.remove();
  });
});
