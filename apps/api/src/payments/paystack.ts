// Paystack (ADR-0007), over its REST API with fetch. https://paystack.com/docs/api/
import { createHmac, timingSafeEqual } from 'node:crypto';
import { z } from 'zod';
import { GatewayError, type GatewayEvent, type PaymentChannel, type PaymentGateway } from './gateway.js';

const TIMEOUT_MS = 4_000; // webhooks must answer in < 5 s (PAYMENTS.md rule 6)

const CHANNELS = new Set<PaymentChannel>(['card', 'bank_transfer', 'ussd', 'bank', 'dedicated_nuban', 'mobile_money', 'qr', 'apple_pay']);
const toChannel = (c: string | null | undefined): PaymentChannel => (c && CHANNELS.has(c as PaymentChannel) ? (c as PaymentChannel) : 'other');

const Envelope = <T extends z.ZodType>(data: T) => z.object({ status: z.boolean(), message: z.string().optional(), data });
const InitializeData = z.object({ authorization_url: z.url() });
const VerifyData = z.object({
  id: z.union([z.number(), z.string()]),
  status: z.string(),
  amount: z.number().int(),
  currency: z.string(),
  channel: z.string().nullable().optional(),
  fees: z.number().int().nullable().optional(),
  paid_at: z.string().nullable().optional(),
  // Split payments: Paystack's breakdown of who got what.
  fees_split: z
    .object({ integration: z.number().int().optional(), subaccount: z.number().int().optional() })
    .nullable()
    .optional(),
});
const BankData = z.array(z.object({ name: z.string(), code: z.string(), active: z.boolean().optional() }));
const ResolveData = z.object({ account_name: z.string() });
const SubaccountData = z.object({ subaccount_code: z.string() });
const WebhookBody = z.object({ event: z.string(), data: z.record(z.string(), z.unknown()).default({}) });

/** Fields kept from a webhook's `data` when storing it: no card, customer or authorization details. */
const SAFE_DATA_KEYS = ['id', 'reference', 'status', 'amount', 'currency', 'channel', 'fees', 'paid_at', 'created_at', 'gateway_response', 'domain', 'subaccount'];

function subaccountBody(input: { businessName: string; bankCode: string; accountNumber: string; percentageCharge: number }) {
  return {
    business_name: input.businessName,
    settlement_bank: input.bankCode,
    account_number: input.accountNumber,
    percentage_charge: input.percentageCharge,
  };
}

export function createPaystackGateway(options: { secretKey: string; baseUrl?: string }): PaymentGateway {
  const baseUrl = (options.baseUrl ?? 'https://api.paystack.co').replace(/\/$/, '');

  async function call<T extends z.ZodType>(path: string, init: RequestInit, data: T): Promise<z.infer<T>> {
    let res: Response;
    try {
      res = await fetch(`${baseUrl}${path}`, {
        ...init,
        headers: { authorization: `Bearer ${options.secretKey}`, 'content-type': 'application/json' },
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch (err) {
      throw new GatewayError(`Paystack unreachable: ${err instanceof Error ? err.message : 'unknown'}`);
    }
    const body: unknown = await res.json().catch(() => null);
    const parsed = Envelope(data).safeParse(body);
    if (!res.ok || !parsed.success || !parsed.data.status) {
      const message = parsed.success ? parsed.data.message : undefined;
      throw new GatewayError(`Paystack ${path.split('/')[1] ?? ''} failed (${res.status})${message ? `: ${message}` : ''}`, res.status);
    }
    return (parsed.data as { data: z.infer<T> }).data;
  }

  return {
    provider: 'paystack',

    async initializePayment(input) {
      const data = await call(
        '/transaction/initialize',
        {
          method: 'POST',
          body: JSON.stringify({
            email: input.email,
            amount: input.amountMinor, // Paystack takes the minor unit (kobo)
            currency: input.currency,
            reference: input.reference,
            callback_url: input.callbackUrl,
            metadata: input.metadata,
            ...(input.subaccount ? { subaccount: input.subaccount } : {}),
            ...(input.transactionChargeMinor !== undefined ? { transaction_charge: input.transactionChargeMinor } : {}),
            ...(input.bearer ? { bearer: input.bearer } : {}),
          }),
        },
        InitializeData,
      );
      return { redirectUrl: data.authorization_url };
    },

    async verifyPayment(reference) {
      const data = await call(`/transaction/verify/${encodeURIComponent(reference)}`, { method: 'GET' }, VerifyData);
      const status = data.status === 'success' ? 'success' : data.status === 'failed' || data.status === 'reversed' ? 'failed' : 'pending';
      return {
        status,
        amountMinor: data.amount,
        currency: data.currency.toUpperCase(),
        providerRef: String(data.id),
        channel: toChannel(data.channel),
        feesMinor: data.fees ?? 0,
        paidAt: data.paid_at ? new Date(data.paid_at) : null,
        commissionMinor: data.fees_split?.integration ?? null,
        subaccountMinor: data.fees_split?.subaccount ?? null,
      };
    },

    async listBanks(currency) {
      const banks = await call(`/bank?currency=${encodeURIComponent(currency)}&perPage=200`, { method: 'GET' }, BankData);
      return banks.filter((b) => b.active !== false).map((b) => ({ name: b.name, code: b.code }));
    },

    async resolveAccount(bankCode, accountNumber) {
      const query = `account_number=${encodeURIComponent(accountNumber)}&bank_code=${encodeURIComponent(bankCode)}`;
      const data = await call(`/bank/resolve?${query}`, { method: 'GET' }, ResolveData);
      return { accountName: data.account_name };
    },

    async createSubaccount(input) {
      const data = await call('/subaccount', { method: 'POST', body: JSON.stringify(subaccountBody(input)) }, SubaccountData);
      return { subaccountCode: data.subaccount_code };
    },

    async updateSubaccount(code, input) {
      await call(`/subaccount/${encodeURIComponent(code)}`, { method: 'PUT', body: JSON.stringify(subaccountBody(input)) }, z.unknown());
    },

    verifyWebhook(signature, rawBody) {
      if (!signature) return false;
      const expected = createHmac('sha512', options.secretKey).update(rawBody).digest('hex');
      const a = Buffer.from(expected, 'utf8');
      const b = Buffer.from(signature, 'utf8');
      return a.length === b.length && timingSafeEqual(a, b);
    },

    parseWebhook(rawBody): GatewayEvent {
      const body = WebhookBody.parse(JSON.parse(rawBody.toString('utf8')));
      const reference = typeof body.data.reference === 'string' ? body.data.reference : null;
      const data = Object.fromEntries(Object.entries(body.data).filter(([k]) => SAFE_DATA_KEYS.includes(k)));
      return { type: body.event, reference, safePayload: { event: body.event, data } };
    },
  };
}
