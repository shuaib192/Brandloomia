// End-customer accounts on tenant sites (AUTH-8). docs/architecture/AUTH.md#end-customers
// - Customers belong to one tenant: the same person at two shops has two accounts.
// - The tenant comes from the Host only; every query goes through ctx.db (forTenant + RLS).
// - Guests (checkout without a password) are Customer rows with no passwordHash; they claim
//   the account by setting a password from an emailed link.
import { withTenantTransaction, type TenantDb } from '@brandloomia/db';
import type {
  CustomerLoginInput,
  CustomerMeResponse,
  CustomerProfileUpdate,
  CustomerSignupInput,
} from '@brandloomia/shared';
import type { FastifyReply } from 'fastify';
import { createCustomerSession, destroyCustomerSession } from '../../auth/customer-sessions.js';
import type { SessionCookieOptions } from '../../auth/sessions.js';
import type { ServiceContext } from '../../lib/context.js';
import { AppError } from '../../lib/errors.js';
import { enforce, hit, LIMITS } from '../../lib/limiter.js';
import { assertAcceptablePassword, burnPasswordCheck, hashPassword, verifyPassword } from '../auth/passwords.js';
import {
  sendCustomerClaimEmail,
  sendCustomerEmailChangeConfirmation,
  sendCustomerEmailChangedNotice,
  sendCustomerPasswordChangedEmail,
  sendCustomerResetEmail,
  sendCustomerVerificationEmail,
  type Branding,
} from './emails.js';
import { consumeCustomerToken, issueCustomerToken } from './tokens.js';

const LOCKOUT_THRESHOLD = 10;
const LOCKOUT_MS = 30 * 60 * 1000;
const INVALID_LOGIN = () => new AppError('UNAUTHENTICATED', 'Email or password is incorrect');
const RESET_REQUESTED = "If that email has an account, we've sent a link to set a new password.";
export const CLAIM_SENT =
  "You've ordered here before. We've emailed you a link to set a password and finish your account.";

export interface CustomerDeps {
  reply: FastifyReply;
  cookie: SessionCookieOptions;
  /** Origin of the tenant site the customer is on, for email links. */
  siteUrl: string;
  userAgent?: string;
}

function branding(ctx: ServiceContext, deps: Pick<CustomerDeps, 'siteUrl'>): Branding {
  return { tenantId: ctx.tenant.id, tenantName: ctx.tenant.name, siteUrl: deps.siteUrl };
}

async function startSession(ctx: ServiceContext, customerId: string, deps: CustomerDeps): Promise<void> {
  await createCustomerSession(
    ctx.db,
    deps.reply,
    {
      tenantId: ctx.tenant.id,
      customerId,
      ip: ctx.ip,
      ...(deps.userAgent ? { userAgent: deps.userAgent.slice(0, 300) } : {}),
    },
    deps.cookie,
  );
}

export async function getCustomerMe(db: TenantDb, customerId: string): Promise<CustomerMeResponse> {
  const c = await db.customer.findUnique({ where: { id: customerId } });
  if (!c) throw new AppError('NOT_FOUND', 'Not found');
  return {
    customer: {
      id: c.id,
      email: c.email,
      name: c.name,
      phone: c.phone,
      emailVerified: c.emailVerifiedAt !== null,
      acceptsMarketing: c.acceptsMarketing,
    },
  };
}

export type SignupResult = { kind: 'created'; me: CustomerMeResponse } | { kind: 'claim-sent'; message: string };

/**
 * AUTH-8 signup. A guest with this email (no password yet) gets a claim link instead of a
 * second account; an existing account is a 409, like platform signup.
 */
export async function signupCustomer(ctx: ServiceContext, input: CustomerSignupInput, deps: CustomerDeps): Promise<SignupResult> {
  assertAcceptablePassword(input.password);
  await enforce(LIMITS.customerSignupPerIp, ctx.ip);

  const existing = await ctx.db.customer.findUnique({
    where: { tenantId_email: { tenantId: ctx.tenant.id, email: input.email } },
    select: { id: true, passwordHash: true, deletedAt: true },
  });
  if (existing && !existing.deletedAt) {
    if (existing.passwordHash) {
      throw new AppError('CONFLICT', 'An account with this email already exists', {
        fieldErrors: { email: ['An account with this email already exists. Log in instead.'] },
      });
    }
    const token = await issueCustomerToken(ctx.db, ctx.tenant.id, existing.id, 'account_claim');
    await sendCustomerClaimEmail(input.email, branding(ctx, deps), token);
    return { kind: 'claim-sent', message: CLAIM_SENT };
  }
  if (existing?.deletedAt) throw new AppError('BUSINESS_RULE', 'This account was deleted. Contact the store.');

  const passwordHash = await hashPassword(input.password);
  const customer = await ctx.db.customer.create({
    data: {
      tenantId: ctx.tenant.id,
      email: input.email,
      name: input.name ?? null,
      phone: input.phone ?? null,
      acceptsMarketing: input.acceptsMarketing,
      passwordHash,
      passwordChangedAt: new Date(),
    },
    select: { id: true },
  });
  await startSession(ctx, customer.id, deps);
  const token = await issueCustomerToken(ctx.db, ctx.tenant.id, customer.id, 'email_verification');
  await sendCustomerVerificationEmail(input.email, branding(ctx, deps), token);
  return { kind: 'created', me: await getCustomerMe(ctx.db, customer.id) };
}

export async function loginCustomer(ctx: ServiceContext, input: CustomerLoginInput, deps: CustomerDeps): Promise<CustomerMeResponse> {
  await enforce(LIMITS.customerLoginPerIp, ctx.ip);
  await enforce(LIMITS.customerLoginPerEmail, `${ctx.tenant.id}:${input.email}`);

  const customer = await ctx.db.customer.findUnique({
    where: { tenantId_email: { tenantId: ctx.tenant.id, email: input.email } },
    select: { id: true, passwordHash: true, lockedUntil: true, failedLoginCount: true, deletedAt: true },
  });
  if (!customer?.passwordHash || customer.deletedAt) {
    await burnPasswordCheck(input.password);
    throw INVALID_LOGIN();
  }
  if (customer.lockedUntil && customer.lockedUntil.getTime() > Date.now()) {
    throw new AppError('RATE_LIMITED', 'Too many failed attempts. Reset your password, or try again in 30 minutes.');
  }
  if (!(await verifyPassword(customer.passwordHash, input.password))) {
    const failures = customer.failedLoginCount + 1;
    await ctx.db.customer.update({
      where: { id: customer.id },
      data:
        failures >= LOCKOUT_THRESHOLD
          ? { failedLoginCount: 0, lockedUntil: new Date(Date.now() + LOCKOUT_MS) }
          : { failedLoginCount: failures },
    });
    throw INVALID_LOGIN();
  }
  await ctx.db.customer.update({ where: { id: customer.id }, data: { failedLoginCount: 0, lockedUntil: null } });
  await startSession(ctx, customer.id, deps);
  return getCustomerMe(ctx.db, customer.id);
}

export async function logoutCustomer(ctx: ServiceContext, deps: Pick<CustomerDeps, 'reply' | 'cookie'>): Promise<void> {
  if (ctx.customer) await destroyCustomerSession(ctx.db, deps.reply, ctx.customer.sessionId, deps.cookie);
}

export async function updateCustomerProfile(ctx: ServiceContext, input: CustomerProfileUpdate): Promise<CustomerMeResponse> {
  const customerId = ctx.customer!.id;
  await ctx.db.customer.update({
    where: { id: customerId },
    data: {
      ...(input.name !== undefined ? { name: input.name } : {}),
      ...(input.phone !== undefined ? { phone: input.phone } : {}),
      ...(input.acceptsMarketing !== undefined ? { acceptsMarketing: input.acceptsMarketing } : {}),
    },
  });
  return getCustomerMe(ctx.db, customerId);
}

export async function verifyCustomerEmail(ctx: ServiceContext, token: string): Promise<void> {
  const { customerId } = await consumeCustomerToken(ctx.db, token, ['email_verification']);
  await ctx.db.customer.updateMany({ where: { id: customerId, emailVerifiedAt: null }, data: { emailVerifiedAt: new Date() } });
}

export async function resendCustomerVerification(ctx: ServiceContext, deps: Pick<CustomerDeps, 'siteUrl'>): Promise<void> {
  const customerId = ctx.customer!.id;
  const c = await ctx.db.customer.findUniqueOrThrow({ where: { id: customerId }, select: { email: true, emailVerifiedAt: true } });
  if (c.emailVerifiedAt) return;
  await enforce(LIMITS.customerResendPerCustomer, customerId);
  const token = await issueCustomerToken(ctx.db, ctx.tenant.id, customerId, 'email_verification');
  await sendCustomerVerificationEmail(c.email, branding(ctx, deps), token);
}

/** Same answer whether or not the email has an account; guests get a claim link. */
export async function requestCustomerPasswordReset(
  ctx: ServiceContext,
  email: string,
  deps: Pick<CustomerDeps, 'siteUrl'>,
): Promise<string> {
  const { allowed } = await hit(LIMITS.customerResetPerEmail, `${ctx.tenant.id}:${email}`);
  if (!allowed) return RESET_REQUESTED;
  const c = await ctx.db.customer.findUnique({
    where: { tenantId_email: { tenantId: ctx.tenant.id, email } },
    select: { id: true, passwordHash: true, deletedAt: true },
  });
  if (!c || c.deletedAt) return RESET_REQUESTED;
  if (c.passwordHash) {
    await sendCustomerResetEmail(email, branding(ctx, deps), await issueCustomerToken(ctx.db, ctx.tenant.id, c.id, 'password_reset'));
  } else {
    await sendCustomerClaimEmail(email, branding(ctx, deps), await issueCustomerToken(ctx.db, ctx.tenant.id, c.id, 'account_claim'));
  }
  return RESET_REQUESTED;
}

/** Reset or claim: sets the password, verifies the email, signs out every session. */
export async function confirmCustomerPasswordReset(
  ctx: ServiceContext,
  input: { token: string; password: string },
  deps: Pick<CustomerDeps, 'siteUrl'>,
): Promise<void> {
  assertAcceptablePassword(input.password);
  const { customerId } = await consumeCustomerToken(ctx.db, input.token, ['password_reset', 'account_claim']);
  const passwordHash = await hashPassword(input.password);
  const email = await withTenantTransaction(ctx.tenant.id, async (tx) => {
    const now = new Date();
    const c = await tx.customer.update({
      where: { id: customerId },
      data: { passwordHash, passwordChangedAt: now, failedLoginCount: 0, lockedUntil: null },
      select: { email: true, emailVerifiedAt: true },
    });
    // Using the emailed link proves control of the inbox.
    if (!c.emailVerifiedAt) await tx.customer.update({ where: { id: customerId }, data: { emailVerifiedAt: now } });
    await tx.customerSession.deleteMany({ where: { customerId } });
    return c.email;
  });
  ctx.log.info({ customerId }, 'customer password set from emailed link');
  await sendCustomerPasswordChangedEmail(email, branding(ctx, deps));
}

export async function changeCustomerPassword(
  ctx: ServiceContext,
  input: { currentPassword: string; newPassword: string },
  deps: Pick<CustomerDeps, 'siteUrl'>,
): Promise<void> {
  assertAcceptablePassword(input.newPassword, 'newPassword');
  const { id: customerId, sessionId } = ctx.customer!;
  await enforce(LIMITS.customerLoginPerEmail, `change:${customerId}`);
  const c = await ctx.db.customer.findUniqueOrThrow({ where: { id: customerId }, select: { email: true, passwordHash: true } });
  if (!c.passwordHash || !(await verifyPassword(c.passwordHash, input.currentPassword))) {
    throw new AppError('VALIDATION_FAILED', 'Current password is incorrect', {
      fieldErrors: { currentPassword: ['Current password is incorrect'] },
    });
  }
  const passwordHash = await hashPassword(input.newPassword);
  await withTenantTransaction(ctx.tenant.id, async (tx) => {
    await tx.customer.update({ where: { id: customerId }, data: { passwordHash, passwordChangedAt: new Date() } });
    await tx.customerSession.deleteMany({ where: { customerId, id: { not: sessionId } } });
  });
  await sendCustomerPasswordChangedEmail(c.email, branding(ctx, deps));
}

async function assertCustomerEmailFree(ctx: ServiceContext, email: string): Promise<void> {
  const taken = await ctx.db.customer.findUnique({
    where: { tenantId_email: { tenantId: ctx.tenant.id, email } },
    select: { id: true },
  });
  if (taken) {
    throw new AppError('CONFLICT', 'Another account here already uses this email', {
      fieldErrors: { newEmail: ['Another account here already uses this email'] },
    });
  }
}

/** Needs the current password; the change happens when the link sent to the new address is opened. */
export async function requestCustomerEmailChange(
  ctx: ServiceContext,
  input: { newEmail: string; currentPassword: string },
  deps: Pick<CustomerDeps, 'siteUrl'>,
): Promise<string> {
  const customerId = ctx.customer!.id;
  await enforce(LIMITS.customerLoginPerEmail, `email-change:${customerId}`);
  const c = await ctx.db.customer.findUniqueOrThrow({ where: { id: customerId }, select: { email: true, passwordHash: true } });
  if (!c.passwordHash || !(await verifyPassword(c.passwordHash, input.currentPassword))) {
    throw new AppError('VALIDATION_FAILED', 'Current password is incorrect', {
      fieldErrors: { currentPassword: ['Current password is incorrect'] },
    });
  }
  if (input.newEmail === c.email) {
    throw new AppError('VALIDATION_FAILED', 'That is already your email address', {
      fieldErrors: { newEmail: ['That is already your email address'] },
    });
  }
  await assertCustomerEmailFree(ctx, input.newEmail);
  const token = await issueCustomerToken(ctx.db, ctx.tenant.id, customerId, 'email_change', input.newEmail);
  await sendCustomerEmailChangeConfirmation(input.newEmail, branding(ctx, deps), token);
  return "We've sent a confirmation link to the new address. Your email changes when you open it.";
}

export async function confirmCustomerEmailChange(ctx: ServiceContext, token: string, deps: Pick<CustomerDeps, 'siteUrl'>): Promise<void> {
  const { customerId, newEmail } = await consumeCustomerToken(ctx.db, token, ['email_change']);
  if (!newEmail) throw new AppError('VALIDATION_FAILED', 'This link is invalid or has expired. Request a new one.');
  await assertCustomerEmailFree(ctx, newEmail);
  const oldEmail = await withTenantTransaction(ctx.tenant.id, async (tx) => {
    const before = await tx.customer.findUniqueOrThrow({ where: { id: customerId }, select: { email: true } });
    await tx.customer.update({ where: { id: customerId }, data: { email: newEmail, emailVerifiedAt: new Date() } });
    await tx.customerToken.updateMany({ where: { customerId, usedAt: null }, data: { usedAt: new Date() } });
    return before.email;
  });
  ctx.log.info({ customerId }, 'customer email changed');
  await sendCustomerEmailChangedNotice(oldEmail, branding(ctx, deps));
}

/**
 * For checkout (SHOP-3): the customer row for a guest, created without a password if new.
 * Never touches an existing customer's details or password.
 */
export async function findOrCreateGuestCustomer(
  db: TenantDb,
  tenantId: string,
  guest: { email: string; name?: string; phone?: string },
): Promise<{ id: string; isNew: boolean }> {
  const existing = await db.customer.findUnique({
    where: { tenantId_email: { tenantId, email: guest.email } },
    select: { id: true },
  });
  if (existing) return { id: existing.id, isNew: false };
  const created = await db.customer.create({
    data: { tenantId, email: guest.email, name: guest.name ?? null, phone: guest.phone ?? null },
    select: { id: true },
  });
  return { id: created.id, isNew: true };
}
