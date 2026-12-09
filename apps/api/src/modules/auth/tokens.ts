// Single-use, hashed, expiring tokens for email verification and password reset (AUTH.md).
import { randomBytes } from 'node:crypto';
import { getPrisma, type UserTokenType } from '@brandloomia/db';
import { hashSessionToken as sha256 } from '../../auth/sessions.js';
import { AppError } from '../../lib/errors.js';

const TTL_MS: Record<UserTokenType, number> = {
  email_verification: 24 * 60 * 60 * 1000,
  password_reset: 60 * 60 * 1000,
};

/** Creates a token (invalidating older unused ones of the same type). Returns the raw token. */
export async function issueToken(userId: string, type: UserTokenType): Promise<string> {
  const token = randomBytes(32).toString('base64url');
  const prisma = getPrisma();
  await prisma.$transaction([
    prisma.userToken.updateMany({ where: { userId, type, usedAt: null }, data: { usedAt: new Date() } }),
    prisma.userToken.create({
      data: { userId, type, tokenHash: sha256(token), expiresAt: new Date(Date.now() + TTL_MS[type]) },
    }),
  ]);
  return token;
}

/** Marks the token used and returns its user id. Throws if invalid, used or expired. */
export async function consumeToken(token: string, type: UserTokenType): Promise<string> {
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
  return row.userId;
}
