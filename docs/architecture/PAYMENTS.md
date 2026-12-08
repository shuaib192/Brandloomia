# Payments

There are two separate money flows. Keep them separate in code too.

| Flow | Who pays whom | Gateway credentials | v1 |
|---|---|---|---|
| **Platform billing** | Tenant → Brandloomia (subscriptions) | Brandloomia's own account (env/admin-managed) | ✓ |
| **Tenant commerce** | End customer → Tenant (orders) | The **tenant's** gateway account (`TenantGateway`) | ✓ |

> **Blocking decisions:** primary provider ([D-1](../product/OPEN-DECISIONS.md#d-1--primary-payment-provider-for-platform-billing)) and commission model ([D-2](../product/OPEN-DECISIONS.md#d-2--commission-model-for-tenant-sales)). This doc assumes the recommendations: **Paystack primary, tenant-direct payments, no commission in v1.**

---

## Gateway abstraction

All providers implement one interface in `apps/api/src/payments/`:

```ts
export interface PaymentGateway {
  provider: 'paystack' | 'flutterwave' | 'stripe' | 'paypal';

  initializePayment(input: {
    amountMinor: number;
    currency: string;
    email: string;
    reference: string;          // our own unique reference
    callbackUrl: string;
    metadata: Record<string, string>;
  }): Promise<{ redirectUrl: string; providerRef?: string }>;

  verifyPayment(reference: string): Promise<{
    status: 'success' | 'failed' | 'pending';
    amountMinor: number;
    currency: string;
    providerRef: string;
    raw: unknown;
  }>;

  verifyWebhook(headers: Headers, rawBody: Buffer): boolean;
  parseWebhook(rawBody: Buffer): GatewayEvent;
}
```

A factory returns the right implementation: `gatewayFor(provider, credentials)`. Platform billing passes platform credentials; tenant commerce passes the decrypted `TenantGateway` credentials.

---

## Platform billing flow

```
1. POST /api/billing/checkout { planKey }
2. api: create SubscriptionInvoice(status=pending, reference=BL-SUB-<uuid>, amountMinor from Plan)
3. api: gateway.initializePayment(...) → redirectUrl
4. Browser → gateway → pays → redirected to app.brandloomia.com/billing/return?ref=...
   (this page only polls GET /api/billing/invoices/:ref until paid; it never activates anything)
5. Gateway → POST api-hooks.brandloomia.com/webhooks/platform/paystack
6. api: verify signature → store WebhookEvent (unique provider+eventId) → if duplicate, return 200 and stop
7. api: gateway.verifyPayment(reference) — confirm amount, currency and status with the provider
8. In one transaction: invoice → paid; Membership created or extended; AuditLog
9. Enqueue: receipt email + PDF invoice
10. Return 200 quickly (heavy work in jobs)
```

### Renewals

Proposed for v1: **manual renewal** with reminders (simplest, works with every gateway and card/transfer/USSD). Automatic recurring charges (e.g. Paystack Subscriptions) can come later and must still be driven by webhooks.

### Bank transfer / offline payment

Admin assigns a membership manually (BILL-6) and attaches a note/reference. Logged in `AuditLog`.

---

## Tenant commerce flow

```
1. Tenant connects gateway in dashboard: provider + public key + secret key
   → api validates keys with a test call → encrypts secret → stores TenantGateway
   → shows the tenant the webhook URL to paste into their gateway dashboard:
     https://api-hooks.brandloomia.com/webhooks/tenant/<tenantId>/paystack
2. Customer checkout: POST /api/storefront/checkout (tenant from Host)
   → re-price the cart from the database (never trust client prices)
   → reserve nothing yet; create Order(pending, reference=BL-ORD-<uuid>)
   → gateway (tenant credentials).initializePayment → redirect
3. Webhook → load TenantGateway for that tenantId → verify signature with tenant secret
   → dedupe → verifyPayment → in one transaction:
       Order → paid; Payment row; decrement stock with a check (stock >= qty)
   → if stock check fails: mark order `paid_needs_attention`, notify tenant (refund manually)
   → enqueue order emails
```

---

## Rules that are never broken

1. **Never** trust a client-side "payment successful". Only a verified webhook **plus** a server-side `verifyPayment` changes state.
2. **Idempotency:** `WebhookEvent` has a unique `(provider, eventId)`; `Payment` has a unique `(provider, providerRef)`. Re-delivered webhooks do nothing.
3. **Amounts are integers** in minor units. Compare the verified amount and currency to what we expected; mismatch → don't fulfil, alert.
4. **Raw body for signatures:** the webhook route must receive the raw request body (configure Fastify's content parser for these routes).
5. **Secrets are encrypted at rest** (`TenantGateway.credentialsEncrypted`, AES-256-GCM, key from `ENCRYPTION_KEY` env) and **never** sent back to the browser. The dashboard shows only the last 4 characters.
6. **Webhooks respond fast** (< 5 s). Do slow work in jobs.
7. **Log** every webhook (without secrets) for debugging and disputes.

---

## Currency

- Each tenant has one store currency (`Tenant.currency`, default `NGN`) — see [D-9](../product/OPEN-DECISIONS.md#d-9--tenant-currency-model).
- Store `amountMinor` + `currency` on every price, order, payment and invoice.
- Format for display with `Intl.NumberFormat` in the tenant's locale.

---

## Refunds (v1)

Tenants refund in their gateway dashboard. A `refund` webhook (if the provider sends one) marks the order `refunded`; otherwise the tenant marks it manually. In-app refunds come later.

---

## Testing payments

- Use each provider's **test mode** keys in development and staging.
- Expose webhooks locally with a tunnel (e.g. Cloudflare Tunnel or ngrok) — see [LOCAL-SETUP.md](../engineering/LOCAL-SETUP.md#testing-webhooks-locally).
- Automated tests use recorded webhook payloads and a fake gateway implementation.
