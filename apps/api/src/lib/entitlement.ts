// The tenant's entitlement: plan, features and limits right now.
// docs/architecture/PLANS-AND-GATING.md#the-entitlement
//
//   membership  = latest Membership with status trialing | active | past_due
//   plan        = membership.plan ?? the active `free` plan ?? nothing (all off, all limits 0)
//
// Cached in memory per tenant for 60 s; call invalidateEntitlement() after a membership or
// plan change. The worker's lifecycle job can't reach this cache, so its transitions show up
// within 60 s.
import { forTenant, getPrisma } from '@brandloomia/db';
import {
  FALLBACK_PLAN_KEY,
  PAST_DUE_GRACE_MS,
  PlanFeatures,
  PlanLimits,
  type Entitlement,
  type FeatureKey,
  type LimitKey,
} from '@brandloomia/shared';
import { AppError } from './errors.js';

const CACHE_TTL_MS = 60_000;

/** When a current membership stops counting (mirrors the expiry sweep). */
export function membershipLapsesAt(status: string, expiresAt: Date): Date {
  return status === 'trialing' ? expiresAt : new Date(expiresAt.getTime() + PAST_DUE_GRACE_MS);
}

const cache = new Map<string, { value: Entitlement; expiresAt: number }>();

const NOTHING: Entitlement = {
  planKey: null,
  planName: null,
  status: 'none',
  expiresAt: null,
  features: PlanFeatures.parse({}),
  limits: PlanLimits.parse({}),
};

interface PlanRow {
  key: string;
  name: string;
  features: unknown;
  limits: unknown;
}

function fromPlan(plan: PlanRow, status: Entitlement['status'], expiresAt: Date | null): Entitlement {
  return {
    planKey: plan.key,
    planName: plan.name,
    status,
    expiresAt: expiresAt?.toISOString() ?? null,
    // Stored JSON is validated on write; parsing again fills defaults for keys added later.
    features: PlanFeatures.parse(plan.features ?? {}),
    limits: PlanLimits.parse(plan.limits ?? {}),
  };
}

async function loadEntitlement(tenantId: string): Promise<Entitlement> {
  const membership = await forTenant(tenantId).membership.findFirst({
    where: { status: { in: ['trialing', 'active', 'past_due'] } },
    orderBy: { createdAt: 'desc' },
    select: { status: true, expiresAt: true, plan: { select: { key: true, name: true, features: true, limits: true } } },
  });
  // Belt and braces in case the daily sweep hasn't run yet: a trial ends at expiresAt; a paid
  // term keeps going through the past_due grace period.
  const lapsed =
    membership && membershipLapsesAt(membership.status, membership.expiresAt).getTime() <= Date.now();
  if (membership && !lapsed) {
    return fromPlan(membership.plan, membership.status as Entitlement['status'], membership.expiresAt);
  }
  const free = await getPrisma().plan.findFirst({ where: { key: FALLBACK_PLAN_KEY, isActive: true } });
  return free ? fromPlan(free, 'free', null) : NOTHING;
}

export async function getEntitlement(tenantId: string): Promise<Entitlement> {
  const hit = cache.get(tenantId);
  if (hit && hit.expiresAt > Date.now()) return hit.value;
  const value = await loadEntitlement(tenantId);
  cache.set(tenantId, { value, expiresAt: Date.now() + CACHE_TTL_MS });
  return value;
}

/** After a membership change for one tenant, or a plan edit (no argument = everyone). */
export function invalidateEntitlement(tenantId?: string): void {
  if (tenantId) cache.delete(tenantId);
  else cache.clear();
  planListCache = null;
}

// ─── Upgrade suggestions for PLAN_* errors ───────────────────────────────────

let planListCache: { plans: PlanRow[]; expiresAt: number } | null = null;

async function publicPlans(): Promise<PlanRow[]> {
  if (planListCache && planListCache.expiresAt > Date.now()) return planListCache.plans;
  const plans = await getPrisma().plan.findMany({
    where: { isActive: true, isPublic: true },
    orderBy: [{ sortOrder: 'asc' }, { priceMinor: 'asc' }],
    select: { key: true, name: true, features: true, limits: true },
  });
  planListCache = { plans, expiresAt: Date.now() + CACHE_TTL_MS };
  return plans;
}

/** Cheapest public plan that has the feature (the dashboard's upgrade dialog). */
export async function upgradeForFeature(feature: FeatureKey): Promise<string | null> {
  const plans = await publicPlans();
  return plans.find((p) => PlanFeatures.parse(p.features ?? {})[feature])?.key ?? null;
}

/** Cheapest public plan whose limit is above `needed` (null limit = unlimited). */
export async function upgradeForLimit(limit: LimitKey, needed: number): Promise<string | null> {
  const plans = await publicPlans();
  return (
    plans.find((p) => {
      const max = PlanLimits.parse(p.limits ?? {})[limit];
      return max === null || max >= needed;
    })?.key ?? null
  );
}

/** 403 PLAN_FEATURE_UNAVAILABLE unless the entitlement has `feature` (services and guards). */
export async function assertFeature(entitlement: Entitlement, feature: FeatureKey): Promise<void> {
  if (entitlement.features[feature]) return;
  const upgradeTo = await upgradeForFeature(feature);
  throw new AppError('PLAN_FEATURE_UNAVAILABLE', 'Your plan does not include this feature.', {
    feature,
    ...(upgradeTo ? { upgradeTo } : {}),
  });
}
