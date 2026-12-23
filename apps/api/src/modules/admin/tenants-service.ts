// Admin: tenants — list/search, detail, create, ban/unban (ADM-1; MVP-SCOPE "Admin can create
// a tenant and manually assign a plan"). docs/architecture/AUTH.md#admin-api-implemented
//
// Tenant, TenantMember, User and Domain are platform tables (app client). Membership,
// SubscriptionInvoice, Site and TenantPayoutAccount are tenant-owned: the cross-tenant list
// reads them with prismaAdmin (read-only, CLAUDE.md), one tenant's detail with forTenant().
import { forTenant, getPrisma, type Prisma } from '@brandloomia/db';
import type { FastifyBaseLogger } from 'fastify';
import { getPrismaAdmin } from '@brandloomia/db/admin';
import type {
  AdminCreateTenantInput,
  AdminTenantDetail,
  AdminTenantList,
  AdminTenantListQuery,
  AdminTenantSummary,
  SetTenantStatusInput,
} from '@brandloomia/shared';
import { writeAuditLog } from '../../lib/audit.js';
import { AppError } from '../../lib/errors.js';
import { enqueue } from '../../lib/queue.js';
import { invalidateHostCache } from '../../lib/tenant-resolver.js';
import { sendAccountCreatedEmail } from '../auth/emails.js';
import { issueToken } from '../auth/tokens.js';
import { createTenantForOwner } from '../tenants/service.js';
import { flagWords, matchFlags } from './flag-words.js';
import { assignMembership } from './plans-service.js';
import type { AdminActor } from './service.js';

const CURRENT = ['trialing', 'active', 'past_due'] as const;
const DETAIL_ROWS = 10;
const notFound = () => new AppError('NOT_FOUND', 'Not found');

const summarySelect = {
  id: true,
  slug: true,
  name: true,
  status: true,
  createdAt: true,
  members: {
    where: { role: 'owner' },
    orderBy: { createdAt: 'asc' },
    take: 1,
    select: { user: { select: { id: true, email: true, name: true } } },
  },
} as const satisfies Prisma.TenantSelect;

type SummaryRow = Prisma.TenantGetPayload<{ select: typeof summarySelect }>;
type PlanInfo = AdminTenantSummary['plan'];

/** Current membership per tenant, the same pick as the entitlement (newest current one). */
async function currentPlans(tenantIds: string[]): Promise<Map<string, PlanInfo>> {
  if (tenantIds.length === 0) return new Map();
  const rows = await getPrismaAdmin().membership.findMany({
    where: { tenantId: { in: tenantIds }, status: { in: [...CURRENT] } },
    orderBy: { createdAt: 'desc' },
    select: { tenantId: true, status: true, expiresAt: true, plan: { select: { key: true, name: true } } },
  });
  const plans = new Map<string, PlanInfo>();
  for (const m of rows) {
    if (plans.has(m.tenantId)) continue;
    plans.set(m.tenantId, { key: m.plan.key, name: m.plan.name, status: m.status, expiresAt: m.expiresAt.toISOString() });
  }
  return plans;
}

function toSummary(t: SummaryRow, plan: PlanInfo, words: readonly string[]): AdminTenantSummary {
  const owner = t.members[0]?.user ?? null;
  return {
    id: t.id,
    slug: t.slug,
    name: t.name,
    status: t.status,
    createdAt: t.createdAt.toISOString(),
    owner: owner ? { id: owner.id, email: owner.email, name: owner.name } : null,
    plan,
    flags: matchFlags(words, t.name, t.slug),
  };
}

export async function listTenants(query: AdminTenantListQuery): Promise<AdminTenantList> {
  const words = await flagWords();
  const and: Prisma.TenantWhereInput[] = [];
  if (query.status) and.push({ status: query.status });
  if (query.q) {
    const q = query.q;
    and.push({
      OR: [
        { name: { contains: q, mode: 'insensitive' } },
        { slug: { contains: q.toLowerCase() } },
        { members: { some: { role: 'owner', user: { email: { contains: q.toLowerCase() } } } } },
      ],
    });
  }
  if (query.flagged !== undefined) {
    const any: Prisma.TenantWhereInput = {
      OR: words.flatMap((w) => [{ slug: { contains: w } }, { name: { contains: w, mode: 'insensitive' as const } }]),
    };
    // No words: nothing is flagged.
    if (query.flagged) and.push(words.length ? any : { id: { in: [] } });
    else if (words.length) and.push({ NOT: any });
  }

  const rows = await getPrisma().tenant.findMany({
    where: { AND: and },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    take: query.limit + 1,
    ...(query.cursor ? { cursor: { id: query.cursor }, skip: 1 } : {}),
    select: summarySelect,
  });
  const page = rows.slice(0, query.limit);
  const plans = await currentPlans(page.map((t) => t.id));
  return {
    items: page.map((t) => toSummary(t, plans.get(t.id) ?? null, words)),
    nextCursor: rows.length > query.limit ? (page[page.length - 1]?.id ?? null) : null,
  };
}

export async function getTenant(tenantId: string): Promise<AdminTenantDetail> {
  const prisma = getPrisma();
  const tenant = await prisma.tenant.findUnique({
    where: { id: tenantId },
    select: {
      ...summarySelect,
      currency: true,
      timezone: true,
      onboardingCompletedAt: true,
      domains: { orderBy: [{ isPrimary: 'desc' }, { createdAt: 'asc' }], select: { host: true, type: true, status: true, isPrimary: true } },
    },
  });
  if (!tenant) throw notFound();

  const db = forTenant(tenantId);
  const [members, site, memberships, invoices, payout, plans, words] = await Promise.all([
    prisma.tenantMember.findMany({
      where: { tenantId },
      orderBy: [{ role: 'asc' }, { createdAt: 'asc' }],
      select: { role: true, createdAt: true, user: { select: { id: true, email: true, name: true, emailVerifiedAt: true } } },
    }),
    db.site.findFirst({ select: { status: true, publishedAt: true } }),
    db.membership.findMany({
      orderBy: { createdAt: 'desc' },
      take: DETAIL_ROWS,
      select: { id: true, status: true, source: true, startsAt: true, expiresAt: true, note: true, plan: { select: { key: true } } },
    }),
    db.subscriptionInvoice.findMany({
      orderBy: { createdAt: 'desc' },
      take: DETAIL_ROWS,
      select: { reference: true, number: true, status: true, amountMinor: true, currency: true, paidAt: true, createdAt: true, plan: { select: { key: true } } },
    }),
    db.tenantPayoutAccount.findFirst({ select: { status: true, bankName: true, accountNumber: true } }),
    currentPlans([tenantId]),
    flagWords(),
  ]);

  return {
    ...toSummary(tenant, plans.get(tenantId) ?? null, words),
    currency: tenant.currency,
    timezone: tenant.timezone,
    onboardingCompletedAt: tenant.onboardingCompletedAt?.toISOString() ?? null,
    members: members.map((m) => ({
      userId: m.user.id,
      email: m.user.email,
      name: m.user.name,
      role: m.role,
      emailVerified: m.user.emailVerifiedAt !== null,
      createdAt: m.createdAt.toISOString(),
    })),
    domains: tenant.domains,
    site: site ? { status: site.status, publishedAt: site.publishedAt?.toISOString() ?? null } : null,
    memberships: memberships.map((m) => ({
      id: m.id,
      planKey: m.plan.key,
      status: m.status,
      source: m.source,
      startsAt: m.startsAt.toISOString(),
      expiresAt: m.expiresAt.toISOString(),
      note: m.note,
    })),
    invoices: invoices.map((i) => ({
      reference: i.reference,
      number: i.number,
      planKey: i.plan.key,
      status: i.status,
      amountMinor: i.amountMinor,
      currency: i.currency,
      paidAt: i.paidAt?.toISOString() ?? null,
      createdAt: i.createdAt.toISOString(),
    })),
    payoutAccount: payout ? { status: payout.status, bankName: payout.bankName, accountLast4: payout.accountNumber.slice(-4) } : null,
  };
}

/**
 * Creates a business for an owner. A new email gets a password-less account and an email to set
 * a password (opening it also verifies the address). v1 is one business per owner (PRD §3), so
 * an email that already owns one is a 409.
 */
export async function createTenant(
  actor: AdminActor,
  input: AdminCreateTenantInput,
  rootDomain: string,
  appUrl: string,
): Promise<AdminTenantDetail> {
  if (input.note && !input.planKey) {
    throw new AppError('VALIDATION_FAILED', 'A note needs a plan', { fieldErrors: { note: ['Pick a plan to attach the note to'] } });
  }
  const prisma = getPrisma();
  if (input.planKey) {
    const plan = await prisma.plan.findUnique({ where: { key: input.planKey }, select: { isActive: true } });
    if (!plan?.isActive) {
      throw new AppError('VALIDATION_FAILED', 'Unknown or inactive plan', { fieldErrors: { planKey: ['Unknown or inactive plan'] } });
    }
  }

  const { tenant, ownerCreated, ownerId } = await prisma.$transaction(async (tx) => {
    let owner = await tx.user.findUnique({
      where: { email: input.owner.email },
      select: { id: true, memberships: { where: { role: 'owner' }, select: { id: true }, take: 1 } },
    });
    if (owner?.memberships.length) {
      throw new AppError('CONFLICT', 'This person already owns a business', {
        fieldErrors: { 'owner.email': ['Already owns a business (one per owner in v1)'] },
      });
    }
    const created = !owner;
    owner ??= await tx.user.create({
      data: { email: input.owner.email, name: input.owner.name ?? null },
      select: { id: true, memberships: { select: { id: true } } },
    });
    const t = await createTenantForOwner(tx, { name: input.name, slug: input.slug }, { userId: owner.id }, rootDomain, {
      actorType: 'admin',
      actorId: actor.adminId,
      ip: actor.ip,
    });
    return { tenant: t, ownerCreated: created, ownerId: owner.id };
  });

  // After commit (jobs are enqueued after the transaction, CLAUDE.md).
  if (input.planKey) {
    await assignMembership(actor, tenant.id, { planKey: input.planKey, ...(input.note ? { note: input.note } : {}) });
  }
  if (ownerCreated) {
    const { token } = await issueToken(ownerId, 'password_reset');
    await sendAccountCreatedEmail(input.owner.email, appUrl, token, input.name);
  }
  return getTenant(tenant.id);
}

/**
 * ADM-1 ban/unban (SECURITY.md#abuse: suspend instantly). Not `active` → the public site 404s
 * (neutral page), and the dashboard and impersonation refuse the tenant. Nothing is deleted.
 */
export async function setTenantStatus(
  actor: AdminActor,
  tenantId: string,
  input: SetTenantStatusInput,
  log: FastifyBaseLogger,
): Promise<AdminTenantDetail> {
  const prisma = getPrisma();
  const previous = await prisma.$transaction(async (tx) => {
    const t = await tx.tenant.findUnique({ where: { id: tenantId }, select: { status: true } });
    if (!t) throw notFound();
    if (t.status === 'deleted') throw new AppError('BUSINESS_RULE', 'This business was deleted by its owner');
    if (t.status !== input.status) {
      await tx.tenant.update({ where: { id: tenantId }, data: { status: input.status } });
      await writeAuditLog(
        {
          action: `admin.tenant.${input.status === 'active' ? 'reactivated' : input.status}`,
          actorType: 'admin',
          actorId: actor.adminId,
          tenantId,
          targetType: 'tenant',
          targetId: tenantId,
          metadata: { from: t.status, to: input.status, reason: input.reason },
          ip: actor.ip,
        },
        tx,
      );
    }
    return t.status;
  });

  if (previous !== input.status) {
    // This instance stops serving the site now; others within the resolver's 60 s cache.
    invalidateHostCache();
    // The web app's cached pages for the tenant must go too (SITE-BUILDER.md revalidation).
    try {
      await enqueue('site.revalidate', { tenantId });
    } catch (err) {
      log.error({ err, tenantId }, 'could not enqueue site.revalidate');
    }
  }
  return getTenant(tenantId);
}
