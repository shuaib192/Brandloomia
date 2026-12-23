import fastifySwagger from '@fastify/swagger';
import fastifySwaggerUi from '@fastify/swagger-ui';
import type { FastifyInstance } from 'fastify';
import { jsonSchemaTransform, jsonSchemaTransformObject } from 'fastify-type-provider-zod';

/**
 * OpenAPI tags. Every route sets `schema.tags` to one of these.
 * `internal` routes (/internal/*) are always hidden from the docs.
 */
export const API_TAGS = {
  system: 'system',
  auth: 'auth',
  tenants: 'tenants',
  staff: 'staff',
  customers: 'customers',
  admin: 'admin',
  billing: 'billing',
  site: 'site',
  media: 'media',
  content: 'content',
  webhooks: 'webhooks',
  marketing: 'marketing',
  shop: 'shop',
  orders: 'orders',
  storefront: 'storefront',
  internal: 'internal',
} as const;

const PUBLIC_TAGS = [
  { name: API_TAGS.system, description: 'Health and service status' },
  { name: API_TAGS.auth, description: 'Platform users: sign-up, login, sessions, password reset' },
  { name: API_TAGS.tenants, description: 'Tenant onboarding, settings, slugs and domains' },
  { name: API_TAGS.staff, description: 'Tenant staff and invitations (owner only)' },
  { name: API_TAGS.customers, description: 'End-customer accounts on tenant sites' },
  { name: API_TAGS.admin, description: 'Platform admin console: admins, tenants, plans, payment keys, stats, audit log (admin host only)' },
  { name: API_TAGS.billing, description: 'Plans, memberships, invoices and checkout' },
  { name: API_TAGS.site, description: 'Site builder: site, theme, pages, sections, menus, onboarding' },
  { name: API_TAGS.media, description: 'Media library and direct-to-storage uploads' },
  { name: API_TAGS.webhooks, description: 'Signed payment-provider events (Paystack)' },
  { name: API_TAGS.content, description: 'Content collections: blog, portfolio, services, testimonials, team, FAQs' },
  { name: API_TAGS.marketing, description: 'Public settings for the Brandloomia marketing site' },
  { name: API_TAGS.shop, description: 'Shop setup: product categories, products, variants, shipping, payout account' },
  { name: API_TAGS.orders, description: 'Orders and customers in the dashboard' },
  { name: API_TAGS.storefront, description: "A tenant's shop: catalog, cart, checkout, order status (tenant host)" },
];

const INTERNAL_PREFIX = '/internal';

/**
 * Generates the OpenAPI spec from route Zod schemas and serves Swagger UI at /docs
 * (raw spec at /docs/json). Register before any routes. Only call this outside production.
 */
export async function openApiDocs(app: FastifyInstance): Promise<void> {
  await app.register(fastifySwagger, {
    openapi: {
      openapi: '3.1.0',
      info: {
        title: 'Brandloomia API',
        version: process.env.npm_package_version ?? '0.0.0',
        description:
          'Browsers reach these routes through `web` at `/api/*`; the API itself serves them without the `/api` prefix. ' +
          'Errors always use the `ErrorResponse` shape.',
      },
      tags: PUBLIC_TAGS,
    },
    transform: (input) => {
      // Internal routes (TLS ask, site resolve) are never documented.
      if (input.url === INTERNAL_PREFIX || input.url.startsWith(`${INTERNAL_PREFIX}/`)) {
        return { schema: { ...input.schema, hide: true }, url: input.url };
      }
      return jsonSchemaTransform(input);
    },
    transformObject: jsonSchemaTransformObject,
  });

  await app.register(fastifySwaggerUi, { routePrefix: '/docs' });
}
