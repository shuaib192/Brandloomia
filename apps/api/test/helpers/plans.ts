import { getPrisma, withTenantTransaction, type Prisma } from '@brandloomia/db';
import { PlanFeatures, PlanLimits } from '@brandloomia/shared';
import { invalidateEntitlement } from '../../src/lib/entitlement.js';
import { uniqueSlug } from './auth.js';

export interface PlanShape {
  features?: Partial<PlanFeatures>;
  limits?: Partial<PlanLimits>;
}

/** Creates a private plan and puts the tenant on it (active, 30 days). Returns the plan key. */
export async function givePlan(tenantId: string, shape: PlanShape = {}): Promise<string> {
  const plan = await getPrisma().plan.create({
    data: {
      key: `plan-${uniqueSlug()}`,
      name: 'Test plan',
      priceMinor: 0,
      currency: 'NGN',
      term: 'monthly',
      isPublic: false,
      features: PlanFeatures.parse(shape.features ?? {}) as Prisma.InputJsonObject,
      limits: PlanLimits.parse(shape.limits ?? {}) as Prisma.InputJsonObject,
    },
  });
  await withTenantTransaction(tenantId, (tx) =>
    tx.membership.create({
      data: {
        tenantId,
        planId: plan.id,
        status: 'active',
        source: 'admin',
        startsAt: new Date(),
        expiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
      },
    }),
  );
  invalidateEntitlement(tenantId);
  return plan.key;
}
