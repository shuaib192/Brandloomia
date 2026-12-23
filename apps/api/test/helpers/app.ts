import { getPrisma } from '@brandloomia/db';
import { getPrismaAdmin } from '@brandloomia/db/admin';
import { createTenantFixture, type TenantFixture } from '@brandloomia/db/testing';
import type { FastifyInstance, FastifyReply } from 'fastify';
import { buildApp } from '../../src/app.js';
import { createSession } from '../../src/auth/sessions.js';
import type { ObjectStorage } from '../../src/lib/storage.js';
import type { PaymentGateway } from '../../src/payments/gateway.js';
import type { GatewayProvider } from '../../src/payments/provider.js';

export const ROOT = 'brandloomia.test';
export const DASHBOARD = `app.${ROOT}`;

/** App with a /__test/whoami probe route that reports the resolved context. */
export async function buildTestApp(
  options: { rateLimit?: boolean; storage?: ObjectStorage; gateway?: PaymentGateway; payments?: GatewayProvider } = {},
): Promise<FastifyInstance> {
  const app = await buildApp({
    logLevel: 'silent',
    rootDomain: ROOT,
    rateLimit: options.rateLimit ?? false,
    storage: options.storage ?? null,
    gateway: options.gateway ?? null,
    ...(options.payments ? { payments: options.payments } : {}),
  });
  app.get('/__test/whoami', async (request) => ({
    host: request.hostInfo,
    tenantId: request.tenant?.id ?? null,
    userId: request.session?.userId ?? null,
    role: request.membership?.role ?? null,
  }));
  return app;
}

export async function tenant(slug: string): Promise<TenantFixture> {
  return createTenantFixture(getPrismaAdmin(), { slug, rootDomain: ROOT });
}

let userCounter = 0;
export async function user(): Promise<{ id: string; email: string }> {
  userCounter += 1;
  return getPrisma().user.create({
    data: { email: `user${userCounter}-${Date.now()}@example.test` },
    select: { id: true, email: true },
  });
}

export async function member(userId: string, tenantId: string, role: 'owner' | 'staff', permissions: string[] = []) {
  await getPrisma().tenantMember.create({ data: { userId, tenantId, role, permissions } });
}

/** Creates a real session row and returns the Cookie header value for it. */
export async function sessionCookie(userId: string, activeTenantId?: string): Promise<string> {
  let cookie = '';
  const reply = {
    setCookie(name: string, value: string) {
      cookie = `${name}=${value}`;
      return reply;
    },
  } as unknown as FastifyReply;
  await createSession(reply, { userId, ...(activeTenantId ? { activeTenantId } : {}) }, { secure: false });
  return cookie;
}
