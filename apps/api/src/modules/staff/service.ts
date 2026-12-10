// Tenant staff and invitations (AUTH-9). docs/architecture/AUTH.md#tenant-staff-permissions
// TenantMember and StaffInvitation are platform tables (no RLS: an invite is opened before any
// tenant is known), so every list/update/revoke here filters by ctx.tenant.id explicitly, and
// another tenant's rows are a 404.
import { getPrisma, withTenantTransaction } from '@brandloomia/db';
import type {
  AcceptInvitationInput,
  InvitationPreviewResponse,
  InviteStaffInput,
  MeResponse,
  StaffInvitationSummary,
  StaffMember,
} from '@brandloomia/shared';
import type { FastifyReply } from 'fastify';
import { createSession, hashSessionToken as sha256, newToken, type LoadedSession, type SessionCookieOptions } from '../../auth/sessions.js';
import { writeAuditLog } from '../../lib/audit.js';
import type { ServiceContext } from '../../lib/context.js';
import { AppError } from '../../lib/errors.js';
import { enforce, LIMITS } from '../../lib/limiter.js';
import { assertWithinLimit } from '../../lib/plan-limits.js';
import { assertAcceptablePassword, hashPassword } from '../auth/passwords.js';
import { getMe } from '../auth/service.js';
import { sendStaffInvitationEmail } from './emails.js';

const INVITATION_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const NOT_FOUND = () => new AppError('NOT_FOUND', 'Not found');
const INVALID_INVITE = () => new AppError('VALIDATION_FAILED', 'This invitation is invalid or has expired. Ask for a new one.');

function actorOf(ctx: ServiceContext) {
  return { actorType: 'user' as const, actorId: ctx.user!.id, tenantId: ctx.tenant.id, ip: ctx.ip };
}

export async function listStaff(ctx: ServiceContext): Promise<StaffMember[]> {
  const members = await getPrisma().tenantMember.findMany({
    where: { tenantId: ctx.tenant.id },
    orderBy: { createdAt: 'asc' },
    select: { role: true, permissions: true, createdAt: true, user: { select: { id: true, email: true, name: true } } },
  });
  return members.map((m) => ({
    userId: m.user.id,
    email: m.user.email,
    name: m.user.name,
    role: m.role,
    permissions: m.permissions,
    joinedAt: m.createdAt.toISOString(),
  }));
}

async function staffMember(ctx: ServiceContext, userId: string) {
  const member = await getPrisma().tenantMember.findUnique({
    where: { tenantId_userId: { tenantId: ctx.tenant.id, userId } },
    select: { id: true, role: true },
  });
  if (!member) throw NOT_FOUND();
  if (member.role === 'owner') throw new AppError('BUSINESS_RULE', "The owner's access can't be changed");
  return member;
}

export async function updateStaffPermissions(ctx: ServiceContext, userId: string, permissions: string[]): Promise<StaffMember> {
  const member = await staffMember(ctx, userId);
  await getPrisma().$transaction(async (tx) => {
    await tx.tenantMember.update({ where: { id: member.id }, data: { permissions } });
    await writeAuditLog(
      { ...actorOf(ctx), action: 'staff.permissions.updated', targetType: 'user', targetId: userId, metadata: { permissions } },
      tx,
    );
  });
  const updated = (await listStaff(ctx)).find((m) => m.userId === userId);
  if (!updated) throw NOT_FOUND();
  return updated;
}

/** Removes access at once: their sessions lose this tenant as the active one. */
export async function removeStaff(ctx: ServiceContext, userId: string): Promise<void> {
  const member = await staffMember(ctx, userId);
  await getPrisma().$transaction(async (tx) => {
    await tx.tenantMember.delete({ where: { id: member.id } });
    await tx.session.updateMany({ where: { userId, activeTenantId: ctx.tenant.id }, data: { activeTenantId: null } });
    await writeAuditLog({ ...actorOf(ctx), action: 'staff.removed', targetType: 'user', targetId: userId }, tx);
  });
}

/** A staff member leaves the active tenant themselves. The owner can't leave their own tenant. */
export async function leaveTeam(ctx: ServiceContext): Promise<void> {
  if (ctx.membership?.role === 'owner') {
    throw new AppError('BUSINESS_RULE', "Owners can't leave their own business. Delete it or transfer it instead.");
  }
  const userId = ctx.user!.id;
  await getPrisma().$transaction(async (tx) => {
    await tx.tenantMember.delete({ where: { tenantId_userId: { tenantId: ctx.tenant.id, userId } } });
    await tx.session.updateMany({ where: { userId, activeTenantId: ctx.tenant.id }, data: { activeTenantId: null } });
    await writeAuditLog({ ...actorOf(ctx), action: 'staff.left', targetType: 'user', targetId: userId }, tx);
  });
}

function toInvitationSummary(i: { id: string; email: string; permissions: string[]; expiresAt: Date; createdAt: Date }): StaffInvitationSummary {
  return { id: i.id, email: i.email, permissions: i.permissions, expiresAt: i.expiresAt.toISOString(), createdAt: i.createdAt.toISOString() };
}

/**
 * Invites by email with a permission set. Re-inviting the same email replaces the pending
 * invitation. Pending invitations hold a seat (PLANS-AND-GATING.md: staffSeats), so the
 * limit is checked here, not on accept.
 */
export async function inviteStaff(ctx: ServiceContext, input: InviteStaffInput, appUrl: string): Promise<StaffInvitationSummary> {
  await enforce(LIMITS.invitesPerTenant, ctx.tenant.id);
  const prisma = getPrisma();
  const alreadyMember = await prisma.tenantMember.findFirst({
    where: { tenantId: ctx.tenant.id, user: { email: input.email } },
    select: { id: true },
  });
  if (alreadyMember) {
    throw new AppError('CONFLICT', 'This person is already on your team', {
      fieldErrors: { email: ['This person is already on your team'] },
    });
  }

  const token = newToken();
  const invitation = await withTenantTransaction(ctx.tenant.id, async (tx) => {
    // Re-inviting the same address replaces the old invitation, so it doesn't use a 2nd seat.
    await tx.staffInvitation.updateMany({
      where: { tenantId: ctx.tenant.id, email: input.email, acceptedAt: null, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    await assertWithinLimit(tx, ctx, 'staffSeats');
    const created = await tx.staffInvitation.create({
      data: {
        tenantId: ctx.tenant.id,
        email: input.email,
        permissions: input.permissions,
        tokenHash: sha256(token),
        invitedById: ctx.user!.id,
        expiresAt: new Date(Date.now() + INVITATION_TTL_MS),
      },
    });
    await writeAuditLog(
      { ...actorOf(ctx), action: 'staff.invited', targetType: 'staff_invitation', targetId: created.id, metadata: { permissions: input.permissions } },
      tx,
    );
    return created;
  });
  await sendStaffInvitationEmail(input.email, {
    tenantName: ctx.tenant.name,
    inviterName: ctx.user!.name ?? ctx.user!.email,
    appUrl,
    token,
  });
  return toInvitationSummary(invitation);
}

export async function listInvitations(ctx: ServiceContext): Promise<StaffInvitationSummary[]> {
  const items = await getPrisma().staffInvitation.findMany({
    where: { tenantId: ctx.tenant.id, acceptedAt: null, revokedAt: null, expiresAt: { gt: new Date() } },
    orderBy: { createdAt: 'desc' },
  });
  return items.map(toInvitationSummary);
}

export async function revokeInvitation(ctx: ServiceContext, invitationId: string): Promise<void> {
  await getPrisma().$transaction(async (tx) => {
    const { count } = await tx.staffInvitation.updateMany({
      where: { id: invitationId, tenantId: ctx.tenant.id, acceptedAt: null, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    if (count !== 1) throw NOT_FOUND();
    await writeAuditLog({ ...actorOf(ctx), action: 'staff.invitation.revoked', targetType: 'staff_invitation', targetId: invitationId }, tx);
  });
}

async function findUsableInvitation(token: string) {
  const invitation = await getPrisma().staffInvitation.findUnique({
    where: { tokenHash: sha256(token) },
    select: {
      id: true,
      tenantId: true,
      email: true,
      permissions: true,
      expiresAt: true,
      acceptedAt: true,
      revokedAt: true,
      tenant: { select: { name: true, status: true } },
    },
  });
  if (
    !invitation ||
    invitation.acceptedAt ||
    invitation.revokedAt ||
    invitation.expiresAt.getTime() <= Date.now() ||
    invitation.tenant.status !== 'active'
  ) {
    throw INVALID_INVITE();
  }
  return invitation;
}

/** What the accept page shows before the invitee logs in or sets a password. */
export async function previewInvitation(token: string, ip: string): Promise<InvitationPreviewResponse> {
  await enforce(LIMITS.invitationTokenPerIp, ip);
  const invitation = await findUsableInvitation(token);
  const user = await getPrisma().user.findUnique({ where: { email: invitation.email }, select: { id: true } });
  return {
    tenantName: invitation.tenant.name,
    email: invitation.email,
    permissions: invitation.permissions,
    accountExists: user !== null,
    expiresAt: invitation.expiresAt.toISOString(),
  };
}

export interface AcceptDeps {
  reply: FastifyReply;
  cookie: SessionCookieOptions;
  ip: string;
  userAgent?: string;
}

/**
 * Joins the tenant as staff. Invitees with an account must be logged in as the invited email;
 * new invitees set a name and password here (the emailed link proves the address).
 */
export async function acceptInvitation(
  input: AcceptInvitationInput,
  session: LoadedSession | null,
  deps: AcceptDeps,
): Promise<MeResponse> {
  await enforce(LIMITS.invitationTokenPerIp, deps.ip);
  const invitation = await findUsableInvitation(input.token);
  const prisma = getPrisma();
  const existing = await prisma.user.findUnique({ where: { email: invitation.email }, select: { id: true } });

  if (existing) {
    if (!session) throw new AppError('UNAUTHENTICATED', `Log in as ${invitation.email} to accept this invitation`);
    if (session.userId !== existing.id) throw new AppError('FORBIDDEN', 'This invitation is for a different email address');
    if (session.impersonatedBy) throw new AppError('FORBIDDEN', 'Not available while viewing as this user');
  } else if (!input.password) {
    throw new AppError('VALIDATION_FAILED', 'Choose a password to create your account', {
      fieldErrors: { password: ['Choose a password to create your account'] },
    });
  } else {
    assertAcceptablePassword(input.password);
  }
  const passwordHash = !existing && input.password ? await hashPassword(input.password) : null;

  const userId = await prisma.$transaction(async (tx) => {
    // Atomic single use, even if two tabs accept at once.
    const { count } = await tx.staffInvitation.updateMany({
      where: { id: invitation.id, acceptedAt: null, revokedAt: null, expiresAt: { gt: new Date() } },
      data: { acceptedAt: new Date() },
    });
    if (count !== 1) throw INVALID_INVITE();

    const now = new Date();
    const id =
      existing?.id ??
      (
        await tx.user.create({
          data: { email: invitation.email, name: input.name ?? null, passwordHash, passwordChangedAt: now, emailVerifiedAt: now },
          select: { id: true },
        })
      ).id;
    if (await tx.tenantMember.findUnique({ where: { tenantId_userId: { tenantId: invitation.tenantId, userId: id } } })) {
      throw new AppError('CONFLICT', "You're already on this team");
    }
    await tx.tenantMember.create({
      data: { tenantId: invitation.tenantId, userId: id, role: 'staff', permissions: invitation.permissions },
    });
    await tx.staffInvitation.update({ where: { id: invitation.id }, data: { acceptedByUserId: id } });
    await writeAuditLog(
      {
        action: 'staff.joined',
        actorType: 'user',
        actorId: id,
        tenantId: invitation.tenantId,
        targetType: 'staff_invitation',
        targetId: invitation.id,
        ip: deps.ip,
      },
      tx,
    );
    return id;
  });

  if (session) {
    await prisma.session.update({ where: { id: session.id }, data: { activeTenantId: invitation.tenantId } });
  } else {
    await createSession(
      deps.reply,
      {
        userId,
        activeTenantId: invitation.tenantId,
        ip: deps.ip,
        ...(deps.userAgent ? { userAgent: deps.userAgent.slice(0, 300) } : {}),
      },
      deps.cookie,
    );
  }
  return getMe(userId, invitation.tenantId, false);
}
