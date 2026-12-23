// The shop on a tenant's site (SHOP-1/2/3/7): catalog, cart, delivery options, checkout and
// order status. Tenant host only (web's /api/* rewrite forwards the host). The store must be
// open: site published, a current plan with `ecommerce`; otherwise 404 without saying why.
// Cart and checkout are never cached (SITE-BUILDER.md#publishing-and-caching).
import {
  AddCartItemInput,
  CartResponse,
  ContentSlug,
  ErrorResponse,
  ListPage,
  OrderReferenceParams,
  ShippingOptionList,
  ShippingOptionsQuery,
  StorefrontCategoryList,
  StorefrontCheckoutInput,
  StorefrontCheckoutResponse,
  StorefrontOrder,
  StorefrontOrderList,
  StorefrontProduct,
  StorefrontProductList,
  StorefrontProductQuery,
  UpdateCartItemInput,
} from '@brandloomia/shared';
import type { FastifyReply, FastifyRequest } from 'fastify';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { cookieOptions } from '../../auth/sessions.js';
import { serviceContext } from '../../lib/context.js';
import { AppError } from '../../lib/errors.js';
import { forTenant } from '@brandloomia/db';
import { requireCustomer, requireTenantSite } from '../../plugins/guards.js';
import { API_TAGS } from '../../plugins/openapi.js';
import * as cart from './cart-service.js';
import * as catalog from './catalog-service.js';
import * as checkout from './checkout-service.js';

const tags = [API_TAGS.storefront];
const errors = { 400: ErrorResponse, 401: ErrorResponse, 403: ErrorResponse, 404: ErrorResponse, 409: ErrorResponse, 422: ErrorResponse, 429: ErrorResponse };

/** Published site + a current plan with ecommerce. Closed stores 404 like unknown hosts. */
async function requireOpenStore(request: FastifyRequest): Promise<void> {
  await requireTenantSite(request);
  const e = request.entitlement;
  if (!e || e.status === 'none' || !e.features.ecommerce) throw new AppError('NOT_FOUND', 'Not found');
  const site = await forTenant(request.tenant!.id).site.findFirst({ select: { status: true } });
  if (site?.status !== 'published') throw new AppError('NOT_FOUND', 'Not found');
}

const cartToken = (request: FastifyRequest) => request.cookies[cart.CART_COOKIE];
const noStore = (reply: FastifyReply) => reply.header('cache-control', 'no-store');

const ItemParams = z.object({ itemId: z.uuid() });
const SlugParams = z.object({ slug: ContentSlug });

export const storefrontRoutes: FastifyPluginAsyncZod = async (app) => {
  const open = [requireOpenStore];
  const storeUrl = (request: FastifyRequest) => `${request.protocol}://${request.host}`;

  // ─── Catalog ─────────────────────────────────────────────────────────────
  app.get(
    '/storefront/categories',
    { preHandler: open, schema: { tags, summary: 'Product categories (active)', response: { 200: StorefrontCategoryList, ...errors } } },
    async (request) => catalog.listCategories(serviceContext(request), app.storage),
  );
  app.get(
    '/storefront/products',
    {
      preHandler: open,
      schema: {
        tags,
        summary: 'Products on sale, newest first',
        description: '`category`: a category slug (includes its subcategories). Prices are what the customer pays now.',
        querystring: StorefrontProductQuery,
        response: { 200: StorefrontProductList, ...errors },
      },
    },
    async (request) => catalog.listProducts(serviceContext(request), app.storage, request.query),
  );
  app.get(
    '/storefront/products/:slug',
    { preHandler: open, schema: { tags, summary: 'One product with its variants', params: SlugParams, response: { 200: StorefrontProduct, ...errors } } },
    async (request) => catalog.getProduct(serviceContext(request), app.storage, request.params.slug),
  );

  // ─── Cart ────────────────────────────────────────────────────────────────
  app.get(
    '/storefront/cart',
    {
      preHandler: open,
      schema: { tags, summary: 'The cart (bl_cart cookie)', description: 'Re-priced on every read. Lines with a `problem` must be fixed before checkout.', response: { 200: CartResponse, ...errors } },
    },
    async (request, reply) => {
      noStore(reply);
      return cart.getCart(serviceContext(request), app.storage, cartToken(request));
    },
  );
  app.post(
    '/storefront/cart/items',
    {
      preHandler: open,
      schema: {
        tags,
        summary: 'Add to cart',
        description: 'Starts a cart (sets the bl_cart cookie) if there is none. Adds to an existing line for the same product and option. 422 OUT_OF_STOCK if the stock is lower.',
        body: AddCartItemInput,
        response: { 200: CartResponse, ...errors },
      },
    },
    async (request, reply) => {
      noStore(reply);
      const result = await cart.addItem(serviceContext(request), app.storage, cartToken(request), request.body);
      if (result.newToken) reply.setCookie(cart.CART_COOKIE, result.newToken, cookieOptions(app.sessionCookie, new Date(Date.now() + cart.CART_TTL_MS)));
      return result.cart;
    },
  );
  app.patch(
    '/storefront/cart/items/:itemId',
    { preHandler: open, schema: { tags, summary: 'Change a quantity', params: ItemParams, body: UpdateCartItemInput, response: { 200: CartResponse, ...errors } } },
    async (request, reply) => {
      noStore(reply);
      return cart.setQuantity(serviceContext(request), app.storage, cartToken(request), request.params.itemId, request.body.quantity);
    },
  );
  app.delete(
    '/storefront/cart/items/:itemId',
    { preHandler: open, schema: { tags, summary: 'Remove a line', params: ItemParams, response: { 200: CartResponse, ...errors } } },
    async (request, reply) => {
      noStore(reply);
      return cart.removeItem(serviceContext(request), app.storage, cartToken(request), request.params.itemId);
    },
  );

  // ─── Checkout ────────────────────────────────────────────────────────────
  app.get(
    '/storefront/shipping-options',
    { preHandler: open, schema: { tags, summary: 'Delivery options for an address', description: 'Priced for the current cart.', querystring: ShippingOptionsQuery, response: { 200: ShippingOptionList, ...errors } } },
    async (request, reply) => {
      noStore(reply);
      return checkout.shippingOptions(serviceContext(request), app.storage, cartToken(request), request.query.country, request.query.state);
    },
  );
  app.post(
    '/storefront/checkout',
    {
      preHandler: open,
      schema: {
        tags,
        summary: 'Place the order and get the payment page (SHOP-3)',
        description:
          "Re-prices the cart, creates a pending order and returns Paystack's page. The order turns paid only from the verified webhook; poll GET /storefront/orders/:reference on return. 422 STORE_NOT_ACCEPTING_PAYMENTS until the store's payout account is verified; 422 OUT_OF_STOCK with `details.items`.",
        body: StorefrontCheckoutInput,
        response: { 201: StorefrontCheckoutResponse, ...errors, 503: ErrorResponse },
      },
    },
    async (request, reply) => {
      noStore(reply);
      const result = await checkout.checkout(serviceContext(request), { gateway: await app.payments.get(request.log), storage: app.storage, storeUrl: storeUrl(request) }, cartToken(request), request.body);
      return reply.code(201).send(result);
    },
  );
  app.get(
    '/storefront/orders/:reference',
    { preHandler: [requireTenantSite], schema: { tags, summary: 'Order status for the return page', params: OrderReferenceParams, response: { 200: StorefrontOrder, ...errors } } },
    async (request, reply) => {
      noStore(reply);
      return checkout.getOrderByReference(serviceContext(request), request.params.reference);
    },
  );

  // ─── Customer account (SHOP-7) ───────────────────────────────────────────
  app.get(
    '/storefront/account/orders',
    { preHandler: [requireCustomer], schema: { tags, summary: "The logged-in customer's orders", querystring: ListPage, response: { 200: StorefrontOrderList, ...errors } } },
    async (request, reply) => {
      noStore(reply);
      return checkout.listCustomerOrders(serviceContext(request), request.query);
    },
  );
};
