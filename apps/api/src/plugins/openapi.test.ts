import type { FastifyInstance } from 'fastify';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../app.js';
import { apiDocsEnabled, loadEnv } from '../config.js';
import { API_TAGS } from './openapi.js';

const TEST_KEY = Buffer.alloc(32, 7).toString('base64');

interface OpenApiDoc {
  paths: Record<string, Record<string, { tags?: string[]; responses: Record<string, unknown> }>>;
  components: { schemas: Record<string, unknown> };
  tags: { name: string }[];
}

const internalRoutes: FastifyPluginAsyncZod = async (app) => {
  app.get(
    '/internal/test-only',
    { schema: { tags: [API_TAGS.internal], response: { 200: z.object({ ok: z.boolean() }) } } },
    async () => ({ ok: true }),
  );
};

describe('OpenAPI docs', () => {
  let app: FastifyInstance;
  let spec: OpenApiDoc;

  beforeAll(async () => {
    app = await buildApp({ logLevel: 'silent', docs: true });
    await app.register(internalRoutes);
    const res = await app.inject({ method: 'GET', url: '/docs/json' });
    expect(res.statusCode).toBe(200);
    spec = res.json<OpenApiDoc>();
  });
  afterAll(() => app.close());

  it('serves Swagger UI at /docs', async () => {
    const res = await app.inject({ method: 'GET', url: '/docs/' });
    expect(res.statusCode).toBe(200);
    expect(res.headers['content-type']).toContain('text/html');
  });

  it('documents GET /health with its tag, success and error responses', () => {
    const op = spec.paths['/health']?.get;
    expect(op?.tags).toEqual(['system']);
    expect(op?.responses['200']).toBeDefined();
    expect(JSON.stringify(op?.responses['500'])).toContain('#/components/schemas/ErrorResponse');
  });

  it('publishes the shared error shape as a component', () => {
    expect(spec.components.schemas).toHaveProperty('ErrorResponse');
    expect(spec.components.schemas).toHaveProperty('HealthResponse');
  });

  it('declares the public tags and hides /internal/* routes', () => {
    expect(spec.tags.map((t) => t.name)).toEqual(['system', 'auth', 'tenants', 'staff', 'customers', 'admin', 'billing', 'site', 'media', 'webhooks', 'content', 'marketing', 'shop', 'orders', 'storefront']);
    expect(Object.keys(spec.paths).some((p) => p.startsWith('/internal'))).toBe(false);
  });

  it('still serves hidden internal routes', async () => {
    const res = await app.inject({ method: 'GET', url: '/internal/test-only' });
    expect(res.json()).toEqual({ ok: true });
  });
});

describe('OpenAPI docs gating', () => {
  it('serves no docs when disabled', async () => {
    const app = await buildApp({ logLevel: 'silent', docs: false });
    const res = await app.inject({ method: 'GET', url: '/docs/json' });
    expect(res.statusCode).toBe(404);
    await app.close();
  });

  it.each([
    [{ APP_ENV: 'development' }, true],
    [{ APP_ENV: 'staging', NODE_ENV: 'production' }, true],
    [{ APP_ENV: 'production', NODE_ENV: 'production' }, false],
    [{ NODE_ENV: 'production' }, false], // APP_ENV unset in prod → fail closed
    [{ NODE_ENV: 'development' }, true],
  ])('apiDocsEnabled(%o) → %s', (env, expected) => {
    expect(apiDocsEnabled(loadEnv({ ...env, ENCRYPTION_KEY: TEST_KEY }))).toBe(expected);
  });

  it('refuses to start outside development without a valid ENCRYPTION_KEY', () => {
    expect(() => loadEnv({ APP_ENV: 'staging', NODE_ENV: 'production' })).toThrow(/ENCRYPTION_KEY/);
    expect(() => loadEnv({ APP_ENV: 'production', NODE_ENV: 'production', ENCRYPTION_KEY: 'change-me-32-random-bytes-base64' })).toThrow(/ENCRYPTION_KEY/);
    expect(() => loadEnv({ APP_ENV: 'development' })).not.toThrow();
  });
});
