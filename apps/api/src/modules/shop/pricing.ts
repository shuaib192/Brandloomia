// What a customer pays for a product or variant right now, and whether it can be bought.
// Used by the storefront, the cart and checkout: prices always come from here, never from the
// client (PAYMENTS.md: re-price carts from the database).
import type { Product, Variant } from '@brandloomia/db';

type PriceFields = Pick<Product, 'priceMinor' | 'salePriceMinor' | 'saleStartsAt' | 'saleEndsAt'>;
type VariantPriceFields = Pick<Variant, 'priceMinor' | 'salePriceMinor'>;

/** SHOP-5 flash-sale windows are v1.1; with no window set, a sale price always applies. */
function saleOn(p: Pick<Product, 'saleStartsAt' | 'saleEndsAt'>, now: Date): boolean {
  return (!p.saleStartsAt || p.saleStartsAt <= now) && (!p.saleEndsAt || p.saleEndsAt > now);
}

/**
 * A variant with its own price uses its own sale price only; one without uses the product's
 * price and sale price.
 */
export function priceOf(product: PriceFields, variant: VariantPriceFields | null, now = new Date()): { priceMinor: number; salePriceMinor: number | null; payMinor: number } {
  const priceMinor = variant?.priceMinor ?? product.priceMinor;
  const rawSale = variant ? (variant.priceMinor !== null ? variant.salePriceMinor : (variant.salePriceMinor ?? product.salePriceMinor)) : product.salePriceMinor;
  const salePriceMinor = rawSale !== null && rawSale < priceMinor && saleOn(product, now) ? rawSale : null;
  return { priceMinor, salePriceMinor, payMinor: salePriceMinor ?? priceMinor };
}

/** null = not tracked: always available. */
export const stockOf = (product: Pick<Product, 'stock'>, variant: Pick<Variant, 'stock'> | null): number | null => (variant ? variant.stock : product.stock);

export const inStock = (stock: number | null): boolean => stock === null || stock > 0;
