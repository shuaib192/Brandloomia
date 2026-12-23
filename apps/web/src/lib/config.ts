// Public host config inlined by next.config.ts. Safe to use in client components.
export const rootDomain = process.env.ROOT_DOMAIN ?? "localhost:3000";

export function siteAddress(slug: string): string {
  return `${slug}.${rootDomain}`;
}
