import { prisma } from "./prisma";

export async function writeAudit(entry: {
  userId?: string | null;
  userName?: string | null;
  action: string;
  entity: string;
  entityId?: string | null;
  before?: unknown;
  after?: unknown;
  ip?: string | null;
  userAgent?: string | null;
}): Promise<void> {
  try {
    await prisma.auditLog.create({
      data: {
        userId: entry.userId || null,
        userName: entry.userName || null,
        action: entry.action,
        entity: entry.entity,
        entityId: entry.entityId || null,
        before: (entry.before ?? undefined) as never,
        after: (entry.after ?? undefined) as never,
        ip: entry.ip || null,
        userAgent: entry.userAgent || null,
      },
    });
  } catch (e) {
    console.error("[audit] gagal menulis audit log", e);
  }
}
