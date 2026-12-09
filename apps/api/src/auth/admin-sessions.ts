// Admin sessions (AUTH-6) — separate table, separate host-only cookie on admin.<root>,
// 12 hours absolute (no sliding). docs/architecture/AUTH.md#sessions
import { getPrisma } from '@brandloomia/db';
import type { FastifyReply } from 'fastify';
import { cookieOptions, hashSessionToken, newToken, type SessionCookieOptions } from './sessions.js';

export const ADMIN_COOKIE = 'bl_admin';
const ADMIN_SESSION_TTL_MS = 12 * 60 * 60 * 1000;

export interface LoadedAdminSession {
  id: string;
  admin: { id: string; email: string; name: string };
}

export async function createAdminSession(
  reply: FastifyReply,
  input: { adminUserId: string; userAgent?: string; ip?: string },
  options: SessionCookieOptions,
): Promise<void> {
  const token = newToken();
  const expiresAt = new Date(Date.now() + ADMIN_SESSION_TTL_MS);
  await getPrisma().adminSession.create({ data: { ...input, tokenHash: hashSessionToken(token), expiresAt } });
  reply.setCookie(ADMIN_COOKIE, token, cookieOptions(options, expiresAt));
}

/** Null when unknown, expired, or the admin has been deactivated. */
export async function loadAdminSession(token: string): Promise<LoadedAdminSession | null> {
  const session = await getPrisma().adminSession.findUnique({
    where: { tokenHash: hashSessionToken(token) },
    select: {
      id: true,
      expiresAt: true,
      adminUser: { select: { id: true, email: true, name: true, isActive: true } },
    },
  });
  if (!session || session.expiresAt.getTime() <= Date.now() || !session.adminUser.isActive) return null;
  const { id, email, name } = session.adminUser;
  return { id: session.id, admin: { id, email, name } };
}

export async function destroyAdminSession(reply: FastifyReply, sessionId: string, options: SessionCookieOptions) {
  await getPrisma().adminSession.deleteMany({ where: { id: sessionId } });
  reply.clearCookie(ADMIN_COOKIE, cookieOptions(options, new Date(0)));
}
