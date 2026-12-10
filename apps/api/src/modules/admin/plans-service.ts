// Admin: plan CRUD (ADM-2) and manual plan assignment (BILL-6).
// docs/architecture/PLANS-AND-GATING.md. Plan values are placeholders until D-3 is decided.
//
// Plan and Tenant are platform tables; Membership is tenant-owned, so it's written inside
// withTenantTransaction (RLS) after the tenant is looked up.
import { getPrisma, withTenantTransaction, type Plan } from '@brandloomia/db';
import { addTerm, TRIAL_PLAN_SETTING, type AdminPlan, type AssignMembershipInput, type CreatePlanInput, type MembershipSummary, type SetTrialPlanInput, type TrialPlanResponse, type UpdatePlanInput } from '@brandloomia/shared';
import { writeAuditLog } from '../../lib/audit.js';
import { invalidateEntitlement } from '../../lib/entitlement.js';
import { AppError } from '../../lib/errors.js';
import { trialPlan } from '../../lib/trial.js';
import { toPublicPlan } from '../billing/service.js';
import type { AdminActor } from './service.js';

const CURRENT = ['trialing', 'active', 'past_due'] as const;

function toAdminPlan(p: Plan): AdminPlan {
  return {
    ...toPublicPlan(p),
    id: p.id,
    commissionBps: p.commissionBps,
    isPublic: p.isPublic,
    isActive: p.isActive,
    sortOrder: p.sortOrder,
  };
}

export async function listPlans(): Promise<AdminPlan[]> {
  const plans = await getPrisma().plan.findMany({ orderBy: [{ sortOrder: 'asc' }, { priceMinor: 'asc' }] });
  return plans.map(toAdminPlan);
}

export async function createPlan(actor: AdminActor, input: CreatePlanInput): Promise<AdminPlan> {
  const prisma = getPrisma();
  if (await prisma.plan.findUnique({ where: { key: input.key }, select: { id: true } })) {
    throw new AppError('CONFLICT', 'A plan with this key already exists', { fieldErrors: { key: ['Already taken'] } });
  }
  const plan = await prisma.$transaction(async (tx) => {
    const created = await tx.plan.create({ data: input });
    await writeAuditLog(
      { action: 'admin.plan.created', actorType: 'admin', actorId: actor.adminId, targetType: 'plan', targetId: created.id, metadata: { key: created.key }, ip: actor.ip },
      tx,
    );
    return created;
  });
  invalidateEntitlement(); // a new `free` plan changes every fallback tenant
  return toAdminPlan(plan);
}

export async function updatePlan(actor: AdminActor, planId: string, input: UpdatePlanInput): Promise<AdminPlan> {
  const prisma = getPrisma();
  const plan = await prisma.$transaction(async (tx) => {
    const existing = await tx.plan.findUnique({ where: { id: planId }, select: { id: true } });
    if (!existing) throw new AppError('NOT_FOUND', 'Not found');
    const updated = await tx.plan.update({ where: { id: planId }, data: input });
    await writeAuditLog(
      {
        action: 'admin.plan.updated',
        actorType: 'admin',
        actorId: actor.adminId,
        targetType: 'plan',
        targetId: planId,
        metadata: { fields: Object.keys(input) },
        ip: actor.ip,
      },
      tx,
    );
    return updated;
  });
  // Existing tenants on the plan get the new features and limits; nothing is deleted when
  // limits go down (PLANS-AND-GATING.md#downgrades-and-expiry).
  invalidateEntitlement();
  return toAdminPlan(plan);
}

/**
 * BILL-6: put a tenant on a plan (e.g. after a bank transfer). Ends any current membership
 * (cancelled) and starts an active one until `expiresAt` (default: one plan term from now).
 */
export async function assignMembership(actor: AdminActor, tenantId: string, input: AssignMembershipInput): Promise<MembershipSummary> {
  const prisma = getPrisma();
  const tenant = await prisma.tenant.findUnique({ where: { id: tenantId }, select: { id: true } });
  if (!tenant) throw new AppError('NOT_FOUND', 'Not found');
  const plan = await prisma.plan.findUnique({ where: { key: input.planKey } });
  if (!plan || !plan.isActive) {
    throw new AppError('VALIDATION_FAILED', 'Unknown or inactive plan', { fieldErrors: { planKey: ['Unknown or inactive plan'] } });
  }

  const now = new Date();
  const expiresAt = input.expiresAt ? new Date(input.expiresAt) : addTerm(now, plan.term);
  if (expiresAt <= now) {
    throw new AppError('VALIDATION_FAILED', 'expiresAt must be in the future', { fieldErrors: { expiresAt: ['Must be in the future'] } });
  }

  const membership = await withTenantTransaction(tenantId, async (tx) => {
    await tx.membership.updateMany({
      where: { status: { in: [...CURRENT] } },
      data: { status: 'cancelled', cancelledAt: now },
    });
    const created = await tx.membership.create({
      data: {
        tenantId,
        planId: plan.id,
        status: 'active',
        source: 'admin',
        startsAt: now,
        expiresAt,
        assignedByAdminId: actor.adminId,
        note: input.note ?? null,
      },
    });
    await writeAuditLog(
      {
        action: 'admin.membership.assigned',
        actorType: 'admin',
        actorId: actor.adminId,
        tenantId,
        targetType: 'membership',
        targetId: created.id,
        metadata: { planKey: plan.key, expiresAt: expiresAt.toISOString() },
        ip: actor.ip,
      },
      tx,
    );
    return created;
  });
  invalidateEntitlement(tenantId);
  return {
    id: membership.id,
    planKey: plan.key,
    status: membership.status,
    source: membership.source,
    startsAt: membership.startsAt.toISOString(),
    expiresAt: membership.expiresAt.toISOString(),
  };
}

/** Which plan new businesses trial (PLANS-AND-GATING.md#trials). */
export async function getTrialPlan(): Promise<TrialPlanResponse> {
  const plan = await trialPlan(getPrisma());
  return { planKey: plan?.key ?? null, planName: plan?.name ?? null, trialDays: plan?.trialDays ?? null };
}

/**
 * Sets (or with null, turns off) the trial plan. It must be active with `trialDays` > 0.
 * Only new businesses are affected; running trials keep their plan and end date.
 */
export async function setTrialPlan(actor: AdminActor, input: SetTrialPlanInput): Promise<TrialPlanResponse> {
  const prisma = getPrisma();
  if (input.planKey !== null) {
    const plan = await prisma.plan.findUnique({ where: { key: input.planKey } });
    if (!plan || !plan.isActive || plan.trialDays <= 0) {
      throw new AppError('VALIDATION_FAILED', 'Pick an active plan with trial days', {
        fieldErrors: { planKey: ['Pick an active plan with trial days set'] },
      });
    }
  }
  await prisma.$transaction(async (tx) => {
    if (input.planKey === null) await tx.platformSetting.deleteMany({ where: { key: TRIAL_PLAN_SETTING } });
    else {
      await tx.platformSetting.upsert({
        where: { key: TRIAL_PLAN_SETTING },
        create: { key: TRIAL_PLAN_SETTING, value: { planKey: input.planKey }, updatedById: actor.adminId },
        update: { value: { planKey: input.planKey }, updatedById: actor.adminId },
      });
    }
    await writeAuditLog(
      { action: 'admin.trial_plan.updated', actorType: 'admin', actorId: actor.adminId, targetType: 'platform_setting', targetId: TRIAL_PLAN_SETTING, metadata: { planKey: input.planKey }, ip: actor.ip },
      tx,
    );
  });
  return getTrialPlan();
}
