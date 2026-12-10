// Platform-user auth: AUTH-1 (signup/login), AUTH-2 (verification), AUTH-3 (reset),
// AUTH-5 (sessions), AUTH-10 (rate limits + lockout). docs/architecture/AUTH.md
import { getPrisma } from '@brandloomia/db';
import type { LoginInput, MeResponse, SignupInput } from '@brandloomia/shared';
import type { FastifyReply } from 'fastify';
import { createSession, destroySession, destroyUserSessions, type SessionCookieOptions } from '../../auth/sessions.js';
import { writeAuditLog } from '../../lib/audit.js';
import { AppError } from '../../lib/errors.js';
import { enforce, hit, LIMITS } from '../../lib/limiter.js';
import { createTenantForOwner } from '../tenants/service.js';
import {
  sendEmailChangeConfirmation,
  sendEmailChangedNotice,
  sendPasswordChangedEmail,
  sendPasswordResetEmail,
  sendVerificationEmail,
} from './emails.js';
import { assertAcceptablePassword, burnPasswordCheck, hashPassword, verifyPassword } from './passwords.js';
import { consumeToken, issueToken } from './tokens.js';

const LOCKOUT_THRESHOLD = 10;
const LOCKOUT_MS = 30 * 60 * 1000;
const INVALID_LOGIN = () => new AppError('UNAUTHENTICATED', 'Email or password is incorrect');
const RESET_REQUESTED = "If that email has an account, we've sent a link to reset the password.";

export interface AuthDeps {
  reply: FastifyReply;
  cookie: SessionCookieOptions;
  rootDomain: string;
  appUrl: string;
  ip: string;
  userAgent?: string;
}

function sessionMeta(deps: AuthDeps) {
  return { ip: deps.ip, ...(deps.userAgent ? { userAgent: deps.userAgent.slice(0, 300) } : {}) };
}

export async function getMe(userId: string, activeTenantId: string | null, impersonated: boolean): Promise<MeResponse> {
  const user = await getPrisma().user.findUniqueOrThrow({
    where: { id: userId },
    select: {
      id: true,
      email: true,
      name: true,
      emailVerifiedAt: true,
      memberships: {
        where: { tenant: { status: 'active' } },
        orderBy: { createdAt: 'asc' },
        select: { role: true, tenant: { select: { id: true, slug: true, name: true } } },
      },
    },
  });
  return {
    user: { id: user.id, email: user.email, name: user.name, emailVerified: user.emailVerifiedAt !== null },
    activeTenantId,
    tenants: user.memberships.map((m) => ({ ...m.tenant, role: m.role })),
    impersonated,
  };
}

/** AUTH-1 + TEN-1: user, tenant, subdomain, site and owner membership in one transaction. */
export async function signup(input: SignupInput, deps: AuthDeps): Promise<MeResponse> {
  assertAcceptablePassword(input.password);
  await enforce(LIMITS.signupPerIp, deps.ip);

  const passwordHash = await hashPassword(input.password);
  const { userId, tenantId } = await getPrisma().$transaction(async (tx) => {
    if (await tx.user.findUnique({ where: { email: input.email }, select: { id: true } })) {
      throw new AppError('CONFLICT', 'An account with this email already exists', {
        fieldErrors: { email: ['An account with this email already exists. Log in instead.'] },
      });
    }
    const user = await tx.user.create({
      data: { email: input.email, name: input.name ?? null, passwordHash, passwordChangedAt: new Date() },
      select: { id: true },
    });
    const tenant = await createTenantForOwner(tx, input.tenant, { userId: user.id, ip: deps.ip }, deps.rootDomain);
    return { userId: user.id, tenantId: tenant.id };
  });

  // After commit: log in, then send the verification email (AUTH-2).
  await createSession(deps.reply, { userId, activeTenantId: tenantId, ...sessionMeta(deps) }, deps.cookie);
  await sendVerificationEmail(input.email, deps.appUrl, (await issueToken(userId, 'email_verification')).token);
  return getMe(userId, tenantId, false);
}

/** AUTH-1 + AUTH-10: per-IP and per-email limits, lockout after 10 failures. */
export async function login(input: LoginInput, deps: AuthDeps): Promise<MeResponse> {
  await enforce(LIMITS.loginPerIp, deps.ip);
  await enforce(LIMITS.loginPerEmail, input.email);

  const prisma = getPrisma();
  const user = await prisma.user.findUnique({
    where: { email: input.email },
    select: { id: true, passwordHash: true, lockedUntil: true, failedLoginCount: true },
  });
  if (!user?.passwordHash) {
    await burnPasswordCheck(input.password);
    throw INVALID_LOGIN();
  }
  if (user.lockedUntil && user.lockedUntil.getTime() > Date.now()) {
    throw new AppError('RATE_LIMITED', 'Too many failed attempts. Reset your password, or try again in 30 minutes.');
  }

  if (!(await verifyPassword(user.passwordHash, input.password))) {
    const failures = user.failedLoginCount + 1;
    await prisma.user.update({
      where: { id: user.id },
      data:
        failures >= LOCKOUT_THRESHOLD
          ? { failedLoginCount: 0, lockedUntil: new Date(Date.now() + LOCKOUT_MS) }
          : { failedLoginCount: failures },
    });
    throw INVALID_LOGIN();
  }

  await prisma.user.update({ where: { id: user.id }, data: { failedLoginCount: 0, lockedUntil: null } });
  const firstTenant = await prisma.tenantMember.findFirst({
    where: { userId: user.id, tenant: { status: 'active' } },
    orderBy: { createdAt: 'asc' },
    select: { tenantId: true },
  });
  const activeTenantId = firstTenant?.tenantId ?? null;
  await createSession(
    deps.reply,
    { userId: user.id, ...(activeTenantId ? { activeTenantId } : {}), ...sessionMeta(deps) },
    deps.cookie,
  );
  return getMe(user.id, activeTenantId, false);
}

export async function logout(
  session: { id: string; userId: string; activeTenantId: string | null; impersonatedBy: string | null },
  deps: Pick<AuthDeps, 'reply' | 'cookie' | 'ip'>,
): Promise<void> {
  await destroySession(deps.reply, session.id, deps.cookie);
  if (session.impersonatedBy) await auditImpersonationEnded(session, deps.ip);
}

const IMPERSONATION_SESSION_MS = 30 * 60 * 1000;

/**
 * ADM-1: exchanges the admin's one-time link for a 30-minute, non-sliding dashboard session
 * as the tenant owner. The admin started it (and gave a reason) in the admin app; the audit
 * row for the start was written there.
 */
export async function openImpersonatedSession(token: string, deps: AuthDeps): Promise<MeResponse> {
  const consumed = await consumeToken(token, 'impersonation');
  if (!consumed.impersonatedBy || !consumed.activeTenantId) throw new AppError('NOT_FOUND', 'Not found');
  const { tenantId, userId } = { tenantId: consumed.activeTenantId, userId: consumed.userId };
  const member = await getPrisma().tenantMember.findUnique({
    where: { tenantId_userId: { tenantId, userId } },
    select: { id: true },
  });
  if (!member) throw new AppError('NOT_FOUND', 'Not found');
  await createSession(
    deps.reply,
    { userId, activeTenantId: tenantId, impersonatedBy: consumed.impersonatedBy, ...sessionMeta(deps) },
    deps.cookie,
    IMPERSONATION_SESSION_MS,
  );
  return getMe(userId, tenantId, true);
}

async function auditImpersonationEnded(
  session: { id: string; userId: string; activeTenantId: string | null; impersonatedBy: string | null },
  ip: string,
): Promise<void> {
  await writeAuditLog({
    action: 'admin.impersonation.ended',
    actorType: 'admin',
    actorId: session.impersonatedBy,
    tenantId: session.activeTenantId,
    targetType: 'user',
    targetId: session.userId,
    metadata: { sessionId: session.id },
    ip,
  });
}

export async function logoutEverywhere(userId: string, sessionId: string, deps: Pick<AuthDeps, 'reply' | 'cookie'>) {
  await destroyUserSessions(userId);
  await destroySession(deps.reply, sessionId, deps.cookie);
}

/** AUTH-2. Works without a session (the link may be opened on another device). */
export async function verifyEmail(token: string): Promise<void> {
  const { userId } = await consumeToken(token, 'email_verification');
  await getPrisma().user.updateMany({ where: { id: userId, emailVerifiedAt: null }, data: { emailVerifiedAt: new Date() } });
}

export async function resendVerification(userId: string, appUrl: string): Promise<void> {
  const user = await getPrisma().user.findUniqueOrThrow({ where: { id: userId }, select: { email: true, emailVerifiedAt: true } });
  if (user.emailVerifiedAt) return;
  await enforce(LIMITS.verifyResendPerUser, userId);
  await sendVerificationEmail(user.email, appUrl, (await issueToken(userId, 'email_verification')).token);
}

/** AUTH-3. Same response whether or not the account exists (no enumeration). */
export async function requestPasswordReset(email: string, appUrl: string): Promise<string> {
  const { allowed } = await hit(LIMITS.resetPerEmail, email);
  if (!allowed) return RESET_REQUESTED; // silently drop; don't reveal anything
  const user = await getPrisma().user.findUnique({ where: { email }, select: { id: true } });
  if (user) await sendPasswordResetEmail(email, appUrl, (await issueToken(user.id, 'password_reset')).token);
  return RESET_REQUESTED;
}

/** AUTH-3: sets the password, clears lockout, signs out every session. */
export async function confirmPasswordReset(token: string, password: string, ip: string): Promise<void> {
  assertAcceptablePassword(password);
  const { userId } = await consumeToken(token, 'password_reset');
  const passwordHash = await hashPassword(password);
  const prisma = getPrisma();
  const user = await prisma.$transaction(async (tx) => {
    const updated = await tx.user.update({
      where: { id: userId },
      data: { passwordHash, passwordChangedAt: new Date(), failedLoginCount: 0, lockedUntil: null },
      select: { email: true, emailVerifiedAt: true },
    });
    // Completing a reset proves control of the inbox.
    if (!updated.emailVerifiedAt) await tx.user.update({ where: { id: userId }, data: { emailVerifiedAt: new Date() } });
    await tx.session.deleteMany({ where: { userId } });
    await writeAuditLog({ action: 'user.password.reset', actorType: 'user', actorId: userId, ip }, tx);
    return updated;
  });
  await sendPasswordChangedEmail(user.email);
}

/** Change while logged in: keeps this session, signs out the others. */
export async function changePassword(
  userId: string,
  sessionId: string,
  input: { currentPassword: string; newPassword: string },
  ip: string,
): Promise<void> {
  assertAcceptablePassword(input.newPassword, 'newPassword');
  await enforce(LIMITS.loginPerEmail, `change:${userId}`);
  const prisma = getPrisma();
  const user = await prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { email: true, passwordHash: true } });
  if (!user.passwordHash || !(await verifyPassword(user.passwordHash, input.currentPassword))) {
    throw new AppError('VALIDATION_FAILED', 'Current password is incorrect', {
      fieldErrors: { currentPassword: ['Current password is incorrect'] },
    });
  }
  const passwordHash = await hashPassword(input.newPassword);
  await prisma.$transaction(async (tx) => {
    await tx.user.update({ where: { id: userId }, data: { passwordHash, passwordChangedAt: new Date() } });
    await tx.session.deleteMany({ where: { userId, id: { not: sessionId } } });
    await writeAuditLog({ action: 'user.password.changed', actorType: 'user', actorId: userId, ip }, tx);
  });
  await sendPasswordChangedEmail(user.email);
}

export async function updateProfile(userId: string, name: string | null, activeTenantId: string | null, impersonated: boolean) {
  await getPrisma().user.update({ where: { id: userId }, data: { name } });
  return getMe(userId, activeTenantId, impersonated);
}

const EMAIL_CHANGE_SENT = "We've sent a confirmation link to the new address. Your email changes when you open it.";

/**
 * Starts an email change: needs the current password, sends a link to the NEW address.
 * Nothing changes until that link is opened (the account keeps working meanwhile).
 */
export async function requestEmailChange(
  userId: string,
  input: { newEmail: string; currentPassword: string },
  appUrl: string,
): Promise<string> {
  await enforce(LIMITS.loginPerEmail, `email-change:${userId}`);
  const prisma = getPrisma();
  const user = await prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { email: true, passwordHash: true } });
  if (!user.passwordHash || !(await verifyPassword(user.passwordHash, input.currentPassword))) {
    throw new AppError('VALIDATION_FAILED', 'Current password is incorrect', {
      fieldErrors: { currentPassword: ['Current password is incorrect'] },
    });
  }
  if (input.newEmail === user.email) {
    throw new AppError('VALIDATION_FAILED', 'That is already your email address', {
      fieldErrors: { newEmail: ['That is already your email address'] },
    });
  }
  await assertEmailFree(input.newEmail);
  const { token } = await issueToken(userId, 'email_change', { newEmail: input.newEmail });
  await sendEmailChangeConfirmation(input.newEmail, appUrl, token);
  return EMAIL_CHANGE_SENT;
}

async function assertEmailFree(email: string): Promise<void> {
  if (await getPrisma().user.findUnique({ where: { email }, select: { id: true } })) {
    throw new AppError('CONFLICT', 'Another account already uses this email', {
      fieldErrors: { newEmail: ['Another account already uses this email'] },
    });
  }
}

/** Opening the link proves the new inbox: switch, mark verified, tell the old address. */
export async function confirmEmailChange(token: string, ip: string): Promise<void> {
  const { userId, newEmail } = await consumeToken(token, 'email_change');
  if (!newEmail) throw new AppError('VALIDATION_FAILED', 'This link is invalid or has expired. Request a new one.');
  await assertEmailFree(newEmail);
  const prisma = getPrisma();
  const oldEmail = await prisma.$transaction(async (tx) => {
    const before = await tx.user.findUniqueOrThrow({ where: { id: userId }, select: { email: true } });
    await tx.user.update({ where: { id: userId }, data: { email: newEmail, emailVerifiedAt: new Date() } });
    // Old reset/verification links were addressed to the old inbox.
    await tx.userToken.updateMany({ where: { userId, usedAt: null }, data: { usedAt: new Date() } });
    await writeAuditLog({ action: 'user.email.changed', actorType: 'user', actorId: userId, ip }, tx);
    return before.email;
  });
  await sendEmailChangedNotice(oldEmail, newEmail);
}

/** Switch the dashboard's active tenant (must be a member of an active tenant). */
export async function switchActiveTenant(userId: string, sessionId: string, tenantId: string): Promise<void> {
  const prisma = getPrisma();
  const member = await prisma.tenantMember.findUnique({
    where: { tenantId_userId: { tenantId, userId } },
    select: { tenant: { select: { status: true } } },
  });
  if (!member || member.tenant.status !== 'active') throw new AppError('NOT_FOUND', 'Not found');
  await prisma.session.update({ where: { id: sessionId }, data: { activeTenantId: tenantId } });
}
