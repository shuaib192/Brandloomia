// Which Paystack key the platform uses (ADM-3, PAYMENTS.md): the one an admin saved
// (PlatformSetting, encrypted) wins over PAYSTACK_SECRET_KEY from env. With neither,
// payments are off and billing/webhooks answer 503.
import { getPrisma } from '@brandloomia/db';
import { PAYSTACK_SECRET_SETTING } from '@brandloomia/shared';
import type { FastifyBaseLogger } from 'fastify';
import { decryptSecret } from '../lib/secrets.js';
import type { PaymentGateway } from './gateway.js';

// Admin edits apply at once on the instance that made them; other instances within this.
const CACHE_TTL_MS = 60_000;

export interface GatewayProvider {
  /** The gateway for the current key, or null when payments are off. */
  get(log?: FastifyBaseLogger): Promise<PaymentGateway | null>;
  /** Drop the cached gateway (after an admin changes the key). */
  invalidate(): void;
  /** Null when ENCRYPTION_KEY is missing: keys can't be stored or read from settings. */
  readonly encryptionKey: Buffer | null;
  /** PAYSTACK_SECRET_KEY, the fallback when no admin key is saved. */
  readonly envSecretKey: string | null;
}

export interface GatewayProviderOptions {
  envSecretKey: string | null;
  encryptionKey: Buffer | null;
  create: (secretKey: string) => PaymentGateway;
}

/** The admin-saved key, decrypted; null when none is saved. Throws if it can't be decrypted. */
export async function readAdminSecretKey(encryptionKey: Buffer | null): Promise<{ secretKey: string; updatedAt: Date } | null> {
  const row = await getPrisma().platformSetting.findUnique({
    where: { key: PAYSTACK_SECRET_SETTING },
    select: { valueEncrypted: true, updatedAt: true },
  });
  if (!row?.valueEncrypted) return null;
  if (!encryptionKey) throw new Error('A Paystack key is saved but ENCRYPTION_KEY is not set');
  return { secretKey: decryptSecret(encryptionKey, row.valueEncrypted), updatedAt: row.updatedAt };
}

export function createGatewayProvider(options: GatewayProviderOptions): GatewayProvider {
  let cached: { gateway: PaymentGateway | null; expiresAt: number } | null = null;

  async function resolve(log?: FastifyBaseLogger): Promise<PaymentGateway | null> {
    let secretKey = options.envSecretKey;
    try {
      const saved = await readAdminSecretKey(options.encryptionKey);
      if (saved) secretKey = saved.secretKey;
    } catch (err) {
      // Fail closed: a saved key we can't read must not silently fall back to another account.
      log?.error({ err }, 'cannot read the saved Paystack key; payments are off');
      return null;
    }
    return secretKey ? options.create(secretKey) : null;
  }

  return {
    encryptionKey: options.encryptionKey,
    envSecretKey: options.envSecretKey,
    async get(log) {
      if (cached && cached.expiresAt > Date.now()) return cached.gateway;
      const gateway = await resolve(log);
      cached = { gateway, expiresAt: Date.now() + CACHE_TTL_MS };
      return gateway;
    },
    invalidate() {
      cached = null;
    },
  };
}

/** Tests: always this gateway, whatever is saved. */
export function fixedGatewayProvider(gateway: PaymentGateway | null, encryptionKey: Buffer | null = null): GatewayProvider {
  return { encryptionKey, envSecretKey: null, get: async () => gateway, invalidate: () => undefined };
}
