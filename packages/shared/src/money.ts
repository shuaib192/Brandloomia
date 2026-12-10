// Money (CONVENTIONS.md#money): integer minor units + ISO 4217 currency, never floats.
import { z } from 'zod';

export const CurrencyCode = z.string().regex(/^[A-Z]{3}$/, 'A 3-letter currency code like NGN').meta({ id: 'CurrencyCode' });
export type CurrencyCode = z.infer<typeof CurrencyCode>;

/** A non-negative amount in minor units (kobo, cents). */
export const MinorAmount = z.number().int().min(0).max(Number.MAX_SAFE_INTEGER);

/** Decimal places the currency's minor unit has (NGN, USD: 2; JPY: 0). */
export function minorDigits(currency: string): number {
  return new Intl.NumberFormat('en', { style: 'currency', currency }).resolvedOptions().maximumFractionDigits ?? 2;
}

/**
 * Display a minor-unit amount ("₦25,000.00"). Builds the decimal string from integers, so no
 * float rounding ever touches the amount.
 */
export function formatMinor(amountMinor: number, currency: string, locale = 'en-NG'): string {
  const digits = minorDigits(currency);
  const sign = amountMinor < 0 ? '-' : '';
  const abs = Math.abs(amountMinor).toString().padStart(digits + 1, '0');
  const decimal = digits === 0 ? abs : `${abs.slice(0, -digits)}.${abs.slice(-digits)}`;
  // Intl accepts a decimal string and formats it exactly.
  return new Intl.NumberFormat(locale, { style: 'currency', currency }).format(`${sign}${decimal}` as unknown as number);
}
