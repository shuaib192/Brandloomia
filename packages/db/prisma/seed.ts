// Local/dev seed (docs/architecture/DATA-MODEL.md#seed-data). Idempotent: safe to re-run.
// Uses the admin (BYPASSRLS) role because it writes tenant-owned rows for several tenants.
// Plans and the first admin user arrive with PLANS-AND-GATING / AUTH-6.
import { disconnectPrismaAdmin, getPrismaAdmin } from '../src/admin.js';

const rootHost = (process.env.ROOT_DOMAIN ?? 'localhost:3000').split(':')[0]!;
const db = getPrismaAdmin();

const DEMO_TENANTS = [
  { slug: 'demo-shop', name: 'Demo Shop', templateKey: 'storefront', owner: 'owner@demo-shop.test' },
  { slug: 'demo-agency', name: 'Demo Agency', templateKey: 'classic-business', owner: 'owner@demo-agency.test' },
];

try {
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
