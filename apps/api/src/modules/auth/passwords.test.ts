import { describe, expect, it } from 'vitest';
import { assertAcceptablePassword, hashPassword, verifyPassword } from './passwords.js';

describe('passwords', () => {
  it('hashes with Argon2id at OWASP minimum cost and verifies', async () => {
    const hash = await hashPassword('correct horse battery');
    expect(hash).toMatch(/^\$argon2id\$v=19\$m=19456,t=2,p=1\$/);
    await expect(verifyPassword(hash, 'correct horse battery')).resolves.toBe(true);
    await expect(verifyPassword(hash, 'wrong')).resolves.toBe(false);
  });

  it('treats a malformed hash as a failed check, not a crash', async () => {
    await expect(verifyPassword('not-a-hash', 'x')).resolves.toBe(false);
  });

  it('blocks common passwords case-insensitively', () => {
    expect(() => assertAcceptablePassword('Password123')).toThrow(/common/);
    expect(() => assertAcceptablePassword('tangerine-orbit-42')).not.toThrow();
  });
});
