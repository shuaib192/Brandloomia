import { getPrisma } from '@brandloomia/db';
import {
  toPage,
  type ContactMessageList,
  type ContactMessageListQuery,
  type ContactMessageResponse,
  type ContactMessageStatus,
  type SendContactMessageInput,
} from '@brandloomia/shared';
import type { ServiceContext } from '../../lib/context.js';
import { AppError } from '../../lib/errors.js';
import { enforce, LIMITS } from '../../lib/limiter.js';
import { enqueue } from '../../lib/queue.js';

const NOT_FOUND = () => new AppError('NOT_FOUND', 'Not found');
const SELECT = { id: true, name: true, email: true, phone: true, message: true, status: true, createdAt: true } as const;

function toResponse(row: Omit<ContactMessageResponse, 'createdAt'> & { createdAt: Date }): ContactMessageResponse {
  return { ...row, createdAt: row.createdAt.toISOString() };
}

/** A visitor's message: saved for the dashboard, and the owner is told by email. */
export async function sendContactMessage(ctx: ServiceContext, input: SendContactMessageInput, appUrl: string): Promise<void> {
  const site = await ctx.db.site.findFirst({ select: { status: true } });
  if (site?.status !== 'published') throw NOT_FOUND();
  if (input.website) return; // a bot: let it think it worked
  await enforce(LIMITS.contactPerIp, `${ctx.tenant.id}:${ctx.ip}`);
  await enforce(LIMITS.contactPerTenant, ctx.tenant.id);

  await ctx.db.contactMessage.create({
    data: { tenantId: ctx.tenant.id, name: input.name, email: input.email, phone: input.phone || null, message: input.message },
  });

  // The owner's own confirmed address, never one typed into the site: that could be anybody's.
  const owner = await getPrisma().tenantMember.findFirst({
    where: { tenantId: ctx.tenant.id, role: 'owner', user: { emailVerifiedAt: { not: null } } },
    select: { user: { select: { email: true } } },
  });
  if (!owner) return;
  const phone = input.phone ? `\nPhone: ${input.phone}` : '';
  await enqueue(
    'email.send',
    {
      to: owner.user.email,
      subject: `New message on your ${ctx.tenant.name} website`,
      text: `From: ${input.name}\nEmail: ${input.email}${phone}\n\n${input.message}\n\nTo answer, write to ${input.email}. All your messages: ${appUrl}/dashboard/messages`,
    },
    { removeOnComplete: true },
  );
}

export async function listContactMessages(ctx: ServiceContext, query: ContactMessageListQuery): Promise<ContactMessageList> {
  const rows = await ctx.db.contactMessage.findMany({
    where: query.status ? { status: query.status } : {},
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    take: query.limit + 1,
    ...(query.cursor ? { cursor: { id: query.cursor }, skip: 1 } : {}),
    select: SELECT,
  });
  const page = toPage(rows, query.limit);
  return { items: page.items.map(toResponse), nextCursor: page.nextCursor };
}

export async function updateContactMessage(ctx: ServiceContext, id: string, status: ContactMessageStatus): Promise<ContactMessageResponse> {
  const { count } = await ctx.db.contactMessage.updateMany({ where: { id }, data: { status } });
  if (count === 0) throw NOT_FOUND();
  return toResponse(await ctx.db.contactMessage.findFirstOrThrow({ where: { id }, select: SELECT }));
}

export async function deleteContactMessage(ctx: ServiceContext, id: string): Promise<void> {
  const { count } = await ctx.db.contactMessage.deleteMany({ where: { id } });
  if (count === 0) throw NOT_FOUND();
}
