# 0007 — Tenant sales collected through Paystack split payments

- **Status:** Accepted
- **Date:** 2026-12-09
- **Deciders:** Brandloomia founding team

## Context
Tenants sell products (and later bookings, donations and courses) to their own customers. [D-2](../product/OPEN-DECISIONS.md#d-2--commission-model-for-tenant-sales) asked whether tenants connect their own gateways (no commission), whether the platform collects with automatic splits, or whether the platform holds funds and pays out. The earlier recommendation was tenant-direct. That meant storing every tenant's gateway secret and running a webhook route per tenant, and it gave the platform no revenue from sales.

## Decision
Brandloomia collects **all** tenant payments through the **platform's Paystack account using split payments**. Each tenant gets a Paystack **subaccount** tied to its settlement bank account, with the platform commission set on it. Paystack settles the tenant's share directly to the tenant's bank account, so **we never hold tenant funds**. Tenants never connect their own gateways.

- Checkout calls Paystack *transaction initialize* with the tenant's `subaccount`. Customers can pay by card, bank transfer or USSD. Every order, booking or donation has its own reference (`BL-ORD-…`, `BL-BKG-…`, `BL-DON-…`), and that reference is how a payment is matched.
- The commission rate comes from the tenant's plan (`Plan.commissionBps`).
- All Paystack webhooks, for platform billing and tenant sales, arrive at **one route**: `/webhooks/paystack`. The tenant is found from our reference.
- **Dedicated virtual accounts per tenant are deferred to v1.1.** The schema already allows them: a `Payment` may have no order, booking or donation, which covers transfers that arrive without our reference.

## Options considered
| Option | Pros | Cons |
|---|---|---|
| A. Tenant-direct (tenant's own gateway) | Simple money flow; no commission handling | We store and protect every tenant's gateway secrets; a webhook route and signature secret per tenant; no sales revenue; tenants must open gateway accounts themselves |
| **B. Paystack split payments** | One gateway integration and one webhook secret; Paystack splits automatically; we don't hold funds; commission revenue; tenants only add a bank account | Depends on Paystack (and its supported countries/currencies); onboarding needs bank verification and subaccount creation; refunds and reporting go through the platform account |
| C. Platform collects, pays out later | Full control | Holding customer funds likely needs licensing and legal review, plus payout operations and disputes. Rejected. |

## Consequences
- **Removed:** `TenantGateway`, per-tenant gateway credentials and `/webhooks/tenant/:tenantId/:provider`.
- **Added:**
  - `TenantPayoutAccount`: bank details resolved by Paystack, plus the subaccount code. Tenant-owned, with RLS.
  - `Payment`: gross amount, commission, Paystack fee and the tenant's share.
  - `Refund` and `Settlement`.
  - `Plan.commissionBps`.
  - `WebhookEvent.tenantId`, which is nullable.
- **Selling needs a verified payout account.** Checkout is blocked with a 422 until the tenant's `TenantPayoutAccount` is `verified` and has a subaccount code.
- **Refunds go through the platform's Paystack account.** Paystack recovers them from the tenant's future settlements. Our records live in `Refund`.
- **One webhook handler** now has to route each event by reference prefix to billing, orders, bookings or donations. The idempotency rules are unchanged: `WebhookEvent (provider, eventId)` and `Payment (provider, providerRef)` are unique.
- **Only platform Paystack keys are secrets.** They're managed by admins (ADM-3) and encrypted at rest. There are no tenant secrets to store.
- **This effectively settles D-1 too**, since the platform's Paystack account is used for both flows. D-1 still needs a recorded decision.
- **Platform commission moves from v1.1 to v1** (BILL-7), because every sale now carries it.
