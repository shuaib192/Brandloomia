// Order emails (SHOP-10), branded with the store's logo and primary colour (MVP-SCOPE: "tenant
// and customer receive order emails branded with the tenant's logo and color"). Branding comes
// from the published site, which is what customers have seen. Each email is deduped by job id,
// so a re-delivered webhook never sends twice.
import { forTenant, getPrisma } from '@brandloomia/db';
import { formatMinor, jobId, LiveSnapshot, SiteTheme } from '@brandloomia/shared';
import type { FastifyBaseLogger } from 'fastify';
import { enqueue } from '../../lib/queue.js';

interface Brand {
  name: string;
  color: string;
  logoUrl: string | null;
}

interface OrderForEmail {
  id: string;
  number: number;
  email: string;
  name: string;
  currency: string;
  subtotalMinor: number;
  shippingMinor: number;
  totalMinor: number;
  trackingNumber: string | null;
  items: { name: string; variantName: string | null; quantity: number; totalMinor: number }[];
}

const escape = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] ?? c);

async function brandOf(tenantId: string): Promise<Brand> {
  const [tenant, site] = await Promise.all([
    getPrisma().tenant.findUniqueOrThrow({ where: { id: tenantId }, select: { name: true } }),
    forTenant(tenantId).site.findFirst({ select: { theme: true, liveSnapshot: true } }),
  ]);
  const live = LiveSnapshot.safeParse(site?.liveSnapshot);
  if (live.success) {
    const logoId = live.data.theme.logo?.mediaId;
    return { name: tenant.name, color: live.data.theme.primaryColor, logoUrl: (logoId && live.data.media[logoId]?.url) || null };
  }
  const theme = SiteTheme.catch(SiteTheme.parse({})).parse(site?.theme ?? {});
  return { name: tenant.name, color: theme.primaryColor, logoUrl: null };
}

function itemLines(o: OrderForEmail): string[] {
  return [
    ...o.items.map((i) => `${i.quantity} × ${i.name}${i.variantName ? ` (${i.variantName})` : ''}: ${formatMinor(i.totalMinor, o.currency)}`),
    `Subtotal: ${formatMinor(o.subtotalMinor, o.currency)}`,
    ...(o.shippingMinor ? [`Delivery: ${formatMinor(o.shippingMinor, o.currency)}`] : []),
    `Total: ${formatMinor(o.totalMinor, o.currency)}`,
  ];
}

/** A simple, inline-styled layout (email clients ignore <style>). */
function layout(brand: Brand, heading: string, paragraphs: string[], lines: string[]): string {
  const header = brand.logoUrl
    ? `<img src="${escape(brand.logoUrl)}" alt="${escape(brand.name)}" style="max-height:48px;max-width:200px">`
    : `<span style="font-size:20px;font-weight:bold;color:#ffffff">${escape(brand.name)}</span>`;
  return [
    '<!doctype html><html><body style="margin:0;background:#f4f4f5;font-family:Arial,Helvetica,sans-serif;color:#111827">',
    '<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:24px">',
    '<table role="presentation" width="560" cellpadding="0" cellspacing="0" style="background:#ffffff;border-radius:8px;overflow:hidden">',
    `<tr><td style="background:${brand.logoUrl ? '#ffffff' : brand.color};padding:20px 24px;border-bottom:4px solid ${brand.color}">${header}</td></tr>`,
    `<tr><td style="padding:24px"><h1 style="margin:0 0 16px;font-size:20px;color:${brand.color}">${escape(heading)}</h1>`,
    ...paragraphs.map((p) => `<p style="margin:0 0 12px;line-height:1.5">${escape(p)}</p>`),
    lines.length ? `<table role="presentation" width="100%" style="margin-top:12px;border-top:1px solid #e5e7eb">${lines.map((l) => `<tr><td style="padding:6px 0;border-bottom:1px solid #f3f4f6">${escape(l)}</td></tr>`).join('')}</table>` : '',
    '</td></tr></table></td></tr></table></body></html>',
  ].join('');
}

async function send(
  tenantId: string,
  to: string,
  subject: string,
  brand: Brand,
  heading: string,
  paragraphs: string[],
  lines: string[],
  dedupe: string,
  log: FastifyBaseLogger,
): Promise<void> {
  try {
    await enqueue(
      'email.send',
      { to, subject, tenantId, text: [...paragraphs, '', ...lines].join('\n'), html: layout(brand, heading, paragraphs, lines) },
      { jobId: dedupe },
    );
  } catch (err) {
    log.error({ err, tenantId }, 'could not enqueue order email');
  }
}

async function ownerEmails(tenantId: string): Promise<string[]> {
  const owners = await getPrisma().tenantMember.findMany({ where: { tenantId, role: 'owner' }, select: { user: { select: { email: true } } } });
  return owners.map((o) => o.user.email);
}

/** After payment: a confirmation to the customer and a new-order note to the owners. */
export async function sendOrderPaidEmails(tenantId: string, order: OrderForEmail, needsAttention: boolean, log: FastifyBaseLogger): Promise<void> {
  const brand = await brandOf(tenantId);
  const lines = itemLines(order);
  await send(
    tenantId,
    order.email,
    `Order #${order.number} confirmed: ${brand.name}`,
    brand,
    `Thank you, ${order.name}!`,
    [`We've received your payment for order #${order.number}.`, "We'll email you when it's on its way."],
    lines,
    jobId('order-paid', order.id, 'customer'),
    log,
  );
  for (const email of await ownerEmails(tenantId)) {
    await send(
      tenantId,
      email,
      `New order #${order.number}: ${formatMinor(order.totalMinor, order.currency)}${needsAttention ? ' (needs attention)' : ''}`,
      brand,
      `New order #${order.number}`,
      [
        `${order.name} (${order.email}) paid ${formatMinor(order.totalMinor, order.currency)}.`,
        ...(needsAttention ? ['Some items ran out of stock before payment arrived. Contact the customer before fulfilling this order.'] : []),
      ],
      lines,
      jobId('order-paid', order.id, email),
      log,
    );
  }
}

/** Customer updates when the store ships, delivers or cancels. */
export async function sendOrderStatusEmail(tenantId: string, order: OrderForEmail, status: 'shipped' | 'delivered' | 'cancelled', log: FastifyBaseLogger): Promise<void> {
  const brand = await brandOf(tenantId);
  const text = {
    shipped: { subject: `Order #${order.number} is on its way`, heading: 'Your order is on its way', body: [`Order #${order.number} has been sent.`, ...(order.trackingNumber ? [`Tracking number: ${order.trackingNumber}`] : [])] },
    delivered: { subject: `Order #${order.number} was delivered`, heading: 'Delivered', body: [`Order #${order.number} has been delivered. Enjoy!`] },
    cancelled: { subject: `Order #${order.number} was cancelled`, heading: 'Order cancelled', body: [`Order #${order.number} was cancelled. You have not been charged.`] },
  }[status];
  await send(tenantId, order.email, `${text.subject}: ${brand.name}`, brand, text.heading, text.body, itemLines(order), jobId('order-status', order.id, status), log);
}

/** PLANS-AND-GATING.md: over `ordersPerMonth` the order is still accepted; the owners are told once a month. */
export async function sendOrderLimitWarning(tenantId: string, limit: number, month: string, log: FastifyBaseLogger): Promise<void> {
  for (const email of await ownerEmails(tenantId)) {
    try {
      await enqueue(
        'email.send',
        {
          to: email,
          subject: "You've reached your plan's monthly order limit",
          text: `Your store has passed ${limit} paid orders this month, the limit on your plan. Orders are still being accepted, but please upgrade your plan to keep within it.`,
        },
        { jobId: jobId('orders-limit', tenantId, month, email) },
      );
    } catch (err) {
      log.error({ err, tenantId }, 'could not enqueue order limit warning');
    }
  }
}
