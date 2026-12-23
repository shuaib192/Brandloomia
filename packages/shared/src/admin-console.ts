import { z } from 'zod';
import { Email } from './auth.js';
import { ListQuery } from './pagination.js';
import { MembershipStatus, PlanKey } from './plans.js';
import { TenantName, TenantSlug } from './tenants.js';

// Admin console: tenants (ADM-1), payment gateway (ADM-3), marketing SEO (ADM-7),
// platform stats (ADM-8), audit log (ADM-9), failed emails (NOT-4) and the phishing
// word list (SECURITY.md#abuse). docs/architecture/AUTH.md#admin-api-implemented

// ─── Tenants (ADM-1) ─────────────────────────────────────────────────────────

export const TenantStatus = z.enum(['active', 'suspended', 'banned', 'deleted']);
export type TenantStatus = z.infer<typeof TenantStatus>;

export const AdminTenantListQuery = ListQuery.extend({
  /** Matches the business name, slug or an owner's email. */
  q: z.string().trim().min(1).max(100).optional(),
  status: TenantStatus.optional(),
  /** Only tenants whose name or slug contains a word from the phishing list. */
  flagged: z.stringbool().optional(),
});
export type AdminTenantListQuery = z.infer<typeof AdminTenantListQuery>;

const TenantPlan = z
  .object({
    key: z.string(),
    name: z.string(),
    status: MembershipStatus,
    expiresAt: z.iso.datetime(),
  })
  .nullable()
  .describe('The current membership; null when the tenant has no plan (trial over, unpaid).');

export const AdminTenantSummary = z
  .object({
    id: z.uuid(),
    slug: z.string(),
    name: z.string(),
    status: TenantStatus,
    createdAt: z.iso.datetime(),
    owner: z.object({ id: z.uuid(), email: z.string(), name: z.string().nullable() }).nullable(),
    plan: TenantPlan,
    /** Words from the phishing list found in the name or slug. Empty = not flagged. */
    flags: z.array(z.string()),
  })
  .meta({ id: 'AdminTenantSummary' });
export type AdminTenantSummary = z.infer<typeof AdminTenantSummary>;

export const AdminTenantList = z
  .object({ items: z.array(AdminTenantSummary), nextCursor: z.uuid().nullable() })
  .meta({ id: 'AdminTenantList' });
export type AdminTenantList = z.infer<typeof AdminTenantList>;

export const AdminTenantDetail = AdminTenantSummary.extend({
  currency: z.string(),
  timezone: z.string(),
  onboardingCompletedAt: z.iso.datetime().nullable(),
  members: z.array(
    z.object({
      userId: z.uuid(),
      email: z.string(),
      name: z.string().nullable(),
      role: z.enum(['owner', 'staff']),
      emailVerified: z.boolean(),
      createdAt: z.iso.datetime(),
    }),
  ),
  domains: z.array(
    z.object({
      host: z.string(),
      type: z.enum(['subdomain', 'custom']),
      status: z.enum(['pending', 'pending_approval', 'verified']),
      isPrimary: z.boolean(),
    }),
  ),
  site: z.object({ status: z.enum(['draft', 'published', 'unpublished']), publishedAt: z.iso.datetime().nullable() }).nullable(),
  /** Newest first, at most 10. */
  memberships: z.array(
    z.object({
      id: z.uuid(),
      planKey: z.string(),
      status: MembershipStatus,
      source: z.enum(['trial', 'checkout', 'admin']),
      startsAt: z.iso.datetime(),
      expiresAt: z.iso.datetime(),
      note: z.string().nullable(),
    }),
  ),
  /** Newest first, at most 10. */
  invoices: z.array(
    z.object({
      reference: z.string(),
      number: z.string().nullable(),
      planKey: z.string(),
      status: z.enum(['pending', 'paid', 'failed', 'cancelled']),
      amountMinor: z.int(),
      currency: z.string(),
      paidAt: z.iso.datetime().nullable(),
      createdAt: z.iso.datetime(),
    }),
  ),
  /** Bank details are never shown in full: the last 4 digits only. */
  payoutAccount: z
    .object({
      status: z.enum(['pending', 'verified', 'failed', 'disabled']),
      bankName: z.string().nullable(),
      accountLast4: z.string(),
    })
    .nullable(),
}).meta({ id: 'AdminTenantDetail' });
export type AdminTenantDetail = z.infer<typeof AdminTenantDetail>;

/**
 * MVP-SCOPE: "Admin can create a tenant and manually assign a plan". A new owner email gets an
 * account with no password and a link to set one; an existing user who owns no business is
 * reused. With `planKey` the trial is replaced by an active membership (BILL-6).
 */
export const AdminCreateTenantInput = z
  .object({
    name: TenantName,
    slug: TenantSlug,
    owner: z.object({ email: Email, name: z.string().trim().min(1).max(100).optional() }),
    planKey: PlanKey.optional(),
    /** Recorded on the membership, e.g. a bank-transfer reference. Needs `planKey`. */
    note: z.string().trim().max(500).optional(),
  })
  .meta({ id: 'AdminCreateTenantInput' });
export type AdminCreateTenantInput = z.infer<typeof AdminCreateTenantInput>;

/**
 * ADM-1 ban/unban. `suspended` and `banned` have the same effect (site 404s, dashboard and
 * API closed); `banned` marks abuse. `deleted` is set only by account deletion (PRIV-2).
 */
export const SetTenantStatusInput = z
  .object({
    status: z.enum(['active', 'suspended', 'banned']),
    reason: z.string().trim().min(10, 'Give a reason of at least 10 characters').max(500),
  })
  .meta({ id: 'SetTenantStatusInput' });
export type SetTenantStatusInput = z.infer<typeof SetTenantStatusInput>;

// ─── Payment gateway (ADM-3) ─────────────────────────────────────────────────

/** A platform setting key; the value is stored encrypted (PAYMENTS.md rule 5). */
export const PAYSTACK_SECRET_SETTING = 'paystack.secretKey';

export const PaystackSecretKey = z
  .string()
  .trim()
  .regex(/^sk_(test|live)_\w+$/, 'A Paystack secret key (sk_test_… or sk_live_…)');

export const SetPaymentGatewayInput = z.object({ secretKey: PaystackSecretKey }).meta({ id: 'SetPaymentGatewayInput' });
export type SetPaymentGatewayInput = z.infer<typeof SetPaymentGatewayInput>;

/** The secret itself is never returned (PAYMENTS.md rule 5): the last 4 characters only. */
export const PaymentGatewayStatus = z
  .object({
    provider: z.literal('paystack'),
    /** `admin`: set here (wins). `env`: PAYSTACK_SECRET_KEY. `null`: payments are off. */
    source: z.enum(['admin', 'env']).nullable(),
    mode: z.enum(['test', 'live']).nullable(),
    keyLast4: z.string().nullable(),
    updatedAt: z.iso.datetime().nullable(),
    /** False when ENCRYPTION_KEY is missing: keys can't be saved here until it is set. */
    canStoreKeys: z.boolean(),
  })
  .meta({ id: 'PaymentGatewayStatus' });
export type PaymentGatewayStatus = z.infer<typeof PaymentGatewayStatus>;

// ─── Marketing SEO (ADM-7) ───────────────────────────────────────────────────

export const MARKETING_SEO_SETTING = 'marketing.seo';

const SitePath = z.string().trim().regex(/^\/[A-Za-z0-9\-._~/]*$/, 'A path starting with /');

/** Defaults for brandloomia.com pages; the web app reads it with GET /marketing/seo. */
export const MarketingSeo = z
  .object({
    defaultTitle: z.string().trim().min(1).max(70).default('Brandloomia'),
    /** `%s` is replaced by the page title. */
    titleTemplate: z.string().trim().max(70).regex(/%s/, 'Must contain %s').default('%s | Brandloomia'),
    description: z.string().trim().max(160).default(''),
    ogImageUrl: z.url().nullable().default(null),
    twitterHandle: z
      .string()
      .trim()
      .regex(/^@\w{1,15}$/, 'Like @brandloomia')
      .nullable()
      .default(null),
    /** False keeps search engines out (robots noindex), e.g. before launch. */
    allowIndexing: z.boolean().default(true),
    /** Marketing pages to leave out of sitemap.xml. */
    sitemapExcludedPaths: z.array(SitePath).max(100).default([]),
  })
  .meta({ id: 'MarketingSeo' });
export type MarketingSeo = z.infer<typeof MarketingSeo>;

// ─── Platform stats (ADM-8, basic) ───────────────────────────────────────────

const Amount = z.object({ currency: z.string(), amountMinor: z.int() });

export const PlatformStats = z
  .object({
    tenants: z.object({
      total: z.int(),
      active: z.int(),
      suspended: z.int(),
      banned: z.int(),
      newLast7Days: z.int(),
      newLast30Days: z.int(),
    }),
    /** Tenants (not deleted) by their current membership. `none` = no plan. */
    plans: z.object({ trialing: z.int(), active: z.int(), pastDue: z.int(), none: z.int() }),
    /** Monthly recurring revenue from `active` memberships, per currency (yearly ÷ 12). */
    mrr: z.array(Amount),
    /** Paid subscription invoices, per currency. */
    revenue: z.object({ last30Days: z.array(Amount), allTime: z.array(Amount) }),
    generatedAt: z.iso.datetime(),
  })
  .meta({ id: 'PlatformStats' });
export type PlatformStats = z.infer<typeof PlatformStats>;

// ─── Audit log (ADM-9) ───────────────────────────────────────────────────────

export const AuditLogQuery = ListQuery.extend({
  tenantId: z.uuid().optional(),
  actorType: z.enum(['user', 'admin', 'system']).optional(),
  actorId: z.uuid().optional(),
  /** Exact action, or a prefix ending in `.` (e.g. `admin.`). */
  action: z
    .string()
    .trim()
    .regex(/^[a-z0-9_.-]+$/)
    .max(100)
    .optional(),
});
export type AuditLogQuery = z.infer<typeof AuditLogQuery>;

export const AuditLogEntry = z
  .object({
    id: z.uuid(),
    createdAt: z.iso.datetime(),
    action: z.string(),
    actorType: z.enum(['user', 'admin', 'system']),
    actorId: z.uuid().nullable(),
    tenantId: z.uuid().nullable(),
    targetType: z.string().nullable(),
    targetId: z.string().nullable(),
    metadata: z.record(z.string(), z.unknown()),
    ip: z.string().nullable(),
  })
  .meta({ id: 'AuditLogEntry' });
export type AuditLogEntry = z.infer<typeof AuditLogEntry>;

export const AuditLogList = z
  .object({ items: z.array(AuditLogEntry), nextCursor: z.uuid().nullable() })
  .meta({ id: 'AuditLogList' });

// ─── Failed emails (NOT-4) ───────────────────────────────────────────────────

/** Failed jobs stay in the queue for 7 days (DEFAULT_JOB_OPTIONS.removeOnFail). */
export const EmailFailureQuery = z.object({
  /** Opaque: pass back the previous page's nextCursor. */
  cursor: z.string().regex(/^\d+$/).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});
export type EmailFailureQuery = z.infer<typeof EmailFailureQuery>;

/** The body is never returned: it may hold a one-time link. */
export const EmailFailure = z
  .object({
    jobId: z.string(),
    to: z.string(),
    subject: z.string(),
    tenantId: z.uuid().nullable(),
    error: z.string(),
    attempts: z.int(),
    queuedAt: z.iso.datetime(),
    failedAt: z.iso.datetime().nullable(),
  })
  .meta({ id: 'EmailFailure' });
export type EmailFailure = z.infer<typeof EmailFailure>;

export const EmailFailureList = z
  .object({ items: z.array(EmailFailure), nextCursor: z.string().nullable() })
  .meta({ id: 'EmailFailureList' });

export const JobIdParams = z.object({ jobId: z.string().min(1).max(200) });

// ─── Phishing word list (SECURITY.md#abuse) ──────────────────────────────────

export const FLAG_WORDS_SETTING = 'security.flagWords';

/** Starting list: Nigerian banks and fintechs, and big brands often impersonated. */
export const DEFAULT_FLAG_WORDS = [
  'gtbank',
  'gtco',
  'zenith',
  'firstbank',
  'uba',
  'fidelity',
  'stanbic',
  'sterling',
  'wema',
  'polaris',
  'ecobank',
  'opay',
  'palmpay',
  'moniepoint',
  'kuda',
  'paystack',
  'flutterwave',
  'paypal',
  'binance',
  'cbn',
  'efcc',
  'firs',
  'apple',
  'google',
  'microsoft',
  'facebook',
  'instagram',
  'whatsapp',
  'netflix',
  'amazon',
] as const;

const FlagWord = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9]{2,40}$/, '2–40 letters or numbers');

export const FlagWords = z
  .object({ words: z.array(FlagWord).max(500).transform((w) => [...new Set(w)].sort()) })
  .meta({ id: 'FlagWords' });
export type FlagWords = z.infer<typeof FlagWords>;

export const FlagWordsResponse = z.object({ words: z.array(z.string()) }).meta({ id: 'FlagWordsResponse' });
