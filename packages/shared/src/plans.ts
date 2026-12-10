import { z } from 'zod';
import { CurrencyCode } from './money.js';
import { patchShape } from './patch.js';

// Plan features and limits, stored as JSONB on Plan and validated here before every write.
// docs/architecture/PLANS-AND-GATING.md#plan-shape. Adding a feature or limit: add it here with
// a default, update existing plans (admin or a migration), then use it.

export const PlanFeatures = z
  .object({
    ecommerce: z.boolean().default(false),
    blog: z.boolean().default(false),
    customDomain: z.boolean().default(false),
    removeBranding: z.boolean().default(false),
    staff: z.boolean().default(false),
    analytics: z.boolean().default(false),
    // later releases
    bookings: z.boolean().default(false),
    donations: z.boolean().default(false),
    courses: z.boolean().default(false),
    vcards: z.boolean().default(false),
  })
  .meta({ id: 'PlanFeatures' });
export type PlanFeatures = z.infer<typeof PlanFeatures>;
export type FeatureKey = keyof PlanFeatures;
export const FeatureKey = z.enum(Object.keys(PlanFeatures.shape) as [FeatureKey, ...FeatureKey[]]);
export const FEATURE_KEYS = Object.keys(PlanFeatures.shape) as FeatureKey[];

/** null = unlimited. */
const Limit = z.number().int().min(0).nullable();

export const PlanLimits = z
  .object({
    pages: Limit.default(0),
    products: Limit.default(0),
    categories: Limit.default(0),
    subcategories: Limit.default(0),
    ordersPerMonth: Limit.default(0),
    storageMb: Limit.default(0),
    staffSeats: Limit.default(0),
    vcards: Limit.default(0),
    /** Largest single course video, not a count (COUR-6). */
    maxVideoMb: Limit.default(0),
  })
  .meta({ id: 'PlanLimits' });
export type PlanLimits = z.infer<typeof PlanLimits>;
export type LimitKey = keyof PlanLimits;
/** Limits that count things a tenant has (usage meters, assertWithinLimit). */
export const COUNTED_LIMITS = [
  'pages',
  'products',
  'categories',
  'subcategories',
  'ordersPerMonth',
  'storageMb',
  'staffSeats',
  'vcards',
] as const satisfies readonly LimitKey[];
export type CountedLimit = (typeof COUNTED_LIMITS)[number];

export const MembershipStatus = z.enum(['trialing', 'active', 'past_due', 'expired', 'cancelled']);
export type MembershipStatus = z.infer<typeof MembershipStatus>;

export const PlanKey = z
  .string()
  .regex(/^[a-z][a-z0-9-]{1,39}$/, 'Lowercase letters, numbers and hyphens');

/** What a tenant may use right now (PLANS-AND-GATING.md#the-entitlement). */
export const Entitlement = z
  .object({
    planKey: z.string().nullable(),
    planName: z.string().nullable(),
    /** `none` = no current membership (trial over and not paid): everything off. */
    status: z.enum(['trialing', 'active', 'past_due', 'none']),
    expiresAt: z.iso.datetime().nullable(),
    features: PlanFeatures,
    limits: PlanLimits,
  })
  .meta({ id: 'Entitlement' });
export type Entitlement = z.infer<typeof Entitlement>;

export const UsageResponse = z
  .object({
    entitlement: Entitlement,
    usage: z.record(z.enum(COUNTED_LIMITS), z.object({ current: z.number().int(), max: z.number().int().nullable() })),
  })
  .meta({ id: 'UsageResponse' });
export type UsageResponse = z.infer<typeof UsageResponse>;

export const PublicPlan = z
  .object({
    key: z.string(),
    name: z.string(),
    description: z.string().nullable(),
    priceMinor: z.number().int(),
    currency: z.string(),
    term: z.enum(['monthly', 'yearly']),
    trialDays: z.number().int(),
    features: PlanFeatures,
    limits: PlanLimits,
  })
  .meta({ id: 'PublicPlan' });
export type PublicPlan = z.infer<typeof PublicPlan>;

export const PublicPlanList = z.object({ items: z.array(PublicPlan) }).meta({ id: 'PublicPlanList' });

// ─── Admin (ADM-2, BILL-6) ───────────────────────────────────────────────────

export const AdminPlan = PublicPlan.extend({
  id: z.uuid(),
  commissionBps: z.number().int(),
  isPublic: z.boolean(),
  isActive: z.boolean(),
  sortOrder: z.number().int(),
}).meta({ id: 'AdminPlan' });
export type AdminPlan = z.infer<typeof AdminPlan>;

export const AdminPlanList = z.object({ items: z.array(AdminPlan) }).meta({ id: 'AdminPlanList' });

export const CreatePlanInput = z
  .object({
    key: PlanKey,
    name: z.string().trim().min(1).max(60),
    description: z.string().trim().max(500).nullable().default(null),
    priceMinor: z.number().int().min(0),
    currency: CurrencyCode,
    term: z.enum(['monthly', 'yearly']),
    trialDays: z.number().int().min(0).max(365).default(0),
    features: PlanFeatures,
    limits: PlanLimits,
    commissionBps: z.number().int().min(0).max(10_000).default(0),
    isPublic: z.boolean().default(true),
    isActive: z.boolean().default(true),
    sortOrder: z.number().int().default(0),
  })
  .meta({ id: 'CreatePlanInput' });
export type CreatePlanInput = z.infer<typeof CreatePlanInput>;

// The key is permanent: memberships and the trial-plan setting refer to it.
// patchOf, not .partial(): .partial() would re-apply the defaults and reset unsent fields.
export const UpdatePlanInput = z.object(patchShape(CreatePlanInput.omit({ key: true }).shape)).meta({ id: 'UpdatePlanInput' });
export type UpdatePlanInput = z.infer<typeof UpdatePlanInput>;

export const AssignMembershipInput = z
  .object({
    planKey: PlanKey,
    /** Defaults to one plan term from now. */
    expiresAt: z.iso.datetime().optional(),
    /** e.g. the bank transfer reference (BILL-6). */
    note: z.string().trim().max(500).optional(),
  })
  .meta({ id: 'AssignMembershipInput' });
export type AssignMembershipInput = z.infer<typeof AssignMembershipInput>;

export const MembershipSummary = z
  .object({
    id: z.uuid(),
    planKey: z.string(),
    status: MembershipStatus,
    source: z.enum(['trial', 'checkout', 'admin']),
    startsAt: z.iso.datetime(),
    expiresAt: z.iso.datetime(),
  })
  .meta({ id: 'MembershipSummary' });
export type MembershipSummary = z.infer<typeof MembershipSummary>;

/**
 * Trials, not a free plan (decided 2026-12-10, PLANS-AND-GATING.md#trials): every new business
 * gets a trial of the plan this platform setting names, for that plan's `trialDays`. With no
 * current membership a tenant has no plan at all (status `none`).
 */
export const TRIAL_PLAN_SETTING = 'billing.trialPlanKey';

export const TrialPlanResponse = z
  .object({ planKey: z.string().nullable(), planName: z.string().nullable(), trialDays: z.number().int().nullable() })
  .meta({ id: 'TrialPlan' });
export type TrialPlanResponse = z.infer<typeof TrialPlanResponse>;
export const SetTrialPlanInput = z.object({ planKey: PlanKey.nullable() }).meta({ id: 'SetTrialPlanInput', description: 'null turns trials off.' });
export type SetTrialPlanInput = z.infer<typeof SetTrialPlanInput>;

/**
 * A lapsed paid term stays `past_due` (features kept) for this long before it expires. Trials
 * get no grace. Proposed (PLANS-AND-GATING.md#the-entitlement); api and worker both read it.
 */
export const PAST_DUE_GRACE_MS = 3 * 24 * 60 * 60 * 1000;

/** Renewal reminders go out this many days before expiresAt (BILL-3). */
export const MEMBERSHIP_REMINDER_DAYS = [7, 1] as const;
