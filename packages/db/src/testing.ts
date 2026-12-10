// Integration-test helpers (docs/engineering/TESTING.md). Tests never touch the dev database:
// each package gets its own `<db>_test_<suffix>` database, recreated and migrated once per run,
// and tests connect as the same restricted roles as production.
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { createPrismaClient } from './client.js';
import type { PrismaClient } from './generated/prisma/client.js';
import type { TenantModelName } from './generated/tenant-models.js';

const DB_URL_VARS = ['DATABASE_URL', 'DATABASE_ADMIN_URL', 'DATABASE_MIGRATE_URL'] as const;
const ROOT_ENV = fileURLToPath(new URL('../../../.env', import.meta.url));
const ORIGINAL_MIGRATE_URL = 'BRANDLOOMIA_DEV_MIGRATE_URL';

function loadRootEnv(): void {
  // Never overrides variables that are already set (CI passes real env vars).
  if (existsSync(ROOT_ENV)) process.loadEnvFile(ROOT_ENV);
}

function toTestUrl(url: string, suffix: string): string {
  const parsed = new URL(url);
  const name = parsed.pathname.replace(/^\//, '').replace(/_test_\w+$/, '');
  if (!name) throw new Error(`Database URL has no database name: ${parsed.origin}`);
  parsed.pathname = `/${name}_test_${suffix}`;
  return parsed.toString();
}

/**
 * Points DATABASE_* at the test database for `suffix`. Call from a Vitest `setupFiles`
 * module so every test worker uses it.
 */
export function useTestDatabase(suffix: string): void {
  loadRootEnv();
  for (const name of DB_URL_VARS) {
    const value = process.env[name];
    if (!value) throw new Error(`Integration tests need ${name} (see .env.example)`);
    if (name === 'DATABASE_MIGRATE_URL' && !process.env[ORIGINAL_MIGRATE_URL]) {
      process.env[ORIGINAL_MIGRATE_URL] = value;
    }
    process.env[name] = toTestUrl(value, suffix);
  }
}

/**
 * Drops and recreates the test database for `suffix`, then applies all migrations.
 * Call from a Vitest `globalSetup` module (once per run).
 */
/** `seed` runs once on the fresh test database (owner role), e.g. for platform settings every test expects. */
export async function prepareTestDatabase(suffix: string, seed?: (db: PrismaClient) => Promise<void>): Promise<void> {
  loadRootEnv();
  const devMigrateUrl = process.env[ORIGINAL_MIGRATE_URL] ?? process.env.DATABASE_MIGRATE_URL;
  if (!devMigrateUrl) throw new Error('Integration tests need DATABASE_MIGRATE_URL');
  const testMigrateUrl = toTestUrl(devMigrateUrl, suffix);
  const testDbName = new URL(testMigrateUrl).pathname.slice(1);

  // The owner role has CREATEDB in dev/CI (infra/docker/postgres-init/01-roles.sql).
  const owner = createPrismaClient(devMigrateUrl);
  try {
    await owner.$executeRawUnsafe(`DROP DATABASE IF EXISTS "${testDbName}" WITH (FORCE)`);
    await owner.$executeRawUnsafe(`CREATE DATABASE "${testDbName}"`);
  } finally {
    await owner.$disconnect();
  }

  const prismaCli = createRequire(import.meta.url).resolve('prisma/build/index.js');
  execFileSync(process.execPath, [prismaCli, 'migrate', 'deploy'], {
    cwd: fileURLToPath(new URL('..', import.meta.url)),
    env: { ...process.env, DATABASE_MIGRATE_URL: testMigrateUrl },
    stdio: 'pipe',
  });

  if (seed) {
    const db = createPrismaClient(testMigrateUrl);
    try {
      await seed(db);
    } finally {
      await db.$disconnect();
    }
  }
}

export interface TenantFixture {
  id: string;
  slug: string;
  host: string;
  /** One row id per tenant-owned model. */
  ids: Record<TenantModelName, string>;
}

type Created = Partial<Record<TenantModelName, string>>;
type Fixture = (db: PrismaClient, tenantId: string, created: Created) => Promise<{ id: string }>;

/** Id of a row an earlier fixture created; fixtures below are listed in dependency order. */
function need(created: Created, model: TenantModelName): string {
  const id = created[model];
  if (!id) throw new Error(`Fixture order: ${model} must be created before it is used`);
  return id;
}

const uid = (): string => randomUUID();
const CURRENCY = 'NGN';

async function makePlan(db: PrismaClient): Promise<string> {
  const plan = await db.plan.create({
    data: {
      key: `test-${uid()}`,
      name: 'Test plan',
      priceMinor: 500_000,
      currency: CURRENCY,
      term: 'monthly',
      features: {},
      limits: {},
    },
  });
  return plan.id;
}

/**
 * Creates one row of every tenant-owned model for a tenant. Adding a model to the schema
 * without adding it here is a type error, so isolation tests can't silently skip it.
 * Entries run in insertion order; each may use ids created by the entries above it.
 */
export const TENANT_MODEL_FIXTURES: Record<TenantModelName, Fixture> = {
  // site
  Site: (db, tenantId) => db.site.create({ data: { tenantId } }),
  Page: (db, tenantId, c) => db.page.create({ data: { tenantId, siteId: need(c, 'Site'), slug: '', title: 'Home' } }),
  Section: (db, tenantId, c) =>
    db.section.create({ data: { tenantId, pageId: need(c, 'Page'), type: 'hero', data: {} } }),
  SiteVersion: (db, tenantId, c) =>
    db.siteVersion.create({ data: { tenantId, siteId: need(c, 'Site'), snapshot: {} } }),
  Menu: (db, tenantId, c) =>
    db.menu.create({ data: { tenantId, siteId: need(c, 'Site'), key: 'header', name: 'Header' } }),
  MenuItem: (db, tenantId, c) =>
    db.menuItem.create({
      data: { tenantId, menuId: need(c, 'Menu'), label: 'Home', link: { kind: 'url', url: 'https://example.com' } },
    }),
  MediaAsset: (db, tenantId) =>
    db.mediaAsset.create({
      data: {
        tenantId,
        kind: 'image',
        storageKey: `t/${tenantId}/img/${uid()}/original.jpg`,
        originalFilename: 'photo.jpg',
        mime: 'image/jpeg',
      },
    }),
  ContactMessage: (db, tenantId) =>
    db.contactMessage.create({ data: { tenantId, name: 'Ada', email: 'ada@example.com', message: 'Hello' } }),
  PageViewDaily: (db, tenantId) =>
    db.pageViewDaily.create({ data: { tenantId, date: new Date('2026-01-01'), path: '/', views: 1 } }),

  // billing & money
  Membership: async (db, tenantId) =>
    db.membership.create({
      data: {
        tenantId,
        planId: await makePlan(db),
        status: 'trialing',
        source: 'trial',
        startsAt: new Date(),
        expiresAt: new Date(Date.now() + 14 * 86_400_000),
      },
    }),
  SubscriptionInvoice: async (db, tenantId) =>
    db.subscriptionInvoice.create({
      data: {
        tenantId,
        planId: await makePlan(db),
        reference: `BL-SUB-${uid()}`,
        subtotalMinor: 500_000,
        amountMinor: 500_000,
        currency: CURRENCY,
      },
    }),
  TenantPayoutAccount: (db, tenantId) =>
    db.tenantPayoutAccount.create({
      data: { tenantId, bankCode: '058', accountNumber: '0123456789', accountName: 'ADA STORES' },
    }),

  // customers
  Customer: (db, tenantId) => db.customer.create({ data: { tenantId, email: 'customer@example.com' } }),
  CustomerSession: (db, tenantId, c) =>
    db.customerSession.create({
      data: { tenantId, customerId: need(c, 'Customer'), tokenHash: uid(), expiresAt: new Date(Date.now() + 86_400_000) },
    }),
  CustomerToken: (db, tenantId, c) =>
    db.customerToken.create({
      data: {
        tenantId,
        customerId: need(c, 'Customer'),
        type: 'account_claim',
        tokenHash: uid(),
        expiresAt: new Date(Date.now() + 86_400_000),
      },
    }),
  CustomerAddress: (db, tenantId, c) =>
    db.customerAddress.create({
      data: { tenantId, customerId: need(c, 'Customer'), name: 'Ada', line1: '1 Marina', city: 'Lagos', country: 'NG' },
    }),

  // content
  PostCategory: (db, tenantId) => db.postCategory.create({ data: { tenantId, name: 'News', slug: 'news' } }),
  Post: (db, tenantId, c) =>
    db.post.create({
      data: { tenantId, categoryId: need(c, 'PostCategory'), slug: 'hello', title: 'Hello', content: {} },
    }),
  PortfolioCategory: (db, tenantId) =>
    db.portfolioCategory.create({ data: { tenantId, name: 'Branding', slug: 'branding' } }),
  PortfolioItem: (db, tenantId, c) =>
    db.portfolioItem.create({
      data: { tenantId, categoryId: need(c, 'PortfolioCategory'), slug: 'project', title: 'Project' },
    }),
  PortfolioImage: (db, tenantId, c) =>
    db.portfolioImage.create({
      data: { tenantId, portfolioItemId: need(c, 'PortfolioItem'), mediaAssetId: need(c, 'MediaAsset') },
    }),
  Service: (db, tenantId) => db.service.create({ data: { tenantId, slug: 'consulting', name: 'Consulting' } }),
  Testimonial: (db, tenantId) =>
    db.testimonial.create({ data: { tenantId, authorName: 'Ada', quote: 'Great', rating: 5 } }),
  TeamMember: (db, tenantId) => db.teamMember.create({ data: { tenantId, name: 'Ada' } }),
  Faq: (db, tenantId) => db.faq.create({ data: { tenantId, question: 'Why?', answer: {} } }),

  // shop
  Category: (db, tenantId) => db.category.create({ data: { tenantId, name: 'Shoes', slug: 'shoes' } }),
  Product: (db, tenantId, c) =>
    db.product.create({
      data: {
        tenantId,
        categoryId: need(c, 'Category'),
        slug: 'sneaker',
        name: 'Sneaker',
        priceMinor: 1_500_000,
        currency: CURRENCY,
        stock: 10,
      },
    }),
  ProductImage: (db, tenantId, c) =>
    db.productImage.create({ data: { tenantId, productId: need(c, 'Product'), mediaAssetId: need(c, 'MediaAsset') } }),
  Variant: (db, tenantId, c) =>
    db.variant.create({ data: { tenantId, productId: need(c, 'Product'), name: 'Red / 42', stock: 3 } }),
  Cart: (db, tenantId, c) =>
    db.cart.create({
      data: {
        tenantId,
        customerId: need(c, 'Customer'),
        currency: CURRENCY,
        expiresAt: new Date(Date.now() + 86_400_000),
      },
    }),
  CartItem: (db, tenantId, c) =>
    db.cartItem.create({
      data: { tenantId, cartId: need(c, 'Cart'), productId: need(c, 'Product'), variantId: need(c, 'Variant'), quantity: 1 },
    }),
  ShippingZone: (db, tenantId) =>
    db.shippingZone.create({ data: { tenantId, name: 'Lagos', countries: ['NG'], regions: ['Lagos'] } }),
  ShippingMethod: (db, tenantId, c) =>
    db.shippingMethod.create({
      data: { tenantId, zoneId: need(c, 'ShippingZone'), name: 'Standard', priceMinor: 200_000, currency: CURRENCY },
    }),
  Order: (db, tenantId, c) =>
    db.order.create({
      data: {
        tenantId,
        number: 1001,
        reference: `BL-ORD-${uid()}`,
        customerId: need(c, 'Customer'),
        email: 'customer@example.com',
        name: 'Ada',
        currency: CURRENCY,
        subtotalMinor: 1_500_000,
        shippingMinor: 200_000,
        totalMinor: 1_700_000,
        shippingMethodId: need(c, 'ShippingMethod'),
      },
    }),
  OrderItem: (db, tenantId, c) =>
    db.orderItem.create({
      data: {
        tenantId,
        orderId: need(c, 'Order'),
        productId: need(c, 'Product'),
        name: 'Sneaker',
        unitPriceMinor: 1_500_000,
        quantity: 1,
        totalMinor: 1_500_000,
        currency: CURRENCY,
      },
    }),
  OrderEvent: (db, tenantId, c) =>
    db.orderEvent.create({
      data: { tenantId, orderId: need(c, 'Order'), type: 'status_changed', toStatus: 'pending', actorType: 'system' },
    }),
  Settlement: (db, tenantId) =>
    db.settlement.create({
      data: { tenantId, providerRef: uid(), status: 'pending', amountMinor: 1_650_000, currency: CURRENCY },
    }),
  Payment: (db, tenantId, c) =>
    db.payment.create({
      data: {
        tenantId,
        orderId: need(c, 'Order'),
        settlementId: need(c, 'Settlement'),
        providerRef: uid(),
        channel: 'card',
        status: 'success',
        amountMinor: 1_700_000,
        commissionMinor: 25_500,
        providerFeeMinor: 25_500,
        tenantAmountMinor: 1_649_000,
        currency: CURRENCY,
        paidAt: new Date(),
      },
    }),
  Refund: (db, tenantId, c) =>
    db.refund.create({ data: { tenantId, paymentId: need(c, 'Payment'), amountMinor: 100_000, currency: CURRENCY } }),
  Coupon: (db, tenantId) => db.coupon.create({ data: { tenantId, code: 'WELCOME10', type: 'percent', value: 1000 } }),
  CouponRedemption: (db, tenantId, c) =>
    db.couponRedemption.create({
      data: {
        tenantId,
        couponId: need(c, 'Coupon'),
        orderId: need(c, 'Order'),
        customerId: need(c, 'Customer'),
        amountMinor: 0,
        currency: CURRENCY,
      },
    }),
  WishlistItem: (db, tenantId, c) =>
    db.wishlistItem.create({ data: { tenantId, customerId: need(c, 'Customer'), productId: need(c, 'Product') } }),
  Review: (db, tenantId, c) =>
    db.review.create({
      data: { tenantId, productId: need(c, 'Product'), customerId: need(c, 'Customer'), authorName: 'Ada', rating: 5 },
    }),

  // vCards & donations
  VCard: (db, tenantId) => db.vCard.create({ data: { tenantId, slug: 'ada', fullName: 'Ada Lovelace' } }),
  DonationCategory: (db, tenantId) =>
    db.donationCategory.create({ data: { tenantId, name: 'Education', slug: 'education' } }),
  DonationCause: (db, tenantId, c) =>
    db.donationCause.create({
      data: { tenantId, categoryId: need(c, 'DonationCategory'), slug: 'books', title: 'Books', currency: CURRENCY },
    }),
  Donation: (db, tenantId, c) =>
    db.donation.create({
      data: {
        tenantId,
        causeId: need(c, 'DonationCause'),
        reference: `BL-DON-${uid()}`,
        donorEmail: 'donor@example.com',
        amountMinor: 500_000,
        currency: CURRENCY,
      },
    }),
  DonationSettings: (db, tenantId) =>
    db.donationSettings.create({ data: { tenantId, presetAmountsMinor: [100_000, 500_000], currency: CURRENCY } }),

  // bookings
  RoomType: (db, tenantId) =>
    db.roomType.create({
      data: { tenantId, slug: 'deluxe', name: 'Deluxe', nightlyPriceMinor: 4_000_000, currency: CURRENCY },
    }),
  RoomTypeImage: (db, tenantId, c) =>
    db.roomTypeImage.create({
      data: { tenantId, roomTypeId: need(c, 'RoomType'), mediaAssetId: need(c, 'MediaAsset') },
    }),
  Amenity: (db, tenantId) => db.amenity.create({ data: { tenantId, name: 'Wi-Fi' } }),
  RoomTypeAmenity: (db, tenantId, c) =>
    db.roomTypeAmenity.create({
      data: { tenantId, roomTypeId: need(c, 'RoomType'), amenityId: need(c, 'Amenity') },
    }),
  Room: (db, tenantId, c) => db.room.create({ data: { tenantId, roomTypeId: need(c, 'RoomType'), name: '101' } }),
  Booking: (db, tenantId, c) =>
    db.booking.create({
      data: {
        tenantId,
        reference: `BL-BKG-${uid()}`,
        roomTypeId: need(c, 'RoomType'),
        roomId: need(c, 'Room'),
        customerId: need(c, 'Customer'),
        guestName: 'Ada',
        guestEmail: 'ada@example.com',
        checkIn: new Date('2026-03-01'),
        checkOut: new Date('2026-03-03'),
        currency: CURRENCY,
        nightlyMinor: 4_000_000,
        totalMinor: 8_000_000,
      },
    }),

  // courses
  CourseCategory: (db, tenantId) => db.courseCategory.create({ data: { tenantId, name: 'Design', slug: 'design' } }),
  Instructor: (db, tenantId) => db.instructor.create({ data: { tenantId, name: 'Ada' } }),
  Course: (db, tenantId, c) =>
    db.course.create({
      data: {
        tenantId,
        categoryId: need(c, 'CourseCategory'),
        instructorId: need(c, 'Instructor'),
        slug: 'intro',
        title: 'Intro',
        currency: CURRENCY,
      },
    }),
  CourseModule: (db, tenantId, c) =>
    db.courseModule.create({ data: { tenantId, courseId: need(c, 'Course'), title: 'Basics' } }),
  Lesson: (db, tenantId, c) =>
    db.lesson.create({ data: { tenantId, moduleId: need(c, 'CourseModule'), title: 'Quiz 1', type: 'quiz' } }),
  Quiz: (db, tenantId, c) => db.quiz.create({ data: { tenantId, lessonId: need(c, 'Lesson') } }),
  QuizQuestion: (db, tenantId, c) =>
    db.quizQuestion.create({
      data: { tenantId, quizId: need(c, 'Quiz'), type: 'true_false', prompt: 'Is it?', options: [] },
    }),
  CourseEnrollment: (db, tenantId, c) =>
    db.courseEnrollment.create({
      data: { tenantId, courseId: need(c, 'Course'), customerId: need(c, 'Customer'), orderId: need(c, 'Order') },
    }),
  LessonProgress: (db, tenantId, c) =>
    db.lessonProgress.create({
      data: { tenantId, enrollmentId: need(c, 'CourseEnrollment'), lessonId: need(c, 'Lesson') },
    }),
  QuizAttempt: (db, tenantId, c) =>
    db.quizAttempt.create({
      data: { tenantId, enrollmentId: need(c, 'CourseEnrollment'), quizId: need(c, 'Quiz'), answers: {} },
    }),
};

/**
 * Creates an active tenant with a verified subdomain and one row of every tenant-owned
 * model. Pass an admin (BYPASSRLS) client.
 */
export async function createTenantFixture(
  admin: PrismaClient,
  { slug, rootDomain = 'localhost' }: { slug: string; rootDomain?: string },
): Promise<TenantFixture> {
  const host = `${slug}.${rootDomain}`;
  const tenant = await admin.tenant.create({
    data: {
      slug,
      name: `Tenant ${slug}`,
      domains: { create: { host, type: 'subdomain', status: 'verified', isPrimary: true } },
    },
  });
  const created: Created = {};
  for (const [model, create] of Object.entries(TENANT_MODEL_FIXTURES) as [TenantModelName, Fixture][]) {
    created[model] = (await create(admin, tenant.id, created)).id;
  }
  return { id: tenant.id, slug, host, ids: created as Record<TenantModelName, string> };
}
