import { getPrisma, type Prisma } from '@brandloomia/db';
import { RESERVED_SLUGS, TenantSlug, type CreateTenantInput, type SlugAvailability } from '@brandloomia/shared';
import { writeAuditLog } from '../../lib/audit.js';
import { AppError } from '../../lib/errors.js';
import { normalizeHost } from '../../lib/hosts.js';
import { startTrial } from '../../lib/trial.js';

export async function checkSlugAvailability(raw: string): Promise<SlugAvailability> {
  const slug = raw.trim().toLowerCase();
  if (RESERVED_SLUGS.has(slug)) return { slug, available: false, reason: 'reserved' };
  if (!TenantSlug.safeParse(slug).success) return { slug, available: false, reason: 'invalid' };
  const taken = await getPrisma().tenant.findUnique({ where: { slug }, select: { id: true } });
  return taken ? { slug, available: false, reason: 'taken' } : { slug, available: true };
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
  if (await tx.tenant.findUnique({ where: { slug: input.slug }, select: { id: true } })) {
    throw new AppError('CONFLICT', 'That address is already taken', {
      fieldErrors: { 'tenant.slug': ['That address is already taken'] },
    });
  }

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
