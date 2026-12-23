// Admin console settings and views: payment gateway key (ADM-3), marketing SEO (ADM-7),
// platform stats (ADM-8), audit log (ADM-9) and failed emails (NOT-4).
import { getPrisma, Prisma } from '@brandloomia/db';
import { getPrismaAdmin } from '@brandloomia/db/admin';
import {
  MARKETING_SEO_SETTING,
  MarketingSeo,
  PAYSTACK_SECRET_SETTING,
  type AuditLogEntry,
  type AuditLogQuery,
  type EmailFailure,
  type EmailFailureQuery,
  type PaymentGatewayStatus,
  type PlatformStats,
  type SetPaymentGatewayInput,
} from '@brandloomia/shared';
import type { FastifyBaseLogger } from 'fastify';
import { z } from 'zod';
import { writeAuditLog } from '../../lib/audit.js';
import { AppError } from '../../lib/errors.js';
import { listFailedJobs, retryFailedJob } from '../../lib/queue.js';
import { encryptSecret } from '../../lib/secrets.js';
import { readAdminSecretKey, type GatewayProvider } from '../../payments/provider.js';
import type { AdminActor } from './service.js';

const DAY_MS = 24 * 60 * 60 * 1000;

// ─── Payment gateway (ADM-3) ─────────────────────────────────────────────────

const modeOf = (key: string): 'test' | 'live' => (key.startsWith('sk_live_') ? 'live' : 'test');

/** Never returns the key (PAYMENTS.md rule 5): source, mode and last 4 characters only. */
export async function getGatewayStatus(payments: GatewayProvider, log: FastifyBaseLogger): Promise<PaymentGatewayStatus> {
  const base = { provider: 'paystack' as const, canStoreKeys: payments.encryptionKey !== null };
  let saved: Awaited<ReturnType<typeof readAdminSecretKey>>;
  try {
    saved = await readAdminSecretKey(payments.encryptionKey);
  } catch (err) {
    log.error({ err }, 'cannot read the saved Paystack key');
    throw new AppError('SERVICE_UNAVAILABLE', 'The saved Paystack key cannot be read. Check ENCRYPTION_KEY, or save the key again.');
  }
  if (saved) {
    return { ...base, source: 'admin', mode: modeOf(saved.secretKey), keyLast4: saved.secretKey.slice(-4), updatedAt: saved.updatedAt.toISOString() };
  }
  const env = payments.envSecretKey;
  if (env) return { ...base, source: 'env', mode: modeOf(env), keyLast4: env.slice(-4), updatedAt: null };
  return { ...base, source: null, mode: null, keyLast4: null, updatedAt: null };
}

export async function setGatewayKey(
  actor: AdminActor,
  payments: GatewayProvider,
  input: SetPaymentGatewayInput,
  log: FastifyBaseLogger,
): Promise<PaymentGatewayStatus> {
  if (!payments.encryptionKey) {
    throw new AppError('SERVICE_UNAVAILABLE', 'Set ENCRYPTION_KEY on the server before saving payment keys');
  }
  const valueEncrypted = encryptSecret(payments.encryptionKey, input.secretKey);
  await getPrisma().$transaction(async (tx) => {
    await tx.platformSetting.upsert({
      where: { key: PAYSTACK_SECRET_SETTING },
      create: { key: PAYSTACK_SECRET_SETTING, valueEncrypted, isSecret: true, updatedById: actor.adminId },
      update: { valueEncrypted, value: Prisma.DbNull, isSecret: true, updatedById: actor.adminId },
    });
    // ADM-9: gateway edits are audited, with the last 4 characters only.
    await writeAuditLog(
      {
        action: 'admin.gateway.updated',
        actorType: 'admin',
        actorId: actor.adminId,
        targetType: 'platform_setting',
        targetId: PAYSTACK_SECRET_SETTING,
        metadata: { provider: 'paystack', mode: modeOf(input.secretKey), keyLast4: input.secretKey.slice(-4) },
        ip: actor.ip,
      },
      tx,
    );
  });
  payments.invalidate();
  return getGatewayStatus(payments, log);
}

/** Removes the saved key; the server falls back to PAYSTACK_SECRET_KEY, if set. */
export async function clearGatewayKey(actor: AdminActor, payments: GatewayProvider, log: FastifyBaseLogger): Promise<PaymentGatewayStatus> {
  await getPrisma().$transaction(async (tx) => {
    const { count } = await tx.platformSetting.deleteMany({ where: { key: PAYSTACK_SECRET_SETTING } });
    if (count > 0) {
      await writeAuditLog(
        { action: 'admin.gateway.cleared', actorType: 'admin', actorId: actor.adminId, targetType: 'platform_setting', targetId: PAYSTACK_SECRET_SETTING, ip: actor.ip },
        tx,
      );
    }
  });
  payments.invalidate();
  return getGatewayStatus(payments, log);
}

// ─── Marketing SEO (ADM-7) ───────────────────────────────────────────────────

/** Saved settings, or the defaults. Public: the marketing site reads it. */
export async function getMarketingSeo(): Promise<MarketingSeo> {
  const row = await getPrisma().platformSetting.findUnique({ where: { key: MARKETING_SEO_SETTING }, select: { value: true } });
  const parsed = MarketingSeo.safeParse(row?.value ?? {});
  return parsed.success ? parsed.data : MarketingSeo.parse({});
}

export async function setMarketingSeo(actor: AdminActor, input: MarketingSeo): Promise<MarketingSeo> {
  const value = input as Prisma.InputJsonObject;
  await getPrisma().$transaction(async (tx) => {
    await tx.platformSetting.upsert({
      where: { key: MARKETING_SEO_SETTING },
      create: { key: MARKETING_SEO_SETTING, value, updatedById: actor.adminId },
      update: { value, updatedById: actor.adminId },
    });
    await writeAuditLog(
      { action: 'admin.marketing_seo.updated', actorType: 'admin', actorId: actor.adminId, targetType: 'platform_setting', targetId: MARKETING_SEO_SETTING, ip: actor.ip },
      tx,
    );
  });
  return getMarketingSeo();
}

// ─── Platform stats (ADM-8, basic) ───────────────────────────────────────────

const AmountRows = z.array(z.object({ currency: z.string(), amount: z.union([z.bigint(), z.number(), z.string()]) }));
const amounts = (rows: unknown) =>
  AmountRows.parse(rows)
    .map((r) => ({ currency: r.currency.trim(), amountMinor: Number(r.amount) }))
    .sort((a, b) => a.currency.localeCompare(b.currency));

/**
 * Counts across every tenant, read with prismaAdmin (read-only). MRR: active (paid or
 * admin-assigned) memberships; a yearly plan counts as price ÷ 12, rounded down.
 */
export async function platformStats(now = new Date()): Promise<PlatformStats> {
  const db = getPrismaAdmin();
  const since7 = new Date(now.getTime() - 7 * DAY_MS);
  const since30 = new Date(now.getTime() - 30 * DAY_MS);

  const [byStatus, new7, new30, planRows, mrr, revenue30, revenueAll] = await Promise.all([
    db.tenant.groupBy({ by: ['status'], _count: { _all: true } }),
    db.tenant.count({ where: { createdAt: { gte: since7 }, status: { not: 'deleted' } } }),
    db.tenant.count({ where: { createdAt: { gte: since30 }, status: { not: 'deleted' } } }),
    // Each live tenant's newest current membership (same pick as the entitlement).
    db.$queryRaw<{ status: string | null; count: bigint }[]>`
      SELECT m.status::text AS status, COUNT(*)::bigint AS count
      FROM "Tenant" t
      LEFT JOIN LATERAL (
        SELECT status FROM "Membership"
        WHERE "tenantId" = t.id AND status IN ('trialing', 'active', 'past_due')
        ORDER BY "createdAt" DESC LIMIT 1
      ) m ON TRUE
      WHERE t.status <> 'deleted'
      GROUP BY m.status`,
    db.$queryRaw`
      SELECT p.currency, SUM(CASE WHEN p.term = 'yearly' THEN p."priceMinor" / 12 ELSE p."priceMinor" END)::bigint AS amount
      FROM "Membership" m JOIN "Plan" p ON p.id = m."planId" JOIN "Tenant" t ON t.id = m."tenantId"
      WHERE m.status = 'active' AND m."startsAt" <= ${now} AND t.status <> 'deleted'
      GROUP BY p.currency`,
    db.$queryRaw`
      SELECT currency, SUM("amountMinor")::bigint AS amount FROM "SubscriptionInvoice"
      WHERE status = 'paid' AND "paidAt" >= ${since30} GROUP BY currency`,
    db.$queryRaw`
      SELECT currency, SUM("amountMinor")::bigint AS amount FROM "SubscriptionInvoice"
      WHERE status = 'paid' GROUP BY currency`,
  ]);

  const count = (s: string) => byStatus.find((r) => r.status === s)?._count._all ?? 0;
  const plan = (s: string | null) => Number(planRows.find((r) => r.status === s)?.count ?? 0);
  return {
    tenants: {
      total: byStatus.filter((r) => r.status !== 'deleted').reduce((n, r) => n + r._count._all, 0),
      active: count('active'),
      suspended: count('suspended'),
      banned: count('banned'),
      newLast7Days: new7,
      newLast30Days: new30,
    },
    plans: { trialing: plan('trialing'), active: plan('active'), pastDue: plan('past_due'), none: plan(null) },
    mrr: amounts(mrr),
    revenue: { last30Days: amounts(revenue30), allTime: amounts(revenueAll) },
    generatedAt: now.toISOString(),
  };
}

// ─── Audit log (ADM-9) ───────────────────────────────────────────────────────

export async function listAuditLogs(query: AuditLogQuery): Promise<{ items: AuditLogEntry[]; nextCursor: string | null }> {
  const where: Prisma.AuditLogWhereInput = {
    ...(query.tenantId ? { tenantId: query.tenantId } : {}),
    ...(query.actorType ? { actorType: query.actorType } : {}),
    ...(query.actorId ? { actorId: query.actorId } : {}),
    ...(query.action ? { action: query.action.endsWith('.') ? { startsWith: query.action } : query.action } : {}),
  };
  const rows = await getPrisma().auditLog.findMany({
    where,
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    take: query.limit + 1,
    ...(query.cursor ? { cursor: { id: query.cursor }, skip: 1 } : {}),
  });
  const page = rows.slice(0, query.limit);
  return {
    items: page.map((r) => ({
      id: r.id,
      createdAt: r.createdAt.toISOString(),
      action: r.action,
      actorType: r.actorType,
      actorId: r.actorId,
      tenantId: r.tenantId,
      targetType: r.targetType,
      targetId: r.targetId,
      metadata: r.metadata !== null && typeof r.metadata === 'object' && !Array.isArray(r.metadata) ? (r.metadata as Record<string, unknown>) : {},
      ip: r.ip,
    })),
    nextCursor: rows.length > query.limit ? (page[page.length - 1]?.id ?? null) : null,
  };
}

// ─── Failed emails (NOT-4) ───────────────────────────────────────────────────

const EmailJobData = z.object({ to: z.string(), subject: z.string(), tenantId: z.uuid().optional() });

export async function listEmailFailures(query: EmailFailureQuery): Promise<{ items: EmailFailure[]; nextCursor: string | null }> {
  const offset = query.cursor ? Number(query.cursor) : 0;
  const { jobs, more } = await listFailedJobs('email.send', offset, query.limit);
  return {
    items: jobs.map((j) => {
      const data = EmailJobData.safeParse(j.data);
      return {
        jobId: j.id,
        to: data.success ? data.data.to : '(unreadable)',
        subject: data.success ? data.data.subject : '(unreadable)',
        tenantId: data.success ? (data.data.tenantId ?? null) : null,
        error: j.failedReason.slice(0, 500),
        attempts: j.attemptsMade,
        queuedAt: new Date(j.timestamp).toISOString(),
        failedAt: j.finishedOn ? new Date(j.finishedOn).toISOString() : null,
      };
    }),
    nextCursor: more ? String(offset + query.limit) : null,
  };
}

export async function retryEmail(actor: AdminActor, jobId: string): Promise<void> {
  if (!(await retryFailedJob('email.send', jobId))) throw new AppError('NOT_FOUND', 'Not found');
  await writeAuditLog({ action: 'admin.email.retried', actorType: 'admin', actorId: actor.adminId, targetType: 'job', targetId: jobId, ip: actor.ip });
}
