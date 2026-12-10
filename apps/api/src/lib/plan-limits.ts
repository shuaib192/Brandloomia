// Counting usage and enforcing plan limits. docs/architecture/PLANS-AND-GATING.md
//
// Create services call assertWithinLimit INSIDE the transaction that creates the thing:
//
//   await withTenantTransaction(ctx.tenant.id, async (tx) => {
//     await assertWithinLimit(tx, ctx, 'pages');
//     return tx.page.create({ ... });
//   });
//
// It takes a transaction-scoped advisory lock per (tenantId, limit), so two parallel requests
// can't both slip under the limit.
import { withTenantTransaction, type Prisma } from '@brandloomia/db';
import { COUNTED_LIMITS, type CountedLimit, type Entitlement, type UsageResponse } from '@brandloomia/shared';
import { upgradeForLimit } from './entitlement.js';
import { AppError } from './errors.js';

const MiB = 1024 * 1024;
/** Storage counts pending uploads (they hold their space, like invites hold seats) but not
 *  failed or deleted ones. */
const MEDIA_COUNTED = { deletedAt: null, status: { not: 'failed' as const } };

/**
 * Limits that block creation. `ordersPerMonth` is never enforced: on hitting it the order is
 * still accepted and the tenant is warned (PLANS-AND-GATING.md#where-each-limit-is-checked).
 */
export type EnforcedLimit = Exclude<CountedLimit, 'ordersPerMonth'>;

export interface LimitContext {
  tenant: { id: string; timezone: string };
  entitlement: Entitlement;
}

type Tx = Prisma.TransactionClient;

/** Current usage. Run inside withTenantTransaction (tenant tables are RLS-scoped). */
export async function countUsage(tx: Tx, tenant: LimitContext['tenant'], limit: CountedLimit): Promise<number> {
  switch (limit) {
    case 'pages':
      return tx.page.count();
    case 'products':
      // Archived and deleted products don't count; restoring one is checked again.
      return tx.product.count({ where: { deletedAt: null, status: { in: ['draft', 'active'] } } });
    case 'categories':
      return tx.category.count({ where: { parentId: null } });
    case 'subcategories':
      return tx.category.count({ where: { parentId: { not: null } } });
    case 'vcards':
      return tx.vCard.count();
    case 'staffSeats': {
      // Platform tables: filter by tenant explicitly. Pending invitations hold a seat, so
      // invites can't overshoot the limit.
      const [members, pending] = await Promise.all([
        tx.tenantMember.count({ where: { tenantId: tenant.id, role: 'staff' } }),
        tx.staffInvitation.count({
          where: { tenantId: tenant.id, acceptedAt: null, revokedAt: null, expiresAt: { gt: new Date() } },
        }),
      ]);
      return members + pending;
    }
    case 'storageMb': {
      const { _sum } = await tx.mediaAsset.aggregate({ where: MEDIA_COUNTED, _sum: { bytes: true } });
      return Math.ceil((_sum.bytes ?? 0) / MiB);
    }
    case 'ordersPerMonth': {
      // Paid orders this calendar month in the tenant's timezone.
      const rows = await tx.$queryRaw<{ n: bigint }[]>`
        SELECT count(*) AS n FROM "Order"
        WHERE "paidAt" >= (date_trunc('month', now() AT TIME ZONE ${tenant.timezone}) AT TIME ZONE ${tenant.timezone})`;
      return Number(rows[0]?.n ?? 0);
    }
  }
}

async function storageBytes(tx: Tx): Promise<number> {
  const { _sum } = await tx.mediaAsset.aggregate({ where: MEDIA_COUNTED, _sum: { bytes: true } });
  return _sum.bytes ?? 0;
}

/**
 * Throws 403 PLAN_LIMIT_REACHED when adding `adding` more (bytes for storageMb) would exceed
 * the plan. Must run inside the same transaction as the create.
 */
export async function assertWithinLimit(tx: Tx, ctx: LimitContext, limit: EnforcedLimit, adding = 1): Promise<void> {
  const max = ctx.entitlement.limits[limit];
  if (max === null) return; // unlimited
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`${ctx.tenant.id}:${limit}`}, 0))`;

  const over =
    limit === 'storageMb'
      ? (await storageBytes(tx)) + adding > max * MiB
      : (await countUsage(tx, ctx.tenant, limit)) + adding > max;
  if (!over) return;

  const current = await countUsage(tx, ctx.tenant, limit);
  const needed = limit === 'storageMb' ? current + Math.ceil(adding / MiB) : current + adding;
  const upgradeTo = await upgradeForLimit(limit, needed);
  throw new AppError('PLAN_LIMIT_REACHED', limitMessage(limit, max), {
    limit,
    max,
    current,
    ...(upgradeTo && upgradeTo !== ctx.entitlement.planKey ? { upgradeTo } : {}),
  });
}

const LIMIT_NOUNS: Record<EnforcedLimit, string> = {
  pages: 'pages',
  products: 'products',
  categories: 'categories',
  subcategories: 'subcategories',
  storageMb: 'MB of storage',
  staffSeats: 'staff seats',
  vcards: 'vCards',
};

function limitMessage(limit: EnforcedLimit, max: number): string {
  return `Your plan allows ${max} ${LIMIT_NOUNS[limit]}.`;
}

/** GET /usage: every counted limit with current usage (dashboard meters at 80% / 100%). */
export async function getUsage(ctx: LimitContext): Promise<UsageResponse> {
  const usage = await withTenantTransaction(ctx.tenant.id, async (tx) => {
    const entries: [CountedLimit, { current: number; max: number | null }][] = [];
    for (const limit of COUNTED_LIMITS) {
      entries.push([limit, { current: await countUsage(tx, ctx.tenant, limit), max: ctx.entitlement.limits[limit] }]);
    }
    return Object.fromEntries(entries) as UsageResponse['usage'];
  });
  return { entitlement: ctx.entitlement, usage };
}
