// Argon2id password hashing (AUTH.md#passwords, TECH-STACK.md).
import { hash, verify } from '@node-rs/argon2';
import { AppError } from '../../lib/errors.js';

// Argon2id is the library default (asserted in passwords.test.ts: hashes start with $argon2id$).
// OWASP Password Storage Cheat Sheet minimum for Argon2id: m=19 MiB, t=2, p=1.
const OPTIONS = { memoryCost: 19_456, timeCost: 2, parallelism: 1 } as const;

// Small built-in blocklist of the most common passwords (8+ chars, since shorter ones fail length anyway).
const COMMON_PASSWORDS = new Set([
  'password', 'password1', 'password12', 'password123', 'passw0rd', 'p@ssw0rd', 'p@ssword', '12345678',
  '123456789', '1234567890', '0123456789', '11111111', '00000000', '12341234', '87654321', '11223344',
  'qwertyui', 'qwertyuiop', 'qwerty12', 'qwerty123', '1q2w3e4r', '1qaz2wsx', 'zaq12wsx', 'asdfghjk',
  'asdf1234', 'abc12345', 'abcd1234', 'iloveyou', 'sunshine', 'princess', 'football', 'baseball',
  'welcome1', 'welcome123', 'admin123', 'administrator', 'letmein1', 'trustno1', 'superman', 'starwars',
  'dragon12', 'monkey12', 'master12', 'shadow12', 'computer', 'whatever', 'internet', 'samsung1',
  'nigeria1', 'nigeria123', 'lagos123', 'abuja123', 'jesus123', 'godisgood', 'blessing', 'changeme',
  'brandloomia', 'brandloomia1', 'brandloomia123',
]);

export function assertAcceptablePassword(password: string, field = 'password'): void {
  if (COMMON_PASSWORDS.has(password.toLowerCase())) {
    throw new AppError('VALIDATION_FAILED', 'Choose a less common password', {
      fieldErrors: { [field]: ['This password is too common. Choose something harder to guess.'] },
    });
  }
}

export function hashPassword(password: string): Promise<string> {
  return hash(password, OPTIONS);
}

export async function verifyPassword(passwordHash: string, password: string): Promise<boolean> {
  try {
    return await verify(passwordHash, password);
  } catch {
    return false;
  }
}

// Verifying against a real hash when the account doesn't exist keeps login timing uniform,
// so response time doesn't reveal which emails have accounts.
let dummyHash: Promise<string> | undefined;
export async function burnPasswordCheck(password: string): Promise<void> {
  dummyHash ??= hashPassword('brandloomia-timing-equaliser');
  await verifyPassword(await dummyHash, password);
}
