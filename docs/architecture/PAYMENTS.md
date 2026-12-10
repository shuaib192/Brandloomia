# Payments

There are two money flows. Both go through **Brandloomia's own Paystack account** ([ADR-0007](../adr/0007-paystack-split-payments.md)), but keep them separate in code.

| Flow | Who pays whom | How the money moves | v1 |
|---|---|---|---|
| **Platform billing** | Tenant → Brandloomia (subscriptions) | Platform Paystack account | ✓ |
| **Tenant commerce** | End customer → Tenant (orders; later bookings, donations, courses) | Platform Paystack account with a **split** to the tenant's **subaccount**. Paystack settles the tenant's share directly to the tenant's bank. | ✓ |

> **Decided:** [D-1](../product/OPEN-DECISIONS.md#d-1--primary-payment-provider-for-platform-billing) = Paystack is the primary payment provider (2026-12-10). D-2 = split payments via Paystack subaccounts. Tenants never connect their own gateways, and we never hold tenant funds.

---

## Gateway abstraction

Providers implement one interface in `apps/api/src/payments/`. Today only Paystack is implemented; the interface keeps a second provider possible later.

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
    subaccount?: string;        // tenant commerce: TenantPayoutAccount.paystackSubaccountCode
  }): Promise<{ redirectUrl: string; providerRef?: string }>;

  verifyPayment(reference: string): Promise<{
    status: 'success' | 'failed' | 'pending';
    amountMinor: number;
    currency: string;
    providerRef: string;
    channel: string;
    feesMinor: number;
    split?: { commissionMinor: number; tenantAmountMinor: number };
    raw: unknown;
  }>;

  verifyWebhook(headers: Headers, rawBody: Buffer): boolean;
  parseWebhook(rawBody: Buffer): GatewayEvent;
}
```

The gateway always uses the **platform** Paystack keys. They're admin-managed (ADM-3), stored encrypted in `PlatformSetting`, or taken from env. There are no tenant credentials.

---

## Platform billing flow

```
1. POST /api/billing/checkout { planKey }
2. api: create SubscriptionInvoice(status=pending, reference=BL-SUB-<uuid>, amountMinor from Plan)
3. api: gateway.initializePayment(...) → redirectUrl
4. Browser → gateway → pays → redirected to app.brandloomia.com/billing/return?ref=...
   (this page only polls GET /api/billing/invoices/:ref until paid; it never activates anything)
5. Gateway → POST api-hooks.brandloomia.com/webhooks/paystack
6. api: verify signature → store WebhookEvent (unique provider+eventId) → if duplicate, return 200 and stop
7. api: gateway.verifyPayment(reference) — confirm amount, currency and status with the provider
8. In one transaction: invoice → paid; Membership created or extended; AuditLog
9. Enqueue: receipt email + PDF invoice
10. Return 200 quickly (heavy work in jobs)
```

### Renewals

Proposed for v1: **manual renewal** with reminders. It's the simplest option and works with card, transfer and USSD. Automatic recurring charges (e.g. Paystack Subscriptions) can come later and must still be driven by webhooks.

### Implemented: platform billing

Code: `apps/api/src/payments/` (gateway interface, Paystack over `fetch`), `modules/billing/checkout-service.ts`, `modules/billing/fulfil-service.ts`, `modules/webhooks/`. Tests use a fake gateway that signs with the real HMAC (`apps/api/test/helpers/gateway.ts`).

| Endpoint | Who | Notes |
|---|---|---|
| `POST /billing/checkout` `{ planKey }` | Owner, verified email, not while impersonating | Active **public** plans with a price only (422 for free plans). Creates the pending invoice (`BL-SUB-<uuid>`, amount and currency from the plan), returns `{ invoice, redirectUrl }`. Paystack down: 503 and the invoice is `cancelled`. |
| `GET /billing/invoices`, `GET /billing/invoices/:reference` | Owner | The return page polls the second until `paid` or `failed`. |
| `POST /webhooks/paystack` | Paystack (signed) | See below. |

Webhook handling:
- Raw body through a content parser scoped to the webhook plugin; signature `x-paystack-signature` = HMAC-SHA512 of the body with the secret key, compared in constant time.
- Paystack events have no id, so `WebhookEvent.eventId` is the SHA-256 of the body. Stored payload keeps only safe `data` fields (no `authorization`, `customer`, card details).
- Bad or missing signature: stored as `ignored` with `signatureValid: false`, answer 401. It doesn't block a later correctly signed delivery of the same body.
- Duplicate of a `processed`/`ignored` event: 200, nothing done. A `failed` one (e.g. Paystack verify unreachable, answered 5xx) is processed again on Paystack's retry.
- `charge.success` with `BL-SUB-…`: find the tenant with `prismaAdmin` (lookup only), `verifyPayment`, then fulfil in one tenant transaction with the invoice row locked. Other events and prefixes: `ignored` until their modules exist.
- Verified `failed` → invoice `failed`. `pending` → left pending. **Amount or currency mismatch** → not fulfilled, invoice stays `pending`, `AuditLog` `billing.payment.mismatch`, error log (Sentry alert), event `failed`.
- Paid: invoice `paid` with a number from a platform-wide sequence (`BL-2026-000123`), period, channel, provider ref; `AuditLog` `billing.subscription.paid`; entitlement cache cleared; receipt email to each owner (deduped per invoice).

**Membership on payment (Proposed):** paying for the plan you're on extends that membership from the later of now and its current end (paying early loses nothing, a trial on that plan becomes `active`). Paying for a different plan cancels the current membership and starts the new one now, with **no proration**.

Not done yet: invoice **PDF** (BILL-4; the PDF library is still Proposed in TECH-STACK), starting **trials** (nothing creates a `trialing` membership yet; when and how trials start isn't specified), platform keys from **`PlatformSetting`** (ADM-3, admin console; today the key comes from `PAYSTACK_SECRET_KEY`), and cancelling stale pending invoices.

### Bank transfer / offline payment

The admin assigns a membership manually (BILL-6) and attaches a note or reference (`Membership.source = admin`). This is logged in `AuditLog`.

---

## Tenant payout onboarding

Before a tenant can sell, they add a settlement bank account:

```
1. Dashboard: tenant picks a bank (Paystack bank list) and enters an account number
2. api: Paystack "resolve account" → accountName (shown to the tenant to confirm)
3. api: create the Paystack subaccount (business name, bank, account number,
   percentage_charge = Plan.commissionBps / 100)
   → store TenantPayoutAccount(status=verified, paystackSubaccountCode, verifiedAt)
4. Changing the bank account updates the same subaccount; a plan change updates its percentage
```

- Checkout returns **422** until the tenant's `TenantPayoutAccount` is `verified`. The storefront shows "This store isn't accepting payments yet"; the error code is added with the checkout module.
- Only owners can view or change payout details (owner-only, AUTH.md). Write an `AuditLog` row on every change.
- The dashboard shows the account number masked to its last 4 digits.

---

## Tenant commerce flow

```
1. Customer checkout: POST /api/storefront/checkout (tenant from Host)
   → re-price the cart from the database (never trust client prices)
   → reserve nothing yet; create Order(pending, reference=BL-ORD-<uuid>)
   → gateway.initializePayment({ ..., subaccount: tenant's subaccount code }) → redirect
   → customer pays by card, bank transfer or USSD on Paystack's page
2. Paystack → POST /webhooks/paystack (the same route as billing)
   → verify signature → store WebhookEvent → if duplicate, return 200 and stop
   → route by reference prefix: BL-SUB → billing, BL-ORD → orders,
     BL-BKG → bookings, BL-DON → donations
   → find the order by reference (prismaAdmin), set WebhookEvent.tenantId,
     then switch to forTenant(order.tenantId)
   → verifyPayment(reference) → in one transaction:
       Order → paid; Payment row (amount, commission, fee, tenant share);
       decrement stock with a check (stock >= qty)
   → if the stock check fails: mark the order `paid_needs_attention` and notify the tenant
   → enqueue order emails
```

### Payment rows

`Payment` stores what Paystack verified:

- `amountMinor`: what the customer paid.
- `commissionMinor`: our share.
- `providerFeeMinor`: Paystack's fee.
- `tenantAmountMinor`: what settles to the tenant.
- `channel`: how the customer paid.

A payment links to at most one order, booking or donation (enforced by a CHECK). It may link to **none**: in v1.1, transfers into a tenant's dedicated virtual account can arrive without our reference. Those are stored as unmatched payments for the tenant to reconcile, without schema changes.

### Settlements

Paystack pays tenants on its settlement schedule. Settlement webhooks or a daily sync job create `Settlement` rows and link the payments they cover (`Payment.settlementId`). The dashboard shows these as payouts.

---

## Rules that are never broken

1. **Never** trust a client-side "payment successful". Only a verified webhook **plus** a server-side `verifyPayment` changes state.
2. **Idempotency:** `WebhookEvent` has a unique `(provider, eventId)`; `Payment` has a unique `(provider, providerRef)`. Re-delivered webhooks do nothing.
3. **Amounts are integers** in minor units. Compare the verified amount and currency to what we expected; on a mismatch, don't fulfil and raise an alert.
4. **Raw body for signatures:** the webhook route must receive the raw request body (configure Fastify's content parser for these routes).
5. **Secrets are encrypted at rest.** The platform Paystack keys (`PlatformSetting.valueEncrypted`) and admin TOTP secrets use AES-256-GCM with the key from the `ENCRYPTION_KEY` env var. They are **never** sent back to the browser. The admin UI shows only the last 4 characters. Bank account numbers are not secrets, but they are shown masked.
6. **Webhooks respond fast** (< 5 s). Do slow work in jobs.
7. **Log** every webhook (without secrets) for debugging and disputes.

---

## Currency

- Each tenant has one store currency (`Tenant.currency`, default `NGN`). See [D-9](../product/OPEN-DECISIONS.md#d-9--tenant-currency-model). The subaccount must settle in that currency.
- Store `amountMinor` + `currency` on every price, order, payment and invoice.
- Format for display with `Intl.NumberFormat` in the tenant's locale.

---

## Refunds

Refunds go through the **platform** Paystack account, and Paystack recovers the amount from the tenant's future settlements.

- **v1:** the tenant requests a refund in the dashboard. We create a `Refund` (pending) and call the Paystack refund API. The `refund.processed` / `refund.failed` webhooks update it, and the order becomes `refunded` when the full amount is refunded.
- **Who can refund:** the owner only. Refunds move money, so staff can't be granted this (AUTH.md).
- **Audit:** every refund is written to `AuditLog`.

---

## Testing payments

- Use Paystack **test mode** keys in development and staging. Test subaccounts can be created with Paystack's test bank accounts.
- Expose webhooks locally with a tunnel (e.g. Cloudflare Tunnel or ngrok). See [LOCAL-SETUP.md](../engineering/LOCAL-SETUP.md#testing-webhooks-locally).
- Automated tests use recorded webhook payloads and a fake gateway implementation.
