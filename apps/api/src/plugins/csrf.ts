// CSRF: SameSite=Lax cookies + an Origin/Host match on state-changing requests that carry
// a cookie (docs/architecture/AUTH.md#sessions). Webhooks are signed and cookie-less.
import type { FastifyInstance } from 'fastify';
import { AppError } from '../lib/errors.js';
import { normalizeHost } from '../lib/hosts.js';

function parseOriginHost(origin: string | undefined): string | null {
  if (!origin) return null;
  try {
    return normalizeHost(new URL(origin).host);
  } catch {
    return null;
  }
}

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);
const EXEMPT_PREFIXES = ['/webhooks/', '/internal/'];

export function csrfProtection(app: FastifyInstance): void {
  app.addHook('onRequest', async (request) => {
    if (SAFE_METHODS.has(request.method)) return;
    if (!request.headers.cookie) return; // no ambient credentials to abuse
    if (EXEMPT_PREFIXES.some((p) => request.url.startsWith(p))) return;

    const originHost = parseOriginHost(request.headers.origin);
    if (!originHost || originHost !== normalizeHost(request.host)) {
      throw new AppError('FORBIDDEN', 'Cross-origin request blocked');
    }
  });
}
