import { getPrisma, Prisma } from '@brandloomia/db';
import { RESERVED_SLUGS, TenantSlug, type CreateTenantInput, type RenameSlugResponse, type SlugAvailability } from '@brandloomia/shared';
import { writeAuditLog } from '../../lib/audit.js';
import type { ServiceContext } from '../../lib/context.js';
import { AppError } from '../../lib/errors.js';
import { normalizeHost } from '../../lib/hosts.js';
import { enforce, LIMITS } from '../../lib/limiter.js';
import { invalidateHostCache } from '../../lib/tenant-resolver.js';
import { startTrial } from '../../lib/trial.js';

const REDIRECT_DAYS = 90;
const TAKEN = (field: string) =>
  new AppError('CONFLICT', 'That address is already taken', { fieldErrors: { [field]: ['That address is already taken'] } });

/** In use, or given up by another business less than 90 days ago (DOMAINS-AND-TLS.md#slug-rename-ten-3). */
async function slugTaken(db: Pick<Prisma.TransactionClient, 'tenant' | 'slugRedirect'>, slug: string, forTenantId?: string): Promise<boolean> {
  if (await db.tenant.findUnique({ where: { slug }, select: { id: true } })) return true;
  const held = await db.slugRedirect.findUnique({ where: { slug }, select: { tenantId: true, expiresAt: true } });
  return held !== null && held.tenantId !== forTenantId && held.expiresAt > new Date();
}

/** TEN-3. Links to the old address keep working through the redirect. */
export async function renameSlug(ctx: ServiceContext, slug: string, rootDomain: string): Promise<RenameSlugResponse> {
  const old = ctx.tenant.slug;
  if (slug === old) return { slug };
  if (await slugTaken(getPrisma(), slug, ctx.tenant.id)) throw TAKEN('slug');
  await enforce(LIMITS.slugRenamesPerTenant, ctx.tenant.id);

  const root = normalizeHost(rootDomain);
  const expiresAt = new Date(Date.now() + REDIRECT_DAYS * 86_400_000);
  try {
    await getPrisma().$transaction(async (tx) => {
      // Matching the old slug makes a second, simultaneous rename fail instead of losing a redirect.
      const { count } = await tx.tenant.updateMany({ where: { id: ctx.tenant.id, slug: old }, data: { slug } });
      if (count === 0) throw new AppError('CONFLICT', 'The address was just changed. Refresh and try again.');
      // Free the new address if it is this business's own old one, or its 90 days are over.
      await tx.slugRedirect.deleteMany({ where: { slug, OR: [{ tenantId: ctx.tenant.id }, { expiresAt: { lte: new Date() } }] } });
      if (await tx.slugRedirect.findUnique({ where: { slug }, select: { id: true } })) throw TAKEN('slug');
      await tx.domain.updateMany({ where: { tenantId: ctx.tenant.id, type: 'subdomain' }, data: { host: `${slug}.${root}` } });
      await tx.slugRedirect.upsert({
        where: { slug: old },
        update: { tenantId: ctx.tenant.id, expiresAt },
        create: { slug: old, tenantId: ctx.tenant.id, expiresAt },
      });
      await writeAuditLog(
        { action: 'tenant.slug.changed', actorType: 'user', actorId: ctx.user?.id ?? null, tenantId: ctx.tenant.id, targetType: 'Tenant', targetId: ctx.tenant.id, metadata: { from: old, to: slug }, ip: ctx.ip },
        tx,
      );
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') throw TAKEN('slug');
    throw error;
  }
  invalidateHostCache(`${old}.${root}`);
  invalidateHostCache(`${slug}.${root}`);
  return { slug };
}

export async function checkSlugAvailability(raw: string): Promise<SlugAvailability> {
  const slug = raw.trim().toLowerCase();
  if (RESERVED_SLUGS.has(slug)) return { slug, available: false, reason: 'reserved' };
  if (!TenantSlug.safeParse(slug).success) return { slug, available: false, reason: 'invalid' };
  return (await slugTaken(getPrisma(), slug)) ? { slug, available: false, reason: 'taken' } : { slug, available: true };
}

/**
 * TEN-1: creates the tenant, its {slug}.<root> subdomain, its Site and the owner membership,
 * inside the caller's transaction. Site is tenant-owned (RLS), so app.tenant_id is set for it.
 */
export async function createTenantForOwner(
  tx: Prisma.TransactionClient,
  input: CreateTenantInput,
  owner: { userId: string; ip?: string },
  rootDomain: string,
  /** Who to record in the audit log when it isn't the owner (an admin creating it for them). */
  auditActor?: { actorType: 'admin'; actorId: string; ip: string },
) {
  if (await slugTaken(tx, input.slug)) throw TAKEN('tenant.slug');

  const tenant = await tx.tenant.create({
    data: {
      slug: input.slug,
      name: input.name,
      domains: {
        create: {
          host: `${input.slug}.${normalizeHost(rootDomain)}`,
          type: 'subdomain',
          status: 'verified',
          isPrimary: true,
        },
      },
      members: { create: { userId: owner.userId, role: 'owner' } },
    },
    select: { id: true, slug: true, name: true },
  });

  await tx.$executeRaw`SELECT set_config('app.tenant_id', ${tenant.id}, TRUE)`;
  await tx.site.create({ data: { tenantId: tenant.id } });
  // No free plan: every new business starts on a trial (lib/trial.ts).
  const trial = await startTrial(tx, tenant.id);

  await writeAuditLog(
    {
      action: 'tenant.created',
      actorType: auditActor?.actorType ?? 'user',
      actorId: auditActor?.actorId ?? owner.userId,
      tenantId: tenant.id,
      targetType: 'Tenant',
      targetId: tenant.id,
      metadata: { slug: tenant.slug, trialPlanKey: trial?.planKey ?? null, ownerId: owner.userId },
      ...(auditActor ? { ip: auditActor.ip } : owner.ip ? { ip: owner.ip } : {}),
    },
    tx,
  );
  return tenant;
}
