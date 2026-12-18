import type { NextRequest } from "next/server";
import { apiHandler, ok, requirePermission, parsePagination, pageMeta } from "@/lib/api";
import { prisma } from "@/lib/prisma";
import { plain } from "@/lib/serialize";
import type { NotificationStatus, Prisma } from "@prisma/client";

export const dynamic = "force-dynamic";

export const GET = apiHandler(async (req: NextRequest) => {
  await requirePermission("notifications.read");
  const sp = req.nextUrl.searchParams;
  const { page, limit, skip, take } = parsePagination(sp, 20, 100);
  const where: Prisma.NotificationLogWhereInput = {};
  if (sp.get("status")) where.status = sp.get("status") as NotificationStatus;
  if (sp.get("search")) {
    where.OR = [
      { recipientPhone: { contains: sp.get("search") as string } },
      { recipientName: { contains: sp.get("search") as string, mode: "insensitive" } },
      { templateKey: { contains: sp.get("search") as string, mode: "insensitive" } },
    ];
  }
  const [total, items] = await Promise.all([
    prisma.notificationLog.count({ where }),
    prisma.notificationLog.findMany({ where, orderBy: { createdAt: "desc" }, skip, take }),
  ]);
  return ok(plain(items), { meta: pageMeta(total, page, limit) });
});
