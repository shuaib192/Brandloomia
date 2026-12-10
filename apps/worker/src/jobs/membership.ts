// Membership lifecycle (BILL-3). docs/architecture/PLANS-AND-GATING.md#lifecycle-job
//
// Cross-tenant by nature, so it uses prismaAdmin (MULTI-TENANCY.md#platform-level-access);
// every status change writes an AuditLog row in the same transaction. Both handlers are
// idempotent: transitions are conditional updates, and emails are deduped by jobId.
// The api caches entitlements for 60 s, so a transition takes effect within a minute.
import { getPrismaAdmin } from '@brandloomia/db/admin';
import { jobId, MEMBERSHIP_REMINDER_DAYS, PAST_DUE_GRACE_MS } from '@brandloomia/shared';
import type { JobContext, JobHandler } from './types.js';

const DAY_MS = 24 * 60 * 60 * 1000;
const BATCH = 200;

type Status = 'trialing' | 'active' | 'past_due';
type Target = 'past_due' | 'expired';

interface Due {
  id: string;
  tenantId: string;
  status: string;
  expiresAt: Date;
  plan: { name: string };
  tenant: { name: string; status: string };
}

/** What a lapsed membership becomes (null = not due yet). */
export function nextStatus(status: string, expiresAt: Date, now: Date): Target | null {
  if (expiresAt >= now) return null;
  if (status === 'trialing') return 'expired'; // trials have no grace
  const pastGrace = expiresAt.getTime() + PAST_DUE_GRACE_MS < now.getTime();
  if (status === 'active') return pastGrace ? 'expired' : 'past_due';
  if (status === 'past_due') return pastGrace ? 'expired' : null;
  return null;
}

async function ownerEmails(tenantId: string): Promise<string[]> {
  const owners = await getPrismaAdmin().tenantMember.findMany({
    where: { tenantId, role: 'owner' },
    select: { user: { select: { email: true } } },
  });
  return owners.map((o) => o.user.email);
}

async function emailOwners(
  ctx: JobContext,
  m: Due,
  dedupeKey: string,
  subject: string,
  body: string,
): Promise<void> {
  if (m.tenant.status !== 'active') return; // no billing nags to suspended or deleted tenants
  for (const to of await ownerEmails(m.tenantId)) {
    await ctx.enqueue(
      'email.send',
      { to, subject, text: `${body}\n\nManage your plan: ${ctx.appUrl}/billing\n`, tenantId: m.tenantId },
      { jobId: jobId(dedupeKey, to) },
    );
  }
}

/** Daily 02:00 WAT: trialing → expired; active → past_due (→ expired after grace). */
export const membershipExpirySweep: JobHandler<'membership.expiry-sweep'> = async (_payload, ctx) => {
  const db = getPrismaAdmin();
  const now = new Date();
  const graceCutoff = new Date(now.getTime() - PAST_DUE_GRACE_MS);
  const counts = { past_due: 0, expired: 0 };
  let cursor: string | undefined;

  for (;;) {
    const batch: Due[] = await db.membership.findMany({
      where: {
        OR: [
          { status: { in: ['trialing', 'active'] }, expiresAt: { lt: now } },
          { status: 'past_due', expiresAt: { lt: graceCutoff } },
        ],
      },
      orderBy: { id: 'asc' },
      take: BATCH,
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
      select: {
        id: true,
        tenantId: true,
        status: true,
        expiresAt: true,
        plan: { select: { name: true } },
        tenant: { select: { name: true, status: true } },
      },
    });
    if (batch.length === 0) break;
    cursor = batch[batch.length - 1]!.id;

    for (const m of batch) {
      const to = nextStatus(m.status, m.expiresAt, now);
      if (!to) continue;
      const changed = await db.$transaction(async (tx) => {
        const { count } = await tx.membership.updateMany({
          where: { id: m.id, status: m.status as Status }, // lost a race with a payment → skip
          data: { status: to },
        });
        if (count === 0) return false;
        await tx.auditLog.create({
          data: {
            action: 'membership.status.changed',
            actorType: 'system',
            tenantId: m.tenantId,
            targetType: 'membership',
            targetId: m.id,
            metadata: { from: m.status, to, job: 'membership.expiry-sweep' },
          },
        });
        return true;
      });
      if (!changed) continue;
      counts[to] += 1;

      // Enqueued after the commit (CLAUDE.md: jobs after the transaction).
      if (to === 'past_due') {
        await emailOwners(
          ctx,
          m,
          jobId('membership', m.id, 'past_due'),
          `Your ${m.plan.name} plan has expired`,
          `The ${m.plan.name} plan for ${m.tenant.name} expired. Renew within 3 days to keep its features.`,
        );
      } else {
        await emailOwners(
          ctx,
          m,
          jobId('membership', m.id, 'expired'),
          m.status === 'trialing' ? 'Your free trial has ended' : `Your ${m.plan.name} plan has ended`,
          `${m.tenant.name} is no longer on the ${m.plan.name} plan. Your content is safe; choose a plan to turn its features back on.`,
        );
      }
    }
    if (batch.length < BATCH) break;
  }
  ctx.log.info(counts, 'membership sweep done');
};

/** Daily 09:00 WAT: reminders 7 days and 1 day before expiresAt. */
export const membershipReminders: JobHandler<'membership.reminders'> = async (_payload, ctx) => {
  const db = getPrismaAdmin();
  const now = Date.now();
  let sent = 0;
  for (const days of MEMBERSHIP_REMINDER_DAYS) {
    // One-day windows that don't overlap from one daily run to the next, so each membership
    // gets each reminder once; the jobId covers a retried run on the same day.
    const due: Due[] = await db.membership.findMany({
      where: {
        status: { in: ['trialing', 'active'] },
        expiresAt: { gt: new Date(now + (days - 1) * DAY_MS), lte: new Date(now + days * DAY_MS) },
      },
      select: {
        id: true,
        tenantId: true,
        status: true,
        expiresAt: true,
        plan: { select: { name: true } },
        tenant: { select: { name: true, status: true } },
      },
    });
    for (const m of due) {
      const what = m.status === 'trialing' ? 'free trial' : `${m.plan.name} plan`;
      const when = days === 1 ? 'tomorrow' : `in ${days} days`;
      await emailOwners(
        ctx,
        m,
        jobId('membership', m.id, `reminder-${days}d`),
        `Your ${what} ends ${when}`,
        `The ${what} for ${m.tenant.name} ends ${when} (${m.expiresAt.toUTCString()}).`,
      );
      sent += 1;
    }
  }
  ctx.log.info({ memberships: sent }, 'membership reminders done');
};
