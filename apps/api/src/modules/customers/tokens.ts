// Single-use hashed tokens for customer email verification, password reset and guest account
// claims (AUTH.md#end-customers). Tenant-owned rows: a token only works on its own tenant's
// site, because the lookup runs through the tenant-scoped client.
import type { CustomerTokenType, TenantDb } from '@brandloomia/db';
import { hashSessionToken as sha256, newToken } from '../../auth/sessions.js';
import { AppError } from '../../lib/errors.js';

const TTL_MS: Record<CustomerTokenType, number> = {
  email_verification: 24 * 60 * 60 * 1000,
  password_reset: 60 * 60 * 1000,
  account_claim: 24 * 60 * 60 * 1000,
  email_change: 24 * 60 * 60 * 1000,
};

export async function issueCustomerToken(
  db: TenantDb,
  tenantId: string,
  customerId: string,
  type: CustomerTokenType,
  newEmail?: string,
): Promise<string> {
  const token = newToken();
  await db.customerToken.updateMany({ where: { customerId, type, usedAt: null }, data: { usedAt: new Date() } });
  await db.customerToken.create({
    data: {
      tenantId,
      customerId,
      type,
      tokenHash: sha256(token),
      expiresAt: new Date(Date.now() + TTL_MS[type]),
      ...(newEmail ? { newEmail } : {}),
    },
  });
  return token;
}

/** Marks the token used; returns the customer id and the token's type. */
export async function consumeCustomerToken(
  db: TenantDb,
  token: string,
  types: CustomerTokenType[],
): Promise<{ customerId: string; type: CustomerTokenType; newEmail: string | null }> {
  const row = await db.customerToken.findUnique({ where: { tokenHash: sha256(token) } });
  const invalid = new AppError('VALIDATION_FAILED', 'This link is invalid or has expired. Request a new one.');
  if (!row || !types.includes(row.type) || row.usedAt || row.expiresAt.getTime() <= Date.now()) throw invalid;
  const { count } = await db.customerToken.updateMany({ where: { id: row.id, usedAt: null }, data: { usedAt: new Date() } });
  if (count !== 1) throw invalid;
  return { customerId: row.customerId, type: row.type, newEmail: row.newEmail };
}
