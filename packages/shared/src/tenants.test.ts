import { describe, expect, it } from 'vitest';
import { TenantSlug } from './tenants.js';

describe('TenantSlug (TEN-1)', () => {
  it.each(['ada-bakery', 'abc', 'a1b', 'x'.repeat(40), 'Ada-Bakery'])('accepts %s', (slug) => {
    expect(TenantSlug.safeParse(slug).success).toBe(true);
  });
  it('lower-cases', () => {
    expect(TenantSlug.parse('Ada-Bakery')).toBe('ada-bakery');
  });
  it.each(['ab', 'x'.repeat(41), '-ada', 'ada-', 'ada--bakery', 'ada_bakery', 'ada.bakery', 'admin', 'www', 'paystack', 'brandloomia'])(
    'rejects %s',
    (slug) => {
      expect(TenantSlug.safeParse(slug).success).toBe(false);
    },
  );
});
