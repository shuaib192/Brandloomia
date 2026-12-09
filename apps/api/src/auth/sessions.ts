// Platform-user sessions — docs/architecture/AUTH.md#sessions
import { createHash, randomBytes } from 'node:crypto';
import { getPrisma } from '@brandloomia/db';
import type { FastifyReply } from 'fastify';

export const SESSION_COOKIE = 'bl_session';
const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days, sliding
const TOUCH_INTERVAL_MS = 60 * 60 * 1000; // extend at most once an hour

export function hashSessionToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

/** A random 32-byte token for cookies and email links (only its SHA-256 is stored). */
export function newToken(): string {
  return randomBytes(32).toString('base64url');
}

export interface SessionCookieOptions {
  secure: boolean;
}

/** Host-only cookie (no Domain attribute): never sent to another host (AUTH.md#sessions). */
export function cookieOptions({ secure }: SessionCookieOptions, expires: Date) {
  return { httpOnly: true, secure, sameSite: 'lax' as const, path: '/', expires };
}

export async function createSession(
  reply: FastifyReply,
  input: { userId: string; activeTenantId?: string; userAgent?: string; ip?: string; impersonatedBy?: string },
  options: SessionCookieOptions,
  ttlMs = SESSION_TTL_MS,
): Promise<{ sessionId: string; expiresAt: Date }> {
  const token = newToken();
  const expiresAt = new Date(Date.now() + ttlMs);
  const session = await getPrisma().session.create({
    data: { ...input, tokenHash: hashSessionToken(token), expiresAt },
    select: { id: true },
  });
  reply.setCookie(SESSION_COOKIE, token, cookieOptions(options, expiresAt));
  return { sessionId: session.id, expiresAt };
}

export interface LoadedSession {
  id: string;
  userId: string;
  activeTenantId: string | null;
  impersonatedBy: string | null;
  user: { id: string; email: string; name: string | null; emailVerifiedAt: Date | null };
}

/** Looks up a session by raw cookie token; extends it (sliding) at most hourly. */
export async function loadSession(token: string): Promise<LoadedSession | null> {
  const prisma = getPrisma();
  const session = await prisma.session.findUnique({
    where: { tokenHash: hashSessionToken(token) },
    select: {
      id: true,
      userId: true,
      activeTenantId: true,
      impersonatedBy: true,
      expiresAt: true,
      lastSeenAt: true,
      user: { select: { id: true, email: true, name: true, emailVerifiedAt: true } },
    },
  });
  if (!session || session.expiresAt.getTime() <= Date.now()) return null;

  // Impersonation sessions never slide: they end 30 minutes after they start (ADM-1).
  if (Date.now() - session.lastSeenAt.getTime() > TOUCH_INTERVAL_MS && !session.impersonatedBy) {
    await prisma.session.update({
      where: { id: session.id },
      data: { lastSeenAt: new Date(), expiresAt: new Date(Date.now() + SESSION_TTL_MS) },
    });
  }
  const { id, userId, activeTenantId, impersonatedBy, user } = session;
  return { id, userId, activeTenantId, impersonatedBy, user };
}

export async function destroySession(reply: FastifyReply, sessionId: string, options: SessionCookieOptions) {
  await getPrisma().session.deleteMany({ where: { id: sessionId } });
  reply.clearCookie(SESSION_COOKIE, cookieOptions(options, new Date(0)));
}

/** "Log out everywhere", and after password change/reset (keep the current session). */
export async function destroyUserSessions(userId: string, exceptSessionId?: string): Promise<number> {
  const { count } = await getPrisma().session.deleteMany({
    where: { userId, ...(exceptSessionId ? { id: { not: exceptSessionId } } : {}) },
  });
  return count;
}
