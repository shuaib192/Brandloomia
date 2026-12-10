// BILL-3 lifecycle jobs against a real database (prismaAdmin), with a fake queue.
import { randomUUID } from 'node:crypto';
import { disconnectPrismaAdmin, getPrismaAdmin } from '@brandloomia/db/admin';
import type { JobName, JobPayload } from '@brandloomia/shared';
import { pino } from 'pino';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { membershipExpirySweep, membershipReminders, nextStatus } from '../src/jobs/membership.js';
import type { JobContext } from '../src/jobs/types.js';

const DAY = 24 * 60 * 60 * 1000;
const db = getPrismaAdmin();
afterAll(() => disconnectPrismaAdmin());

interface Sent {
  name: JobName;
  payload: JobPayload<'email.send'>;
  jobId: string | undefined;
}
let sent: Sent[];
const ctx = (): JobContext => ({
  log: pino({ level: 'silent' }),
  email: { send: vi.fn() },
  appUrl: 'http://app.brandloomia.test',
  storage: null,
  revalidate: null,
  jobId: 'test',
  attempt: 1,
  enqueue: async (name, payload, options) => {
    if (options?.jobId?.includes(':')) throw new Error('Custom Id cannot contain :'); // as BullMQ
    sent.push({ name, payload: payload as JobPayload<'email.send'>, jobId: options?.jobId });
  },
});
beforeEach(() => {
  sent = [];
});

let planId: string;
async function plan(): Promise<string> {
  planId ??= (
    await db.plan.create({
      data: { key: `p-${randomUUID().slice(0, 8)}`, name: 'Business', priceMinor: 1, currency: 'NGN', term: 'monthly', features: {}, limits: {} },
    })
  ).id;
  return planId;
}

/** A tenant with one owner and one membership expiring `offsetMs` from now. */
async function tenantWith(status: 'trialing' | 'active' | 'past_due', offsetMs: number, tenantStatus: 'active' | 'suspended' = 'active') {
  const slug = `t-${randomUUID().slice(0, 8)}`;
  const tenant = await db.tenant.create({ data: { slug, name: `Shop ${slug}`, status: tenantStatus } });
  const owner = await db.user.create({ data: { email: `${slug}@example.test` } });
  await db.tenantMember.create({ data: { tenantId: tenant.id, userId: owner.id, role: 'owner' } });
  const m = await db.membership.create({
    data: {
      tenantId: tenant.id,
      planId: await plan(),
      status,
      source: 'admin',
      startsAt: new Date(Date.now() - 30 * DAY),
      expiresAt: new Date(Date.now() + offsetMs),
    },
  });
  return { tenantId: tenant.id, membershipId: m.id, email: owner.email };
}

const statusOf = async (id: string) => (await db.membership.findUniqueOrThrow({ where: { id } })).status;
const mailTo = (email: string) => sent.filter((s) => s.payload.to === email);

describe('nextStatus', () => {
  const now = new Date();
  it('follows PLANS-AND-GATING.md#lifecycle-job', () => {
    expect(nextStatus('active', new Date(now.getTime() + DAY), now)).toBeNull();
    expect(nextStatus('trialing', new Date(now.getTime() - 1), now)).toBe('expired');
    expect(nextStatus('active', new Date(now.getTime() - DAY), now)).toBe('past_due');
    expect(nextStatus('active', new Date(now.getTime() - 4 * DAY), now)).toBe('expired');
    expect(nextStatus('past_due', new Date(now.getTime() - 2 * DAY), now)).toBeNull();
    expect(nextStatus('past_due', new Date(now.getTime() - 4 * DAY), now)).toBe('expired');
  });
});

describe('membership.expiry-sweep', () => {
  it('moves lapsed memberships on, audits each change and emails the owner once', async () => {
    const trial = await tenantWith('trialing', -DAY);
    const paid = await tenantWith('active', -DAY);
    const grace = await tenantWith('past_due', -2 * DAY);
    const over = await tenantWith('past_due', -4 * DAY);
    const current = await tenantWith('active', 10 * DAY);

    await membershipExpirySweep({}, ctx());

    expect(await statusOf(trial.membershipId)).toBe('expired');
    expect(await statusOf(paid.membershipId)).toBe('past_due');
    expect(await statusOf(grace.membershipId)).toBe('past_due');
    expect(await statusOf(over.membershipId)).toBe('expired');
    expect(await statusOf(current.membershipId)).toBe('active');

    const audit = await db.auditLog.findMany({ where: { targetId: paid.membershipId } });
    expect(audit).toHaveLength(1);
    expect(audit[0]).toMatchObject({ action: 'membership.status.changed', actorType: 'system', tenantId: paid.tenantId, metadata: { from: 'active', to: 'past_due' } });

    expect(mailTo(trial.email).map((s) => s.payload.subject)).toEqual(['Your free trial has ended']);
    expect(mailTo(paid.email)[0]).toMatchObject({ name: 'email.send', jobId: `membership_${paid.membershipId}_past_due_${paid.email}` });
    expect(mailTo(paid.email)[0]!.payload.text).toContain('http://app.brandloomia.test/billing');
    expect(mailTo(grace.email)).toEqual([]);
    expect(mailTo(current.email)).toEqual([]);

    // Running again changes nothing and sends nothing.
    sent = [];
    await membershipExpirySweep({}, ctx());
    expect([...mailTo(trial.email), ...mailTo(paid.email), ...mailTo(over.email)]).toEqual([]);
    expect(await db.auditLog.count({ where: { targetId: paid.membershipId } })).toBe(1);
  });

  it("still transitions suspended tenants but doesn't email them", async () => {
    const t = await tenantWith('active', -DAY, 'suspended');
    await membershipExpirySweep({}, ctx());
    expect(await statusOf(t.membershipId)).toBe('past_due');
    expect(mailTo(t.email)).toEqual([]);
  });
});

describe('membership.reminders', () => {
  it('emails 7 days and 1 day before expiry, deduped by jobId', async () => {
    const week = await tenantWith('active', 7 * DAY - 60_000);
    const day = await tenantWith('trialing', DAY - 60_000);
    const other = await tenantWith('active', 4 * DAY);

    await membershipReminders({}, ctx());

    expect(mailTo(week.email)).toEqual([
      expect.objectContaining({ jobId: `membership_${week.membershipId}_reminder-7d_${week.email}` }),
    ]);
    expect(mailTo(week.email)[0]!.payload.subject).toBe('Your Business plan ends in 7 days');
    expect(mailTo(day.email)[0]!.payload.subject).toBe('Your free trial ends tomorrow');
    expect(mailTo(other.email)).toEqual([]);
  });
});
