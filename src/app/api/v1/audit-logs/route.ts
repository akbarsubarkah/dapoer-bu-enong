import type { NextRequest } from "next/server";
import { apiHandler, ok, requirePermission, parsePagination, pageMeta } from "@/lib/api";
import { prisma } from "@/lib/prisma";
import { plain } from "@/lib/serialize";

export const dynamic = "force-dynamic";

export const GET = apiHandler(async (req: NextRequest) => {
  await requirePermission("audit.read");
  const sp = req.nextUrl.searchParams;
  const { page, limit, skip, take } = parsePagination(sp, 25, 100);
  const where = sp.get("entity") ? { entity: sp.get("entity") as string } : {};
  const [total, items] = await Promise.all([
    prisma.auditLog.count({ where }),
    prisma.auditLog.findMany({ where, orderBy: { createdAt: "desc" }, skip, take }),
  ]);
  return ok(plain(items), { meta: pageMeta(total, page, limit) });
});
