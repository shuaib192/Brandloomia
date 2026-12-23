// Shop setup in the dashboard: catalog (SHOP-1/2), shipping (SHOP-6) and the payout account
// (SHOP-9). Dashboard host only. Any member can read the catalog; changing it needs
// `products.manage` plus the plan's `ecommerce` feature. Payout details are owner-only and
// blocked while an admin is impersonating (AUTH.md).
import {
  BankAccountInput,
  BankList,
  CreateProductCategoryInput,
  CreateProductInput,
  CreateShippingMethodInput,
  CreateShippingZoneInput,
  CreateVariantInput,
  ErrorResponse,
  PayoutAccountResponse,
  ProductCategoryList,
  ProductCategoryResponse,
  ProductList,
  ProductListQuery,
  ProductResponse,
  ReorderInput,
  ResolvedBankAccount,
  ShippingZoneList,
  ShippingZoneResponse,
  UpdateProductCategoryInput,
  UpdateProductInput,
  UpdateShippingMethodInput,
  UpdateShippingZoneInput,
  UpdateVariantInput,
} from '@brandloomia/shared';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { serviceContext } from '../../lib/context.js';
import { forbidImpersonation, requireDashboardHost, requireFeature, requireMember, requireOwner, requirePermission } from '../../plugins/guards.js';
import { API_TAGS } from '../../plugins/openapi.js';
import * as categories from './categories-service.js';
import * as payouts from './payout-service.js';
import * as products from './products-service.js';
import * as shipping from './shipping-service.js';

const tags = [API_TAGS.shop];
const NoContent = z.null().describe('No content');
const errors = { 400: ErrorResponse, 401: ErrorResponse, 403: ErrorResponse, 404: ErrorResponse, 409: ErrorResponse, 422: ErrorResponse, 429: ErrorResponse };
const read = [requireMember];
const manage = [requirePermission('products.manage'), requireFeature('ecommerce')];
const owner = [requireOwner];
const ownerWrite = [requireOwner, forbidImpersonation];

const Id = z.object({ id: z.uuid() });
const ProductVariant = z.object({ id: z.uuid(), variantId: z.uuid() });
const ZoneMethod = z.object({ id: z.uuid(), methodId: z.uuid() });
const CategoryOrder = ReorderInput.extend({ parentId: z.uuid().nullable().default(null) }).meta({ id: 'ReorderProductCategoriesInput' });

export const shopRoutes: FastifyPluginAsyncZod = async (app) => {
  app.addHook('preHandler', requireDashboardHost);

  // ─── Categories (SHOP-1) ─────────────────────────────────────────────────
  app.get(
    '/product-categories',
    { preHandler: read, schema: { tags, summary: 'Product categories', description: 'Each top-level category followed by its subcategories.', response: { 200: ProductCategoryList, ...errors } } },
    async (request) => ({ items: await categories.listCategories(serviceContext(request)) }),
  );
  app.post(
    '/product-categories',
    {
      preHandler: manage,
      schema: {
        tags,
        summary: 'Create a product category',
        description: 'With `parentId` it is a subcategory (one level deep). Checks the `categories` or `subcategories` plan limit.',
        body: CreateProductCategoryInput,
        response: { 201: ProductCategoryResponse, ...errors },
      },
    },
    async (request, reply) => reply.code(201).send(await categories.createCategory(serviceContext(request), request.body)),
  );
  app.put(
    '/product-categories/order',
    {
      preHandler: manage,
      schema: { tags, summary: 'Reorder categories at one level', description: 'Every category with this `parentId` (null = top level) once, in the new order.', body: CategoryOrder, response: { 200: ProductCategoryList, ...errors } },
    },
    async (request) => ({ items: await categories.reorderCategories(serviceContext(request), request.body.parentId, request.body.ids) }),
  );
  app.get(
    '/product-categories/:id',
    { preHandler: read, schema: { tags, summary: 'Get a product category', params: Id, response: { 200: ProductCategoryResponse, ...errors } } },
    async (request) => categories.getCategory(serviceContext(request), request.params.id),
  );
  app.patch(
    '/product-categories/:id',
    { preHandler: manage, schema: { tags, summary: 'Update a product category', params: Id, body: UpdateProductCategoryInput, response: { 200: ProductCategoryResponse, ...errors } } },
    async (request) => categories.updateCategory(serviceContext(request), request.params.id, request.body),
  );
  app.delete(
    '/product-categories/:id',
    {
      preHandler: manage,
      schema: { tags, summary: 'Delete a product category', description: 'Its products stay, uncategorised. 422 while it has subcategories.', params: Id, response: { 204: NoContent, ...errors } },
    },
    async (request, reply) => {
      await categories.deleteCategory(serviceContext(request), request.params.id);
      return reply.code(204).send(null);
    },
  );

  // ─── Products and variants (SHOP-2) ──────────────────────────────────────
  app.get(
    '/products',
    { preHandler: read, schema: { tags, summary: 'Products, newest first', querystring: ProductListQuery, response: { 200: ProductList, ...errors } } },
    async (request) => products.listProducts(serviceContext(request), request.query),
  );
  app.post(
    '/products',
    {
      preHandler: manage,
      schema: {
        tags,
        summary: 'Create a product',
        description: 'Draft by default; `active` shows it on the storefront. Checks the `products` limit (draft and active count). Prices in minor units, in the store currency. 409 on a taken SKU or slug.',
        body: CreateProductInput,
        response: { 201: ProductResponse, ...errors },
      },
    },
    async (request, reply) => reply.code(201).send(await products.createProduct(serviceContext(request), request.body)),
  );
  app.get(
    '/products/:id',
    { preHandler: read, schema: { tags, summary: 'Get a product with its variants', params: Id, response: { 200: ProductResponse, ...errors } } },
    async (request) => products.getProduct(serviceContext(request), request.params.id),
  );
  app.patch(
    '/products/:id',
    {
      preHandler: manage,
      schema: {
        tags,
        summary: 'Update a product',
        description: 'Changes show on the storefront at once (products have no draft copy). `imageIds` replaces the gallery. Moving from `archived` checks the `products` limit.',
        params: Id,
        body: UpdateProductInput,
        response: { 200: ProductResponse, ...errors },
      },
    },
    async (request) => products.updateProduct(serviceContext(request), request.params.id, request.body),
  );
  app.delete(
    '/products/:id',
    {
      preHandler: manage,
      schema: { tags, summary: 'Delete a product', description: 'Soft delete: past orders keep their copy; it leaves every cart.', params: Id, response: { 204: NoContent, ...errors } },
    },
    async (request, reply) => {
      await products.deleteProduct(serviceContext(request), request.params.id);
      return reply.code(204).send(null);
    },
  );
  app.post(
    '/products/:id/variants',
    {
      preHandler: manage,
      schema: {
        tags,
        summary: 'Add a variant',
        description: 'Once a product has active variants, customers must pick one and stock is counted per variant.',
        params: Id,
        body: CreateVariantInput,
        response: { 201: ProductResponse, ...errors },
      },
    },
    async (request, reply) => reply.code(201).send(await products.createVariant(serviceContext(request), request.params.id, request.body)),
  );
  app.patch(
    '/products/:id/variants/:variantId',
    { preHandler: manage, schema: { tags, summary: 'Update a variant', params: ProductVariant, body: UpdateVariantInput, response: { 200: ProductResponse, ...errors } } },
    async (request) => products.updateVariant(serviceContext(request), request.params.id, request.params.variantId, request.body),
  );
  app.delete(
    '/products/:id/variants/:variantId',
    { preHandler: manage, schema: { tags, summary: 'Delete a variant', params: ProductVariant, response: { 200: ProductResponse, ...errors } } },
    async (request) => products.deleteVariant(serviceContext(request), request.params.id, request.params.variantId),
  );

  // ─── Shipping (SHOP-6) ───────────────────────────────────────────────────
  app.get(
    '/shipping-zones',
    { preHandler: read, schema: { tags, summary: 'Shipping zones with their methods', response: { 200: ShippingZoneList, ...errors } } },
    async (request) => ({ items: await shipping.listZones(serviceContext(request)) }),
  );
  app.post(
    '/shipping-zones',
    {
      preHandler: manage,
      schema: {
        tags,
        summary: 'Create a shipping zone',
        description: 'Countries (ISO codes; empty = everywhere) and optional states within them. At checkout the customer sees the methods of every zone covering the address.',
        body: CreateShippingZoneInput,
        response: { 201: ShippingZoneResponse, ...errors },
      },
    },
    async (request, reply) => reply.code(201).send(await shipping.createZone(serviceContext(request), request.body)),
  );
  app.put(
    '/shipping-zones/order',
    { preHandler: manage, schema: { tags, summary: 'Reorder shipping zones', body: ReorderInput, response: { 200: ShippingZoneList, ...errors } } },
    async (request) => ({ items: await shipping.reorderZones(serviceContext(request), request.body.ids) }),
  );
  app.patch(
    '/shipping-zones/:id',
    { preHandler: manage, schema: { tags, summary: 'Update a shipping zone', params: Id, body: UpdateShippingZoneInput, response: { 200: ShippingZoneResponse, ...errors } } },
    async (request) => shipping.updateZone(serviceContext(request), request.params.id, request.body),
  );
  app.delete(
    '/shipping-zones/:id',
    { preHandler: manage, schema: { tags, summary: 'Delete a shipping zone and its methods', params: Id, response: { 204: NoContent, ...errors } } },
    async (request, reply) => {
      await shipping.deleteZone(serviceContext(request), request.params.id);
      return reply.code(204).send(null);
    },
  );
  app.post(
    '/shipping-zones/:id/methods',
    {
      preHandler: manage,
      schema: {
        tags,
        summary: 'Add a shipping method to a zone',
        description: '`flat`: priceMinor. `free`: nothing. `free_over`: free when the subtotal reaches freeOverMinor, else priceMinor.',
        params: Id,
        body: CreateShippingMethodInput,
        response: { 201: ShippingZoneResponse, ...errors },
      },
    },
    async (request, reply) => reply.code(201).send(await shipping.createMethod(serviceContext(request), request.params.id, request.body)),
  );
  app.patch(
    '/shipping-zones/:id/methods/:methodId',
    { preHandler: manage, schema: { tags, summary: 'Update a shipping method', params: ZoneMethod, body: UpdateShippingMethodInput, response: { 200: ShippingZoneResponse, ...errors } } },
    async (request) => shipping.updateMethod(serviceContext(request), request.params.id, request.params.methodId, request.body),
  );
  app.delete(
    '/shipping-zones/:id/methods/:methodId',
    { preHandler: manage, schema: { tags, summary: 'Delete a shipping method', params: ZoneMethod, response: { 200: ShippingZoneResponse, ...errors } } },
    async (request) => shipping.deleteMethod(serviceContext(request), request.params.id, request.params.methodId),
  );

  // ─── Payout account (SHOP-9) ─────────────────────────────────────────────
  app.get(
    '/payout-account',
    {
      preHandler: owner,
      schema: { tags, summary: 'Settlement bank account (SHOP-9)', description: 'Account number shown as its last 4 digits only. `canAcceptPayments` is false until it is verified.', response: { 200: PayoutAccountResponse, ...errors } },
    },
    async (request) => payouts.getPayoutAccount(serviceContext(request)),
  );
  app.get(
    '/payout-account/banks',
    { preHandler: owner, schema: { tags, summary: 'Banks the store can settle to', response: { 200: BankList, ...errors, 503: ErrorResponse } } },
    async (request) => payouts.listBanks(serviceContext(request), await app.payments.get(request.log)),
  );
  app.post(
    '/payout-account/resolve',
    {
      preHandler: ownerWrite,
      schema: {
        tags,
        summary: 'Look up the account holder name',
        description: 'Show it to the owner to confirm before saving. 400 if the bank has no such account.',
        body: BankAccountInput,
        response: { 200: ResolvedBankAccount, ...errors, 503: ErrorResponse },
      },
    },
    async (request) => payouts.resolveAccount(serviceContext(request), await app.payments.get(request.log), request.body),
  );
  app.put(
    '/payout-account',
    {
      preHandler: ownerWrite,
      schema: {
        tags,
        summary: 'Set the settlement bank account',
        description:
          'Resolves the account with Paystack and creates (or updates) the store\'s Paystack subaccount. Customers then pay through Paystack, which settles the store\'s share to this account (ADR-0007). Audited.',
        body: BankAccountInput,
        response: { 200: PayoutAccountResponse, ...errors, 503: ErrorResponse },
      },
    },
    async (request) => payouts.setPayoutAccount(serviceContext(request), await app.payments.get(request.log), request.body),
  );
};
