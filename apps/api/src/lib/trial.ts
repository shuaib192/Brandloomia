// Trials (decided 2026-12-10, PLANS-AND-GATING.md#trials): every new business starts with a
// trial of the plan the platform setting `billing.trialPlanKey` names, for that plan's
// `trialDays` (30 for the demo). There is no free plan: when the trial ends unpaid the tenant
// has no plan, the public site shows "temporarily unavailable", and the dashboard stays open
// so the owner can pay. Paying for the trial plan during the trial starts the paid term at
// the trial's end (fulfil-service.ts).
import type { Plan, Prisma } from '@brandloomia/db';
import { TRIAL_PLAN_SETTING } from '@brandloomia/shared';
import { z } from 'zod';

const DAY_MS = 24 * 60 * 60 * 1000;
const SettingValue = z.object({ planKey: z.string() });

type Db = Pick<Prisma.TransactionClient, 'platformSetting' | 'plan'>;

/** The plan new businesses trial, or null when trials are off or the plan can't be used. */
export async function trialPlan(db: Db): Promise<Plan | null> {
  const setting = await db.platformSetting.findUnique({ where: { key: TRIAL_PLAN_SETTING }, select: { value: true } });
  const parsed = SettingValue.safeParse(setting?.value);
  if (!parsed.success) return null;
  const plan = await db.plan.findUnique({ where: { key: parsed.data.planKey } });
  return plan && plan.isActive && plan.trialDays > 0 ? plan : null;
}

/**
 * Starts the trial for a tenant that was just created. Run inside the tenant-creating
 * transaction (app.tenant_id set) so a tenant never exists without its trial.
 */
export async function startTrial(tx: Prisma.TransactionClient, tenantId: string, now = new Date()): Promise<{ planKey: string; expiresAt: Date } | null> {
  const plan = await trialPlan(tx);
  if (!plan) return null;
  const expiresAt = new Date(now.getTime() + plan.trialDays * DAY_MS);
  await tx.membership.create({ data: { tenantId, planId: plan.id, status: 'trialing', source: 'trial', startsAt: now, expiresAt } });
  return { planKey: plan.key, expiresAt };
}
