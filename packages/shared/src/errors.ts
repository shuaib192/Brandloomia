import { z } from 'zod';

// Error codes the dashboard switches on (never on `message`).
// See docs/engineering/CONVENTIONS.md#error-shape-always.
export const ERROR_CODES = [
  'VALIDATION_FAILED',
  'UNAUTHENTICATED',
  'FORBIDDEN',
  'EMAIL_NOT_VERIFIED',
  'PLAN_FEATURE_UNAVAILABLE',
  'PLAN_LIMIT_REACHED',
  'NOT_FOUND',
  'CONFLICT',
  'BUSINESS_RULE',
  // Storefront checkout (SHOP-3): the store has no verified payout account (ADR-0007).
  'STORE_NOT_ACCEPTING_PAYMENTS',
  // Storefront cart/checkout: not enough stock; details.items lists the lines.
  'OUT_OF_STOCK',
  'RATE_LIMITED',
  'INTERNAL_ERROR',
  'SERVICE_UNAVAILABLE',
] as const;

export const ErrorCode = z.enum(ERROR_CODES);
export type ErrorCode = z.infer<typeof ErrorCode>;

// `.meta({ id })` registers the schema so OpenAPI emits it once as a named component.
export const ErrorResponse = z
  .object({
    error: z.object({
      code: ErrorCode.describe('Stable machine-readable code. Clients switch on this, never on `message`.'),
      message: z.string().describe('Human-readable summary'),
      details: z
        .record(z.string(), z.unknown())
        .optional()
        .describe('Extra context, e.g. `{ fieldErrors: { price: ["Must be positive"] } }`'),
    }),
  })
  .meta({ id: 'ErrorResponse', description: 'Every API error uses this shape (docs/engineering/CONVENTIONS.md).' });
export type ErrorResponse = z.infer<typeof ErrorResponse>;

export function errorBody(
  code: ErrorCode,
  message: string,
  details?: Record<string, unknown>,
): ErrorResponse {
  return { error: details ? { code, message, details } : { code, message } };
}
