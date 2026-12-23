// Settlement bank account and Paystack subaccount (SHOP-9, ADR-0007,
// PAYMENTS.md#tenant-payout-onboarding). Owner-only; every change is audited.
//
// The subaccount's percentage is set from the plan when it is created or changed, but each sale
// sends its commission as `transaction_charge` (storefront checkout), so a plan change never has
// to touch the subaccount.
import { getPrisma, withTenantTransaction } from '@brandloomia/db';
import type { BankAccountInput, BankList, PayoutAccountResponse } from '@brandloomia/shared';
import type { ServiceContext } from '../../lib/context.js';
import { writeAuditLog } from '../../lib/audit.js';
import { AppError } from '../../lib/errors.js';
import { GatewayError, type PaymentGateway } from '../../payments/gateway.js';

const BANKS_TTL_MS = 24 * 60 * 60 * 1000;
const banksCache = new Map<string, { banks: BankList['items']; expiresAt: number }>();

export function requireGateway(gateway: PaymentGateway | null): PaymentGateway {
  if (!gateway) throw new AppError('SERVICE_UNAVAILABLE', 'Payments are not configured');
  return gateway;
}

function providerDown(ctx: ServiceContext, err: unknown, what: string): never {
  ctx.log.error({ err }, `paystack ${what} failed`);
  throw new AppError('SERVICE_UNAVAILABLE', 'The payment provider is not available right now. Please try again.');
}

export async function listBanks(ctx: ServiceContext, gateway: PaymentGateway | null): Promise<BankList> {
  const gw = requireGateway(gateway);
  const currency = ctx.tenant.currency;
  const cached = banksCache.get(currency);
  if (cached && cached.expiresAt > Date.now()) return { items: cached.banks };
  try {
    const banks = (await gw.listBanks(currency)).sort((a, b) => a.name.localeCompare(b.name));
    banksCache.set(currency, { banks, expiresAt: Date.now() + BANKS_TTL_MS });
    return { items: banks };
  } catch (err) {
    return providerDown(ctx, err, 'bank list');
  }
}

/** Paystack's name for the account. A 4xx from Paystack means the account doesn't exist. */
export async function resolveAccount(ctx: ServiceContext, gateway: PaymentGateway | null, input: BankAccountInput): Promise<{ accountName: string; accountLast4: string }> {
  const gw = requireGateway(gateway);
  try {
    const { accountName } = await gw.resolveAccount(input.bankCode, input.accountNumber);
    return { accountName, accountLast4: input.accountNumber.slice(-4) };
  } catch (err) {
    if (err instanceof GatewayError && err.status !== undefined && err.status >= 400 && err.status < 500) {
      throw new AppError('VALIDATION_FAILED', "We couldn't find this account. Check the bank and account number.", {
        fieldErrors: { accountNumber: ['Account not found at this bank'] },
      });
    }
    return providerDown(ctx, err, 'account resolve');
  }
}

/** The plan's commission as Paystack's percentage_charge (250 bps → 2.5). */
export async function commissionBps(planKey: string | null): Promise<number> {
  if (!planKey) return 0;
  const plan = await getPrisma().plan.findUnique({ where: { key: planKey }, select: { commissionBps: true } });
  return plan?.commissionBps ?? 0;
}

export async function getPayoutAccount(ctx: ServiceContext): Promise<PayoutAccountResponse> {
  const a = await ctx.db.tenantPayoutAccount.findFirst();
  if (!a) return { account: null, canAcceptPayments: false };
  return {
    account: {
      bankCode: a.bankCode,
      bankName: a.bankName,
      accountName: a.accountName,
      accountLast4: a.accountNumber.slice(-4),
      status: a.status,
      failureReason: a.failureReason,
      verifiedAt: a.verifiedAt?.toISOString() ?? null,
    },
    canAcceptPayments: a.status === 'verified' && a.paystackSubaccountCode !== null,
  };
}

/**
 * Resolves the account with Paystack, then creates the subaccount (or points the existing one
 * at the new account). Only a fully set-up account is stored as `verified`.
 */
export async function setPayoutAccount(ctx: ServiceContext, gateway: PaymentGateway | null, input: BankAccountInput): Promise<PayoutAccountResponse> {
  const gw = requireGateway(gateway);
  const { accountName } = await resolveAccount(ctx, gw, input);
  const banks = await listBanks(ctx, gw).catch(() => ({ items: [] }));
  const bankName = banks.items.find((b) => b.code === input.bankCode)?.name ?? null;
  const existing = await ctx.db.tenantPayoutAccount.findFirst({ select: { paystackSubaccountCode: true } });

  const subaccount = {
    businessName: ctx.tenant.name,
    bankCode: input.bankCode,
    accountNumber: input.accountNumber,
    percentageCharge: (await commissionBps(ctx.entitlement.planKey)) / 100,
  };
  let subaccountCode: string;
  try {
    if (existing?.paystackSubaccountCode) {
      await gw.updateSubaccount(existing.paystackSubaccountCode, subaccount);
      subaccountCode = existing.paystackSubaccountCode;
    } else {
      subaccountCode = (await gw.createSubaccount(subaccount)).subaccountCode;
    }
  } catch (err) {
    return providerDown(ctx, err, 'subaccount');
  }

  const now = new Date();
  const fields = {
    bankCode: input.bankCode,
    bankName,
    accountNumber: input.accountNumber,
    accountName,
    currency: ctx.tenant.currency,
    paystackSubaccountCode: subaccountCode,
    status: 'verified' as const,
    failureReason: null,
    verifiedAt: now,
  };
  await withTenantTransaction(ctx.tenant.id, async (tx) => {
    await tx.tenantPayoutAccount.upsert({ where: { tenantId: ctx.tenant.id }, create: { tenantId: ctx.tenant.id, ...fields }, update: fields });
    await writeAuditLog(
      {
        action: existing ? 'payout_account.updated' : 'payout_account.created',
        actorType: 'user',
        actorId: ctx.user?.id ?? null,
        tenantId: ctx.tenant.id,
        targetType: 'payout_account',
        metadata: { bankCode: input.bankCode, accountLast4: input.accountNumber.slice(-4) },
        ip: ctx.ip,
      },
      tx,
    );
  });
  ctx.log.info({ tenantId: ctx.tenant.id }, 'payout account set');
  return getPayoutAccount(ctx);
}
