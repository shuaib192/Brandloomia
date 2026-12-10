// Platform admin: login (AUTH-6), admin accounts, impersonation and password-reset triggers
// (ADM-1). docs/architecture/AUTH.md#admin-authentication-auth-6
//
// Every table here is a platform table (no RLS), so the restricted app client is enough;
// prismaAdmin isn't needed. TOTP 2FA is deferred: AUTH.md marks it required, so admin login
// is password-only until it ships.
import { getPrisma } from '@brandloomia/db';
import type {
  AdminLoginInput,
  AdminMeResponse,
  AdminSummary,
  CreateAdminInput,
  ImpersonationStartResponse,
} from '@brandloomia/shared';
import type { FastifyReply } from 'fastify';
import { createAdminSession, destroyAdminSession } from '../../auth/admin-sessions.js';
import type { SessionCookieOptions } from '../../auth/sessions.js';
import { writeAuditLog } from '../../lib/audit.js';
import { AppError } from '../../lib/errors.js';
import { enforce, LIMITS } from '../../lib/limiter.js';
import { sendPasswordResetEmail } from '../auth/emails.js';
import { assertAcceptablePassword, burnPasswordCheck, hashPassword, verifyPassword } from '../auth/passwords.js';
import { issueToken } from '../auth/tokens.js';

const LOCKOUT_THRESHOLD = 5; // stricter than platform users (10)
const LOCKOUT_MS = 30 * 60 * 1000;
const INVALID_LOGIN = () => new AppError('UNAUTHENTICATED', 'Email or password is incorrect');

export interface AdminDeps {
  reply: FastifyReply;
  cookie: SessionCookieOptions;
  ip: string;
  userAgent?: string;
}

export interface AdminActor {
  adminId: string;
  sessionId: string;
  ip: string;
}

export async function adminLogin(input: AdminLoginInput, deps: AdminDeps): Promise<AdminMeResponse> {
  await enforce(LIMITS.adminLoginPerIp, deps.ip);
  await enforce(LIMITS.adminLoginPerEmail, input.email);

  const prisma = getPrisma();
  const admin = await prisma.adminUser.findUnique({
    where: { email: input.email },
    select: { id: true, email: true, name: true, passwordHash: true, isActive: true, lockedUntil: true, failedLoginCount: true },
  });
  if (!admin?.isActive) {
    await burnPasswordCheck(input.password);
    throw INVALID_LOGIN();
  }
  if (admin.lockedUntil && admin.lockedUntil.getTime() > Date.now()) {
    throw new AppError('RATE_LIMITED', 'Too many failed attempts. Try again in 30 minutes.');
  }
  if (!(await verifyPassword(admin.passwordHash, input.password))) {
    const failures = admin.failedLoginCount + 1;
    await prisma.adminUser.update({
      where: { id: admin.id },
      data:
        failures >= LOCKOUT_THRESHOLD
          ? { failedLoginCount: 0, lockedUntil: new Date(Date.now() + LOCKOUT_MS) }
          : { failedLoginCount: failures },
    });
    await writeAuditLog({ action: 'admin.login.failed', actorType: 'admin', actorId: admin.id, ip: deps.ip });
    throw INVALID_LOGIN();
  }

  await prisma.adminUser.update({
    where: { id: admin.id },
    data: { failedLoginCount: 0, lockedUntil: null, lastLoginAt: new Date() },
  });
  await createAdminSession(
    deps.reply,
    { adminUserId: admin.id, ip: deps.ip, ...(deps.userAgent ? { userAgent: deps.userAgent.slice(0, 300) } : {}) },
    deps.cookie,
  );
  await writeAuditLog({ action: 'admin.login', actorType: 'admin', actorId: admin.id, ip: deps.ip });
  return { admin: { id: admin.id, email: admin.email, name: admin.name } };
}

export async function adminLogout(sessionId: string, deps: Pick<AdminDeps, 'reply' | 'cookie'>): Promise<void> {
  await destroyAdminSession(deps.reply, sessionId, deps.cookie);
}

/** Keeps this session, ends the admin's other sessions. */
export async function changeAdminPassword(
  actor: AdminActor,
  input: { currentPassword: string; newPassword: string },
): Promise<void> {
  assertAcceptablePassword(input.newPassword, 'newPassword');
  await enforce(LIMITS.adminLoginPerEmail, `change:${actor.adminId}`);
  const prisma = getPrisma();
  const admin = await prisma.adminUser.findUniqueOrThrow({ where: { id: actor.adminId }, select: { passwordHash: true } });
  if (!(await verifyPassword(admin.passwordHash, input.currentPassword))) {
    throw new AppError('VALIDATION_FAILED', 'Current password is incorrect', {
      fieldErrors: { currentPassword: ['Current password is incorrect'] },
    });
  }
  const passwordHash = await hashPassword(input.newPassword);
  await prisma.$transaction(async (tx) => {
    await tx.adminUser.update({ where: { id: actor.adminId }, data: { passwordHash, passwordChangedAt: new Date() } });
    await tx.adminSession.deleteMany({ where: { adminUserId: actor.adminId, id: { not: actor.sessionId } } });
    await writeAuditLog({ action: 'admin.password.changed', actorType: 'admin', actorId: actor.adminId, ip: actor.ip }, tx);
  });
}

/**
 * Admins are created only by another admin or by the CLI (AUTH.md: no public signup).
 * `actor` null = the CLI bootstrap.
 */
export async function createAdmin(input: CreateAdminInput, actor: Pick<AdminActor, 'adminId' | 'ip'> | null): Promise<AdminSummary> {
  assertAcceptablePassword(input.password);
  const passwordHash = await hashPassword(input.password);
  const prisma = getPrisma();
  return prisma.$transaction(async (tx) => {
    if (await tx.adminUser.findUnique({ where: { email: input.email }, select: { id: true } })) {
      throw new AppError('CONFLICT', 'An admin with this email already exists', {
        fieldErrors: { email: ['An admin with this email already exists'] },
      });
    }
    const admin = await tx.adminUser.create({
      data: {
        email: input.email,
        name: input.name,
        passwordHash,
        passwordChangedAt: new Date(),
        createdById: actor?.adminId ?? null,
      },
    });
    await writeAuditLog(
      {
        action: 'admin.created',
        actorType: actor ? 'admin' : 'system',
        actorId: actor?.adminId ?? null,
        targetType: 'admin',
        targetId: admin.id,
        ...(actor ? { ip: actor.ip } : {}),
      },
      tx,
    );
    return toSummary(admin);
  });
}

function toSummary(a: { id: string; email: string; name: string; isActive: boolean; lastLoginAt: Date | null; createdAt: Date }): AdminSummary {
  return {
    id: a.id,
    email: a.email,
    name: a.name,
    isActive: a.isActive,
    lastLoginAt: a.lastLoginAt?.toISOString() ?? null,
    createdAt: a.createdAt.toISOString(),
  };
}

export async function listAdmins(): Promise<AdminSummary[]> {
  const admins = await getPrisma().adminUser.findMany({ orderBy: { createdAt: 'asc' } });
  return admins.map(toSummary);
}

/** Deactivating an admin ends their sessions immediately. You can't deactivate yourself. */
export async function setAdminActive(actor: AdminActor, adminId: string, isActive: boolean): Promise<AdminSummary> {
  if (adminId === actor.adminId && !isActive) {
    throw new AppError('BUSINESS_RULE', "You can't deactivate your own account");
  }
  const prisma = getPrisma();
  return prisma.$transaction(async (tx) => {
    const existing = await tx.adminUser.findUnique({ where: { id: adminId }, select: { id: true } });
    if (!existing) throw new AppError('NOT_FOUND', 'Not found');
    const admin = await tx.adminUser.update({ where: { id: adminId }, data: { isActive } });
    if (!isActive) await tx.adminSession.deleteMany({ where: { adminUserId: adminId } });
    await writeAuditLog(
      {
        action: isActive ? 'admin.reactivated' : 'admin.deactivated',
        actorType: 'admin',
        actorId: actor.adminId,
        targetType: 'admin',
        targetId: adminId,
        ip: actor.ip,
      },
      tx,
    );
    return toSummary(admin);
  });
}

/**
 * Admins have no emailed reset: another admin sets a new password, which clears any lockout and
 * ends the target's sessions. Change your own password with changeAdminPassword instead.
 */
export async function setAdminPassword(actor: AdminActor, adminId: string, newPassword: string): Promise<void> {
  if (adminId === actor.adminId) {
    throw new AppError('BUSINESS_RULE', 'Use "change password" for your own account');
  }
  assertAcceptablePassword(newPassword, 'newPassword');
  const passwordHash = await hashPassword(newPassword);
  await getPrisma().$transaction(async (tx) => {
    const target = await tx.adminUser.findUnique({ where: { id: adminId }, select: { id: true } });
    if (!target) throw new AppError('NOT_FOUND', 'Not found');
    await tx.adminUser.update({
      where: { id: adminId },
      data: { passwordHash, passwordChangedAt: new Date(), failedLoginCount: 0, lockedUntil: null },
    });
    await tx.adminSession.deleteMany({ where: { adminUserId: adminId } });
    await writeAuditLog(
      { action: 'admin.password.set', actorType: 'admin', actorId: actor.adminId, targetType: 'admin', targetId: adminId, ip: actor.ip },
      tx,
    );
  });
}

/**
 * ADM-1: issues a one-time (2-minute) link that opens a 30-minute dashboard session as the
 * tenant's owner. A reason is required and recorded with the start in AuditLog.
 */
export async function startImpersonation(
  actor: AdminActor,
  tenantId: string,
  reason: string,
  appUrl: string,
): Promise<ImpersonationStartResponse> {
  const prisma = getPrisma();
  const tenant = await prisma.tenant.findUnique({ where: { id: tenantId }, select: { status: true } });
  if (!tenant) throw new AppError('NOT_FOUND', 'Not found');
  // The dashboard only loads active tenants; unban first to look inside a suspended one.
  if (tenant.status !== 'active') throw new AppError('BUSINESS_RULE', `This tenant is ${tenant.status}`);
  const owner = await prisma.tenantMember.findFirst({
    where: { tenantId, role: 'owner' },
    orderBy: { createdAt: 'asc' },
    select: { userId: true },
  });
  if (!owner) throw new AppError('BUSINESS_RULE', 'This tenant has no owner to view as');

  const { token, expiresAt } = await issueToken(owner.userId, 'impersonation', {
    impersonatedBy: actor.adminId,
    activeTenantId: tenantId,
  });
  await writeAuditLog({
    action: 'admin.impersonation.started',
    actorType: 'admin',
    actorId: actor.adminId,
    tenantId,
    targetType: 'user',
    targetId: owner.userId,
    metadata: { reason },
    ip: actor.ip,
  });
  return { url: `${appUrl}/impersonate?token=${encodeURIComponent(token)}`, expiresAt: expiresAt.toISOString() };
}

/** ADM-1 "trigger password reset": emails the user a normal reset link. */
export async function sendUserPasswordReset(actor: AdminActor, userId: string, appUrl: string): Promise<void> {
  const user = await getPrisma().user.findUnique({ where: { id: userId }, select: { email: true } });
  if (!user) throw new AppError('NOT_FOUND', 'Not found');
  const { token } = await issueToken(userId, 'password_reset');
  await sendPasswordResetEmail(user.email, appUrl, token);
  await writeAuditLog({
    action: 'admin.user.password-reset-sent',
    actorType: 'admin',
    actorId: actor.adminId,
    targetType: 'user',
    targetId: userId,
    ip: actor.ip,
  });
}
