// The payment gateway interface (PAYMENTS.md#gateway-abstraction). Only Paystack is
// implemented; tests use a fake. Always the platform account's keys (ADR-0007).

export type PaymentChannel = 'card' | 'bank_transfer' | 'ussd' | 'bank' | 'dedicated_nuban' | 'mobile_money' | 'qr' | 'apple_pay' | 'other';

export interface InitializeInput {
  amountMinor: number;
  currency: string;
  email: string;
  /** Our own unique reference (BL-SUB-…, BL-ORD-…). */
  reference: string;
  callbackUrl: string;
  metadata: Record<string, string>;
  /** Tenant commerce: the tenant's Paystack subaccount code. */
  subaccount?: string;
}

export interface VerifiedPayment {
  status: 'success' | 'failed' | 'pending';
  amountMinor: number;
  currency: string;
  /** The provider's id for the transaction. */
  providerRef: string;
  channel: PaymentChannel;
  feesMinor: number;
  paidAt: Date | null;
}

export interface GatewayEvent {
  type: string;
  /** Our reference, when the event carries one. */
  reference: string | null;
  /** The body with card, customer and authorization details removed (PAYMENTS.md rule 7). */
  safePayload: Record<string, unknown>;
}

export interface PaymentGateway {
  provider: 'paystack';
  initializePayment(input: InitializeInput): Promise<{ redirectUrl: string }>;
  /** Server-side check with the provider. The only source of truth for "paid" (rule 1). */
  verifyPayment(reference: string): Promise<VerifiedPayment>;
  /** Signature check on the exact raw body (rule 4). */
  verifyWebhook(signature: string | undefined, rawBody: Buffer): boolean;
  /** Throws on a body that isn't JSON. */
  parseWebhook(rawBody: Buffer): GatewayEvent;
}

export class GatewayError extends Error {
  constructor(message: string, readonly status?: number) {
    super(message);
    this.name = 'GatewayError';
  }
}
