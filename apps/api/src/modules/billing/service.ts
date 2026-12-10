// Plans and usage for the dashboard and pricing page (BILL-1). docs/architecture/PLANS-AND-GATING.md
// Paystack plan checkout and invoices (BILL-2, BILL-4) arrive with the billing milestone.
import { getPrisma, type Plan } from '@brandloomia/db';
import { PlanFeatures, PlanLimits, type PublicPlan, type UsageResponse } from '@brandloomia/shared';
import type { ServiceContext } from '../../lib/context.js';
import { getUsage } from '../../lib/plan-limits.js';

export function toPublicPlan(p: Plan): PublicPlan {
  return {
    key: p.key,
    name: p.name,
    description: p.description,
    priceMinor: p.priceMinor,
    currency: p.currency,
    term: p.term,
    trialDays: p.trialDays,
    features: PlanFeatures.parse(p.features ?? {}),
    limits: PlanLimits.parse(p.limits ?? {}),
  };
}

/** Active, public plans in pricing-page order. */
export async function listPublicPlans(): Promise<PublicPlan[]> {
  const plans = await getPrisma().plan.findMany({
    where: { isActive: true, isPublic: true },
    orderBy: [{ sortOrder: 'asc' }, { priceMinor: 'asc' }],
  });
  return plans.map(toPublicPlan);
}

export function usage(ctx: ServiceContext): Promise<UsageResponse> {
  return getUsage(ctx);
}
