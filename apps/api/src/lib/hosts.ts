// Host classification — docs/architecture/MULTI-TENANCY.md#1-resolving-the-tenant

export type HostInfo =
  | { kind: 'platform'; app: 'marketing' | 'dashboard' | 'admin' | 'hooks' }
  | { kind: 'tenant-subdomain'; host: string; slug: string }
  | { kind: 'custom-domain'; host: string };

/** Lower-cases and strips the port: "Ada.Brandloomia.com:443" → "ada.brandloomia.com". */
export function normalizeHost(raw: string): string {
  const host = raw.trim().toLowerCase();
  if (host.startsWith('[')) return host.slice(0, host.indexOf(']') + 1); // IPv6 literal
  return host.split(':')[0] ?? '';
}

export function classifyHost(rawHost: string, rootDomain: string): HostInfo {
  const host = normalizeHost(rawHost);
  const root = normalizeHost(rootDomain);

  if (host === root || host === `www.${root}` || host === '' || host === '127.0.0.1') {
    return { kind: 'platform', app: 'marketing' };
  }
  if (host === `app.${root}`) return { kind: 'platform', app: 'dashboard' };
  if (host === `admin.${root}`) return { kind: 'platform', app: 'admin' };
  if (host === `api-hooks.${root}`) return { kind: 'platform', app: 'hooks' };

  if (host.endsWith(`.${root}`)) {
    const slug = host.slice(0, -(root.length + 1));
    if (!slug.includes('.')) return { kind: 'tenant-subdomain', host, slug };
  }
  return { kind: 'custom-domain', host };
}
