// Local/dev seed (docs/architecture/DATA-MODEL.md#seed-data). Idempotent: safe to re-run.
// Uses the admin (BYPASSRLS) role because it writes tenant-owned rows for several tenants.
// The first admin user comes from `pnpm --filter @brandloomia/api admin:create` (AUTH-6).
import { disconnectPrismaAdmin, getPrismaAdmin } from '../src/admin.js';

const rootHost = (process.env.ROOT_DOMAIN ?? 'localhost:3000').split(':')[0]!;
const db = getPrismaAdmin();

const DEMO_TENANTS = [
  { slug: 'demo-shop', name: 'Demo Shop', templateKey: 'storefront', owner: 'owner@demo-shop.test' },
  { slug: 'demo-agency', name: 'Demo Agency', templateKey: 'classic-business', owner: 'owner@demo-agency.test' },
];

// PLACEHOLDER plans from the OPEN-DECISIONS.md D-3 draft table. Prices, the features the draft
// doesn't mention (ecommerce, blog, analytics) and commissionBps are made up until D-3 is
// decided. Upserted by key with `update: {}`, so re-seeding never overwrites admin edits.
// `free` is the fallback for tenants without a current membership (PLANS-AND-GATING.md).
const PLANS = [
  {
    key: 'free', name: 'Free', priceMinor: 0, trialDays: 14, sortOrder: 0,
    features: { ecommerce: true, blog: true, customDomain: false, removeBranding: false, staff: false, analytics: false },
    limits: { pages: 3, products: 5, categories: 3, subcategories: 3, ordersPerMonth: 20, storageMb: 100, staffSeats: 0, vcards: 0, maxVideoMb: 0 },
  },
  {
    key: 'starter', name: 'Starter', priceMinor: 5_000_00, trialDays: 0, sortOrder: 1,
    features: { ecommerce: true, blog: true, customDomain: false, removeBranding: false, staff: false, analytics: true },
    limits: { pages: 10, products: 50, categories: 10, subcategories: 20, ordersPerMonth: 200, storageMb: 1024, staffSeats: 0, vcards: 0, maxVideoMb: 0 },
  },
  {
    key: 'business', name: 'Business', priceMinor: 15_000_00, trialDays: 0, sortOrder: 2,
    features: { ecommerce: true, blog: true, customDomain: true, removeBranding: true, staff: true, analytics: true },
    limits: { pages: 30, products: 500, categories: 50, subcategories: 100, ordersPerMonth: 2000, storageMb: 5120, staffSeats: 2, vcards: 0, maxVideoMb: 0 },
  },
  {
    key: 'pro', name: 'Pro', priceMinor: 40_000_00, trialDays: 0, sortOrder: 3,
    features: { ecommerce: true, blog: true, customDomain: true, removeBranding: true, staff: true, analytics: true },
    limits: { pages: null, products: 5000, categories: null, subcategories: null, ordersPerMonth: null, storageMb: 20480, staffSeats: 10, vcards: 0, maxVideoMb: 0 },
  },
] as const;

try {
  for (const p of PLANS) {
    await db.plan.upsert({
      where: { key: p.key },
      update: {},
      create: { ...p, currency: 'NGN', term: 'monthly', isPublic: true, commissionBps: 0 },
    });
  }
  process.stdout.write(`seeded plans: ${PLANS.map((p) => p.key).join(', ')} (placeholders until D-3)
`);

  for (const t of DEMO_TENANTS) {
    const host = `${t.slug}.${rootHost}`;
    const tenant = await db.tenant.upsert({
      where: { slug: t.slug },
      update: {},
      create: { slug: t.slug, name: t.name },
    });
    await db.domain.upsert({
      where: { host },
      update: {},
      create: { tenantId: tenant.id, host, type: 'subdomain', status: 'verified', isPrimary: true },
    });
    await db.site.upsert({
      where: { tenantId: tenant.id },
      update: {},
      create: { tenantId: tenant.id, templateKey: t.templateKey },
    });
    const owner = await db.user.upsert({
      where: { email: t.owner },
      update: {},
      create: { email: t.owner, name: `${t.name} Owner`, emailVerifiedAt: new Date() },
    });
    await db.tenantMember.upsert({
      where: { tenantId_userId: { tenantId: tenant.id, userId: owner.id } },
      update: {},
      create: { tenantId: tenant.id, userId: owner.id, role: 'owner' },
    });
    process.stdout.write(`seeded ${t.slug} → http://${host}  (owner ${t.owner}, no password until auth lands)\n`);
  }
} finally {
  await disconnectPrismaAdmin();
}
