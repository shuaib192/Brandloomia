import { describe, expect, it } from 'vitest';
import { classifyHost, normalizeHost } from './hosts.js';

describe('classifyHost', () => {
  const root = 'brandloomia.com';
  it.each([
    ['brandloomia.com', { kind: 'platform', app: 'marketing' }],
    ['www.brandloomia.com', { kind: 'platform', app: 'marketing' }],
    ['APP.Brandloomia.com:443', { kind: 'platform', app: 'dashboard' }],
    ['admin.brandloomia.com', { kind: 'platform', app: 'admin' }],
    ['api-hooks.brandloomia.com', { kind: 'platform', app: 'hooks' }],
    ['ada-bakery.brandloomia.com', { kind: 'tenant-subdomain', host: 'ada-bakery.brandloomia.com', slug: 'ada-bakery' }],
    ['a.b.brandloomia.com', { kind: 'custom-domain', host: 'a.b.brandloomia.com' }],
    ['adabakery.com', { kind: 'custom-domain', host: 'adabakery.com' }],
    ['evilbrandloomia.com', { kind: 'custom-domain', host: 'evilbrandloomia.com' }],
  ])('%s', (host, expected) => {
    expect(classifyHost(host, root)).toEqual(expected);
  });

  it('works with a dev root domain that has a port', () => {
    expect(classifyHost('demo-shop.localhost:3000', 'localhost:3000')).toEqual({
      kind: 'tenant-subdomain',
      host: 'demo-shop.localhost',
      slug: 'demo-shop',
    });
  });

  it('normalizes case and ports', () => {
    expect(normalizeHost(' Ada.Brandloomia.COM:8443 ')).toBe('ada.brandloomia.com');
  });
});
