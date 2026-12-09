// Append-only audit trail for sensitive actions (SECURITY.md). AuditLog is a platform table;
// the app role can INSERT but not UPDATE or DELETE it.
import { getPrisma, type ActorType, type Prisma } from '@brandloomia/db';

export interface AuditEntry {
  action: string; // "<area>.<thing>.<verb>", e.g. "tenant.gateway.updated"
  actorType: ActorType;
  actorId?: string | null;
  tenantId?: string | null;
  targetType?: string;
  targetId?: string;
  metadata?: Prisma.InputJsonObject; // IDs and facts — never secrets or personal data
  ip?: string;
}

/** Pass `tx` to write the audit row in the same transaction as the change. */
export async function writeAuditLog(
  entry: AuditEntry,
  tx: Pick<Prisma.TransactionClient, 'auditLog'> = getPrisma(),
): Promise<void> {
  await tx.auditLog.create({ data: { ...entry, metadata: entry.metadata ?? {} } });
}
