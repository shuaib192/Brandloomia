// End-customer sessions on tenant sites (AUTH-8). Host-only `bl_cust` cookie, so a customer
// of one tenant is never sent to another tenant's host; rows are tenant-owned (RLS), so the
// lookup only ever sees the current host's tenant. 30 days, sliding. AUTH.md#sessions
import type { TenantDb } from '@brandloomia/db';
import type { FastifyReply } from 'fastify';
import { cookieOptions, hashSessionToken, newToken, type SessionCookieOptions } from './sessions.js';

export const CUSTOMER_COOKIE = 'bl_cust';
const CUSTOMER_SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const TOUCH_INTERVAL_MS = 60 * 60 * 1000;

export interface LoadedCustomer {
  sessionId: string;
  id: string;
  email: string;
  name: string | null;
}

export async function createCustomerSession(
  db: TenantDb,
  reply: FastifyReply,
  input: { tenantId: string; customerId: string; userAgent?: string; ip?: string },
  options: SessionCookieOptions,
): Promise<void> {
  const token = newToken();
  const expiresAt = new Date(Date.now() + CUSTOMER_SESSION_TTL_MS);
  await db.customerSession.create({ data: { ...input, tokenHash: hashSessionToken(token), expiresAt } });
  reply.setCookie(CUSTOMER_COOKIE, token, cookieOptions(options, expiresAt));
}

export async function loadCustomerSession(db: TenantDb, token: string): Promise<LoadedCustomer | null> {
  const session = await db.customerSession.findUnique({
    where: { tokenHash: hashSessionToken(token) },
    select: {
      id: true,
      expiresAt: true,
      lastSeenAt: true,
      customer: { select: { id: true, email: true, name: true, deletedAt: true } },
    },
  });
  if (!session || session.expiresAt.getTime() <= Date.now() || session.customer.deletedAt) return null;

  if (Date.now() - session.lastSeenAt.getTime() > TOUCH_INTERVAL_MS) {
    await db.customerSession.update({
      where: { id: session.id },
      data: { lastSeenAt: new Date(), expiresAt: new Date(Date.now() + CUSTOMER_SESSION_TTL_MS) },
    });
  }
  const { id, email, name } = session.customer;
  return { sessionId: session.id, id, email, name };
}

export async function destroyCustomerSession(
  db: TenantDb,
  reply: FastifyReply,
  sessionId: string,
  options: SessionCookieOptions,
): Promise<void> {
  await db.customerSession.deleteMany({ where: { id: sessionId } });
  reply.clearCookie(CUSTOMER_COOKIE, cookieOptions(options, new Date(0)));
}
