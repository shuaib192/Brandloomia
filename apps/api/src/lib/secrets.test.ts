import { randomBytes } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { decryptSecret, encryptSecret, parseEncryptionKey } from './secrets.js';

describe('secrets at rest (AES-256-GCM, PAYMENTS.md rule 5)', () => {
  const key = randomBytes(32);

  it('round-trips, with a fresh IV each time', () => {
    const a = encryptSecret(key, 'sk_test_abc');
    expect(a).toMatch(/^v1\./);
    expect(a).not.toContain('sk_test_abc');
    expect(encryptSecret(key, 'sk_test_abc')).not.toBe(a);
    expect(decryptSecret(key, a)).toBe('sk_test_abc');
  });

  it('rejects another key and tampered values', () => {
    const stored = encryptSecret(key, 'sk_test_abc');
    expect(() => decryptSecret(randomBytes(32), stored)).toThrow();
    const parts = stored.split('.');
    parts[3] = Buffer.from('sk_test_xyz').toString('base64url');
    expect(() => decryptSecret(key, parts.join('.'))).toThrow();
    expect(() => decryptSecret(key, 'plain')).toThrow();
  });

  it('accepts only a 32-byte base64 key', () => {
    expect(parseEncryptionKey(key.toString('base64'))).toEqual(key);
    expect(parseEncryptionKey(undefined)).toBeNull();
    expect(parseEncryptionKey('change-me-32-random-bytes-base64')).toBeNull();
    expect(parseEncryptionKey(randomBytes(16).toString('base64'))).toBeNull();
  });
});
