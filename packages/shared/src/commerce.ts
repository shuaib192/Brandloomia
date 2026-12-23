// Commerce (PRD §5.5): catalog (SHOP-1/2), shipping (SHOP-6), payout account (SHOP-9),
// storefront cart and checkout (SHOP-3), orders (SHOP-4/10) and customers (SHOP-7).
// Money is integer minor units plus the tenant's currency (CONVENTIONS.md#money).
import { z } from 'zod';
import { Email } from './auth.js';
import { ContentSlug } from './content.js';
import { MinorAmount } from './money.js';
import { patchOf } from './patch.js';
import { LiveMedia } from './publishing.js';
import { RichText } from './sections/common.js';
import { PageSeo } from './site.js';

const Timestamps = { createdAt: z.iso.datetime(), updatedAt: z.iso.datetime() };
const Name = z.string().trim().min(1).max(150);
const Sku = z.string().trim().min(1).max(64).nullable();
const Stock = z.number().int().min(0).max(1_000_000).nullable();
const Note = z.string().trim().min(1).max(1000);

export const ListPage = z.object({
  cursor: z.uuid().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

function listOf<T extends z.ZodType>(item: T, id: string) {
  return z.object({ items: z.array(item), nextCursor: z.uuid().nullable() }).meta({ id });
}

/** Most products one cart can hold, and most of one line. */
export const MAX_CART_LINES = 50;
export const MAX_LINE_QUANTITY = 99;
export const MAX_PRODUCT_IMAGES = 20;

// ─── Catalog: categories (SHOP-1) ────────────────────────────────────────────

/** One level of subcategories: a parent must itself be top-level. */
export const CreateProductCategoryInput = z
  .object({
    name: z.string().trim().min(1).max(80),
    slug: ContentSlug.optional(),
    description: z.string().trim().max(500).nullable().default(null),
    parentId: z.uuid().nullable().default(null),
    imageId: z.uuid().nullable().default(null),
    isActive: z.boolean().default(true),
  })
  .meta({ id: 'CreateProductCategoryInput' });
export type CreateProductCategoryInput = z.infer<typeof CreateProductCategoryInput>;
export const UpdateProductCategoryInput = patchOf(CreateProductCategoryInput).meta({ id: 'UpdateProductCategoryInput' });
export type UpdateProductCategoryInput = z.infer<typeof UpdateProductCategoryInput>;

export const ProductCategoryResponse = z
  .object({
    id: z.uuid(),
    name: z.string(),
    slug: z.string(),
    description: z.string().nullable(),
    parentId: z.uuid().nullable(),
    imageId: z.uuid().nullable(),
    isActive: z.boolean(),
    position: z.int(),
    productCount: z.int(),
    ...Timestamps,
  })
  .meta({ id: 'ProductCategoryResponse' });
export type ProductCategoryResponse = z.infer<typeof ProductCategoryResponse>;
export const ProductCategoryList = z.object({ items: z.array(ProductCategoryResponse) }).meta({ id: 'ProductCategoryList' });
export type ProductCategoryList = z.infer<typeof ProductCategoryList>;

// ─── Catalog: products and variants (SHOP-2) ─────────────────────────────────

export const ProductStatus = z.enum(['draft', 'active', 'archived']);
export type ProductStatus = z.infer<typeof ProductStatus>;

/** e.g. { color: "Red", size: "M" } */
export const VariantOptions = z.record(z.string().trim().min(1).max(40), z.string().trim().min(1).max(60));

export const CreateVariantInput = z
  .object({
    name: z.string().trim().min(1).max(100),
    options: VariantOptions.default({}),
    sku: Sku.default(null),
    /** null = the product's price. */
    priceMinor: MinorAmount.nullable().default(null),
    salePriceMinor: MinorAmount.nullable().default(null),
    /** null = not tracked (always in stock). */
    stock: Stock.default(null),
    imageId: z.uuid().nullable().default(null),
    isActive: z.boolean().default(true),
  })
  .meta({ id: 'CreateVariantInput' });
export type CreateVariantInput = z.infer<typeof CreateVariantInput>;
export const UpdateVariantInput = patchOf(CreateVariantInput).meta({ id: 'UpdateVariantInput' });
export type UpdateVariantInput = z.infer<typeof UpdateVariantInput>;

export const VariantResponse = z
  .object({
    id: z.uuid(),
    name: z.string(),
    options: z.record(z.string(), z.string()),
    sku: z.string().nullable(),
    priceMinor: z.int().nullable(),
    salePriceMinor: z.int().nullable(),
    stock: z.int().nullable(),
    imageId: z.uuid().nullable(),
    isActive: z.boolean(),
    position: z.int(),
  })
  .meta({ id: 'VariantResponse' });
export type VariantResponse = z.infer<typeof VariantResponse>;

export const CreateProductInput = z
  .object({
    name: Name,
    slug: ContentSlug.optional(),
    description: RichText.nullable().default(null),
    categoryId: z.uuid().nullable().default(null),
    priceMinor: MinorAmount,
    /** Shown instead of the price when set; must be lower. */
    salePriceMinor: MinorAmount.nullable().default(null),
    sku: Sku.default(null),
    /** null = not tracked. With variants, each variant's stock counts instead. */
    stock: Stock.default(null),
    weightGrams: z.number().int().min(0).max(1_000_000).nullable().default(null),
    requiresShipping: z.boolean().default(true),
    isFeatured: z.boolean().default(false),
    status: ProductStatus.default('draft'),
    /** Gallery in order; the first is the main image. */
    imageIds: z.array(z.uuid()).max(MAX_PRODUCT_IMAGES).default([]),
    seo: PageSeo.default({ noindex: false }),
  })
  .meta({ id: 'CreateProductInput' });
export type CreateProductInput = z.infer<typeof CreateProductInput>;
export const UpdateProductInput = patchOf(CreateProductInput).meta({ id: 'UpdateProductInput' });
export type UpdateProductInput = z.infer<typeof UpdateProductInput>;

export const ProductResponse = z
  .object({
    id: z.uuid(),
    name: z.string(),
    slug: z.string(),
    description: RichText.nullable(),
    categoryId: z.uuid().nullable(),
    priceMinor: z.int(),
    salePriceMinor: z.int().nullable(),
    currency: z.string(),
    sku: z.string().nullable(),
    stock: z.int().nullable(),
    weightGrams: z.int().nullable(),
    requiresShipping: z.boolean(),
    isFeatured: z.boolean(),
    status: ProductStatus,
    imageIds: z.array(z.uuid()),
    seo: PageSeo,
    variants: z.array(VariantResponse),
    ...Timestamps,
  })
  .meta({ id: 'ProductResponse' });
export type ProductResponse = z.infer<typeof ProductResponse>;
export const ProductList = listOf(ProductResponse, 'ProductList');
export type ProductList = z.infer<typeof ProductList>;
export const ProductListQuery = ListPage.extend({
  status: ProductStatus.optional(),
  categoryId: z.uuid().optional(),
  /** Name or SKU contains. */
  q: z.string().trim().min(1).max(100).optional(),
});
export type ProductListQuery = z.infer<typeof ProductListQuery>;

// ─── Shipping (SHOP-6) ───────────────────────────────────────────────────────

export const CountryCode = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z]{2}$/, 'A 2-letter country code like NG');

export const CreateShippingZoneInput = z
  .object({
    name: z.string().trim().min(1).max(80),
    /** Empty = everywhere. */
    countries: z.array(CountryCode).max(250).default([]),
    /** States within those countries, e.g. "Lagos"; empty = all. Matched case-insensitively. */
    regions: z.array(z.string().trim().min(1).max(80)).max(100).default([]),
    isActive: z.boolean().default(true),
  })
  .meta({ id: 'CreateShippingZoneInput' });
export type CreateShippingZoneInput = z.infer<typeof CreateShippingZoneInput>;
export const UpdateShippingZoneInput = patchOf(CreateShippingZoneInput).meta({ id: 'UpdateShippingZoneInput' });
export type UpdateShippingZoneInput = z.infer<typeof UpdateShippingZoneInput>;

export const ShippingRateType = z.enum(['flat', 'free', 'free_over']);

/** `flat`: always priceMinor. `free`: 0. `free_over`: 0 when the subtotal ≥ freeOverMinor, else priceMinor. */
export const CreateShippingMethodInput = z
  .object({
    name: z.string().trim().min(1).max(80),
    description: z.string().trim().max(300).nullable().default(null),
    rateType: ShippingRateType.default('flat'),
    priceMinor: MinorAmount.default(0),
    freeOverMinor: MinorAmount.nullable().default(null),
    minDays: z.number().int().min(0).max(365).nullable().default(null),
    maxDays: z.number().int().min(0).max(365).nullable().default(null),
    isActive: z.boolean().default(true),
  })
  .meta({ id: 'CreateShippingMethodInput' });
export type CreateShippingMethodInput = z.infer<typeof CreateShippingMethodInput>;
export const UpdateShippingMethodInput = patchOf(CreateShippingMethodInput).meta({ id: 'UpdateShippingMethodInput' });
export type UpdateShippingMethodInput = z.infer<typeof UpdateShippingMethodInput>;

export const ShippingMethodResponse = z
  .object({
    id: z.uuid(),
    zoneId: z.uuid(),
    name: z.string(),
    description: z.string().nullable(),
    rateType: ShippingRateType,
    priceMinor: z.int(),
    freeOverMinor: z.int().nullable(),
    currency: z.string(),
    minDays: z.int().nullable(),
    maxDays: z.int().nullable(),
    isActive: z.boolean(),
    position: z.int(),
  })
  .meta({ id: 'ShippingMethodResponse' });
export type ShippingMethodResponse = z.infer<typeof ShippingMethodResponse>;

export const ShippingZoneResponse = z
  .object({
    id: z.uuid(),
    name: z.string(),
    countries: z.array(z.string()),
    regions: z.array(z.string()),
    isActive: z.boolean(),
    position: z.int(),
    methods: z.array(ShippingMethodResponse),
  })
  .meta({ id: 'ShippingZoneResponse' });
export type ShippingZoneResponse = z.infer<typeof ShippingZoneResponse>;
export const ShippingZoneList = z.object({ items: z.array(ShippingZoneResponse) }).meta({ id: 'ShippingZoneList' });
export type ShippingZoneList = z.infer<typeof ShippingZoneList>;

// ─── Payout account (SHOP-9, ADR-0007) ───────────────────────────────────────

export const BankList = z
  .object({ items: z.array(z.object({ name: z.string(), code: z.string() })) })
  .meta({ id: 'BankList' });
export type BankList = z.infer<typeof BankList>;

export const BankAccountInput = z
  .object({
    bankCode: z.string().trim().min(1).max(20),
    /** NUBAN: 10 digits. */
    accountNumber: z.string().trim().regex(/^\d{10}$/, '10 digits'),
  })
  .meta({ id: 'BankAccountInput' });
export type BankAccountInput = z.infer<typeof BankAccountInput>;

export const ResolvedBankAccount = z
  .object({ accountName: z.string(), accountLast4: z.string() })
  .meta({ id: 'ResolvedBankAccount' });

/** The full account number is never returned (PAYMENTS.md#tenant-payout-onboarding). */
export const PayoutAccountResponse = z
  .object({
    account: z
      .object({
        bankCode: z.string(),
        bankName: z.string().nullable(),
        accountName: z.string(),
        accountLast4: z.string(),
        status: z.enum(['pending', 'verified', 'failed', 'disabled']),
        failureReason: z.string().nullable(),
        verifiedAt: z.iso.datetime().nullable(),
      })
      .nullable(),
    /** True when the store can take payments (verified account with a subaccount). */
    canAcceptPayments: z.boolean(),
  })
  .meta({ id: 'PayoutAccountResponse' });
export type PayoutAccountResponse = z.infer<typeof PayoutAccountResponse>;

// ─── Storefront (public, tenant host) ────────────────────────────────────────

export const Address = z
  .object({
    name: z.string().trim().min(1).max(100),
    phone: z.string().trim().max(30).nullable().default(null),
    line1: z.string().trim().min(1).max(200),
    line2: z.string().trim().max(200).nullable().default(null),
    city: z.string().trim().min(1).max(100),
    state: z.string().trim().max(100).nullable().default(null),
    postalCode: z.string().trim().max(20).nullable().default(null),
    country: CountryCode,
  })
  .meta({ id: 'Address' });
export type Address = z.infer<typeof Address>;

export const StorefrontCategory = z
  .object({ id: z.uuid(), slug: z.string(), name: z.string(), description: z.string().nullable(), parentId: z.uuid().nullable(), image: LiveMedia.nullable() })
  .meta({ id: 'StorefrontCategory' });
export const StorefrontCategoryList = z.object({ items: z.array(StorefrontCategory) }).meta({ id: 'StorefrontCategoryList' });
export type StorefrontCategoryList = z.infer<typeof StorefrontCategoryList>;

/** Prices are what the customer pays now: `priceMinor`, and `salePriceMinor` when on sale. */
export const StorefrontVariant = z
  .object({
    id: z.uuid(),
    name: z.string(),
    options: z.record(z.string(), z.string()),
    priceMinor: z.int(),
    salePriceMinor: z.int().nullable(),
    inStock: z.boolean(),
    imageId: z.uuid().nullable(),
  })
  .meta({ id: 'StorefrontVariant' });

export const StorefrontProduct = z
  .object({
    id: z.uuid(),
    slug: z.string(),
    name: z.string(),
    description: RichText.nullable(),
    priceMinor: z.int(),
    salePriceMinor: z.int().nullable(),
    currency: z.string(),
    inStock: z.boolean(),
    isFeatured: z.boolean(),
    category: z.object({ id: z.uuid(), slug: z.string(), name: z.string() }).nullable(),
    images: z.array(LiveMedia),
    /** Customers must pick one when there are any. */
    variants: z.array(StorefrontVariant),
    seo: PageSeo,
  })
  .meta({ id: 'StorefrontProduct' });
export type StorefrontProduct = z.infer<typeof StorefrontProduct>;
export const StorefrontProductList = listOf(StorefrontProduct, 'StorefrontProductList');
export type StorefrontProductList = z.infer<typeof StorefrontProductList>;
export const StorefrontProductQuery = ListPage.extend({
  /** Category slug; includes its subcategories. */
  category: ContentSlug.optional(),
  featured: z.stringbool().optional(),
  q: z.string().trim().min(1).max(100).optional(),
});
export type StorefrontProductQuery = z.infer<typeof StorefrontProductQuery>;

export const CartLine = z
  .object({
    id: z.uuid(),
    productId: z.uuid(),
    variantId: z.uuid().nullable(),
    slug: z.string(),
    name: z.string(),
    variantName: z.string().nullable(),
    image: LiveMedia.nullable(),
    /** Re-priced from the catalog on every read (never the price when added). */
    unitPriceMinor: z.int(),
    quantity: z.int(),
    totalMinor: z.int(),
    /** Set when the line can't be bought as it is: fix it before checkout. */
    problem: z.enum(['unavailable', 'insufficient_stock']).nullable(),
    /** Stock left when tracked. */
    available: z.int().nullable(),
  })
  .meta({ id: 'CartLine' });
export type CartLine = z.infer<typeof CartLine>;

export const CartResponse = z
  .object({
    items: z.array(CartLine),
    itemCount: z.int(),
    subtotalMinor: z.int(),
    currency: z.string(),
    requiresShipping: z.boolean(),
  })
  .meta({ id: 'CartResponse' });
export type CartResponse = z.infer<typeof CartResponse>;

export const AddCartItemInput = z
  .object({
    productId: z.uuid(),
    variantId: z.uuid().nullable().default(null),
    quantity: z.number().int().min(1).max(MAX_LINE_QUANTITY).default(1),
  })
  .meta({ id: 'AddCartItemInput' });
export type AddCartItemInput = z.infer<typeof AddCartItemInput>;
export const UpdateCartItemInput = z.object({ quantity: z.number().int().min(1).max(MAX_LINE_QUANTITY) }).meta({ id: 'UpdateCartItemInput' });

export const ShippingOptionsQuery = z.object({ country: CountryCode, state: z.string().trim().max(100).optional() });
export type ShippingOptionsQuery = z.infer<typeof ShippingOptionsQuery>;
export const ShippingOption = z
  .object({ id: z.uuid(), name: z.string(), description: z.string().nullable(), priceMinor: z.int(), currency: z.string(), minDays: z.int().nullable(), maxDays: z.int().nullable() })
  .meta({ id: 'ShippingOption' });
export const ShippingOptionList = z.object({ items: z.array(ShippingOption) }).meta({ id: 'ShippingOptionList' });
export type ShippingOptionList = z.infer<typeof ShippingOptionList>;

export const StorefrontCheckoutInput = z
  .object({
    email: Email,
    name: z.string().trim().min(1).max(100),
    phone: z.string().trim().max(30).nullable().default(null),
    /** Required when any item needs shipping. */
    shippingAddress: Address.optional(),
    shippingMethodId: z.uuid().optional(),
    customerNote: z.string().trim().max(1000).nullable().default(null),
  })
  .meta({ id: 'StorefrontCheckoutInput' });
export type StorefrontCheckoutInput = z.infer<typeof StorefrontCheckoutInput>;

export const OrderStatus = z.enum(['pending', 'paid', 'processing', 'shipped', 'delivered', 'cancelled', 'refunded', 'paid_needs_attention']);
export type OrderStatus = z.infer<typeof OrderStatus>;

const OrderLine = z.object({
  name: z.string(),
  variantName: z.string().nullable(),
  sku: z.string().nullable(),
  unitPriceMinor: z.int(),
  quantity: z.int(),
  totalMinor: z.int(),
});

/** What the customer may see about their order. */
export const StorefrontOrder = z
  .object({
    reference: z.string(),
    number: z.int(),
    /** `paid_needs_attention` shows as `paid`: the store sorts out stock with the customer. */
    status: OrderStatus.exclude(['paid_needs_attention']),
    items: z.array(OrderLine),
    subtotalMinor: z.int(),
    shippingMinor: z.int(),
    totalMinor: z.int(),
    currency: z.string(),
    shippingMethodName: z.string().nullable(),
    shippingAddress: Address.nullable(),
    trackingNumber: z.string().nullable(),
    createdAt: z.iso.datetime(),
    paidAt: z.iso.datetime().nullable(),
  })
  .meta({ id: 'StorefrontOrder' });
export type StorefrontOrder = z.infer<typeof StorefrontOrder>;
export const StorefrontOrderList = listOf(StorefrontOrder, 'StorefrontOrderList');
export type StorefrontOrderList = z.infer<typeof StorefrontOrderList>;

export const StorefrontCheckoutResponse = z
  .object({
    order: StorefrontOrder,
    /** Paystack's payment page. The order turns `paid` only from the verified webhook. */
    redirectUrl: z.url(),
  })
  .meta({ id: 'StorefrontCheckoutResponse' });
export type StorefrontCheckoutResponse = z.infer<typeof StorefrontCheckoutResponse>;

export const OrderReferenceParams = z.object({ reference: z.string().regex(/^BL-ORD-[0-9a-f-]{36}$/) });

// ─── Orders in the dashboard (SHOP-4) ────────────────────────────────────────

export const OrderListQuery = ListPage.extend({
  status: OrderStatus.optional(),
  /** Order number, or email/name contains. */
  q: z.string().trim().min(1).max(100).optional(),
});
export type OrderListQuery = z.infer<typeof OrderListQuery>;

export const OrderSummary = z
  .object({
    id: z.uuid(),
    number: z.int(),
    reference: z.string(),
    status: OrderStatus,
    email: z.string(),
    name: z.string(),
    customerId: z.uuid().nullable(),
    itemCount: z.int(),
    totalMinor: z.int(),
    currency: z.string(),
    createdAt: z.iso.datetime(),
    paidAt: z.iso.datetime().nullable(),
  })
  .meta({ id: 'OrderSummary' });
export type OrderSummary = z.infer<typeof OrderSummary>;
export const OrderList = listOf(OrderSummary, 'OrderList');
export type OrderList = z.infer<typeof OrderList>;

export const OrderDetail = OrderSummary.extend({
  phone: z.string().nullable(),
  items: z.array(OrderLine.extend({ productId: z.uuid().nullable(), variantId: z.uuid().nullable() })),
  subtotalMinor: z.int(),
  shippingMinor: z.int(),
  discountMinor: z.int(),
  taxMinor: z.int(),
  shippingMethodName: z.string().nullable(),
  shippingAddress: Address.nullable(),
  customerNote: z.string().nullable(),
  internalNote: z.string().nullable(),
  trackingNumber: z.string().nullable(),
  shippedAt: z.iso.datetime().nullable(),
  deliveredAt: z.iso.datetime().nullable(),
  cancelledAt: z.iso.datetime().nullable(),
  payments: z.array(
    z.object({
      id: z.uuid(),
      status: z.enum(['pending', 'success', 'failed', 'abandoned', 'reversed']),
      channel: z.string(),
      amountMinor: z.int(),
      commissionMinor: z.int(),
      providerFeeMinor: z.int(),
      tenantAmountMinor: z.int(),
      currency: z.string(),
      paidAt: z.iso.datetime().nullable(),
    }),
  ),
  events: z.array(
    z.object({
      id: z.uuid(),
      type: z.string(),
      fromStatus: OrderStatus.nullable(),
      toStatus: OrderStatus.nullable(),
      note: z.string().nullable(),
      actorType: z.enum(['user', 'admin', 'system']),
      createdAt: z.iso.datetime(),
    }),
  ),
}).meta({ id: 'OrderDetail' });
export type OrderDetail = z.infer<typeof OrderDetail>;

/**
 * Fulfilment moves (SHOP-4): paid or paid_needs_attention → processing → shipped → delivered
 * (steps may be skipped forward). Only `pending` orders can be cancelled: a paid order needs a
 * refund, which isn't built yet.
 */
export const UpdateOrderStatusInput = z
  .object({
    status: z.enum(['processing', 'shipped', 'delivered', 'cancelled']),
    trackingNumber: z.string().trim().min(1).max(100).optional(),
    note: Note.optional(),
  })
  .meta({ id: 'UpdateOrderStatusInput' });
export type UpdateOrderStatusInput = z.infer<typeof UpdateOrderStatusInput>;

export const OrderNoteInput = z
  .object({
    note: Note,
    /** Internal notes are tenant-only; the order keeps the latest as `internalNote`. */
  })
  .meta({ id: 'OrderNoteInput' });

// ─── Customers in the dashboard (SHOP-7) ─────────────────────────────────────

export const CustomerListQuery = ListPage.extend({ q: z.string().trim().min(1).max(100).optional() });
export type CustomerListQuery = z.infer<typeof CustomerListQuery>;

export const CustomerSummary = z
  .object({
    id: z.uuid(),
    email: z.string(),
    name: z.string().nullable(),
    phone: z.string().nullable(),
    emailVerified: z.boolean(),
    acceptsMarketing: z.boolean(),
    /** Paid orders (any status after payment). */
    orderCount: z.int(),
    totalSpentMinor: z.int(),
    createdAt: z.iso.datetime(),
  })
  .meta({ id: 'CustomerSummary' });
export type CustomerSummary = z.infer<typeof CustomerSummary>;
export const CustomerList = listOf(CustomerSummary, 'CustomerList');
export type CustomerList = z.infer<typeof CustomerList>;
export const CustomerDetail = CustomerSummary.extend({
  addresses: z.array(Address.extend({ id: z.uuid(), label: z.string().nullable(), isDefault: z.boolean() })),
  recentOrders: z.array(OrderSummary),
}).meta({ id: 'CustomerDetail' });
export type CustomerDetail = z.infer<typeof CustomerDetail>;
