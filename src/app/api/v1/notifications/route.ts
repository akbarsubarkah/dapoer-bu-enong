import type { NextRequest } from "next/server";
import { z } from "zod";
import { apiHandler, ok, readJson, requirePermission } from "@/lib/api";
import { prisma } from "@/lib/prisma";
import { plain } from "@/lib/serialize";

export const dynamic = "force-dynamic";

export const GET = apiHandler(async (req: NextRequest) => {
  const session = await requirePermission("notifications.read");
  const unreadOnly = req.nextUrl.searchParams.get("unread") === "1";
  const where = { AND: [{ OR: [{ userId: null }, { userId: session.id }] }, ...(unreadOnly ? [{ isRead: false }] : [])] };
  const [items, unreadCount] = await Promise.all([
    prisma.notification.findMany({ where, orderBy: { createdAt: "desc" }, take: 60 }),
    prisma.notification.count({ where: { AND: [{ OR: [{ userId: null }, { userId: session.id }] }, { isRead: false }] } }),
  ]);
  return ok(plain(items), { meta: { unreadCount, total: items.length } });
});

const patchSchema = z.object({ ids: z.array(z.string().uuid()).max(200).optional(), all: z.boolean().optional() }).refine((d) => d.all || (d.ids && d.ids.length > 0), { message: "Pilih notifikasi yang ditandai" });

export const PATCH = apiHandler(async (req: NextRequest) => {
  const session = await requirePermission("notifications.read");
  const body = await readJson(req, patchSchema);
  const where = body.all ? { isRead: false, OR: [{ userId: null }, { userId: session.id }] } : { id: { in: body.ids || [] }, OR: [{ userId: null }, { userId: session.id }] };
  const result = await prisma.notification.updateMany({ where, data: { isRead: true } });
  return ok({ updated: result.count });
});
