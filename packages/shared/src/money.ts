// Money (CONVENTIONS.md#money): integer minor units + ISO 4217 currency, never floats.
import { z } from 'zod';

export const CurrencyCode = z.string().regex(/^[A-Z]{3}$/, 'A 3-letter currency code like NGN').meta({ id: 'CurrencyCode' });
export type CurrencyCode = z.infer<typeof CurrencyCode>;

/** A non-negative amount in minor units (kobo, cents). */
export const MinorAmount = z.number().int().min(0).max(Number.MAX_SAFE_INTEGER);
