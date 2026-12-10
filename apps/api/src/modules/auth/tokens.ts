// Single-use, hashed, expiring tokens for email verification, password reset, email change
// and the impersonation handoff (AUTH.md).
import { getPrisma, type UserTokenType } from '@brandloomia/db';
import { newToken, hashSessionToken as sha256 } from '../../auth/sessions.js';
import { AppError } from '../../lib/errors.js';

const TTL_MS: Record<UserTokenType, number> = {
  email_verification: 24 * 60 * 60 * 1000,
  password_reset: 60 * 60 * 1000,
  // ADM-1: the admin's browser follows the link immediately; it's useless after 2 minutes.
  impersonation: 2 * 60 * 1000,
  email_change: 24 * 60 * 60 * 1000,
};

export interface TokenExtras {
  impersonatedBy?: string;
  activeTenantId?: string;
  newEmail?: string;
}

/** Creates a token (invalidating older unused ones of the same type). Returns the raw token. */
export async function issueToken(
  userId: string,
  type: UserTokenType,
  extras: TokenExtras = {},
): Promise<{ token: string; expiresAt: Date }> {
  const token = newToken();
  const expiresAt = new Date(Date.now() + TTL_MS[type]);
  const prisma = getPrisma();
  await prisma.$transaction([
    prisma.userToken.updateMany({ where: { userId, type, usedAt: null }, data: { usedAt: new Date() } }),
    prisma.userToken.create({ data: { userId, type, tokenHash: sha256(token), expiresAt, ...extras } }),
  ]);
  return { token, expiresAt };
}

export interface ConsumedToken {
  userId: string;
  impersonatedBy: string | null;
  activeTenantId: string | null;
  newEmail: string | null;
}

/** Marks the token used and returns it. Throws if invalid, used or expired. */
export async function consumeToken(token: string, type: UserTokenType): Promise<ConsumedToken> {
  const prisma = getPrisma();
  const row = await prisma.userToken.findUnique({ where: { tokenHash: sha256(token) } });
  const invalid = new AppError('VALIDATION_FAILED', 'This link is invalid or has expired. Request a new one.');
  if (!row || row.type !== type || row.usedAt || row.expiresAt.getTime() <= Date.now()) throw invalid;

  // Atomic single use: only one concurrent request can flip usedAt.
  const { count } = await prisma.userToken.updateMany({
    where: { id: row.id, usedAt: null },
    data: { usedAt: new Date() },
  });
  if (count !== 1) throw invalid;
  return { userId: row.userId, impersonatedBy: row.impersonatedBy, activeTenantId: row.activeTenantId, newEmail: row.newEmail };
}
