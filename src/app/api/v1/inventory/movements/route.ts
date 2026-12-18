import type { NextRequest } from "next/server";
import { apiHandler, ok, requirePermission, parsePagination, pageMeta, parseRange } from "@/lib/api";
import { prisma } from "@/lib/prisma";
import { plain } from "@/lib/serialize";
import type { MovementType, Prisma } from "@prisma/client";

export const dynamic = "force-dynamic";

export const GET = apiHandler(async (req: NextRequest) => {
  await requirePermission("inventory.read");
  const sp = req.nextUrl.searchParams;
  const { page, limit, skip, take } = parsePagination(sp, 25, 100);
  const { from, to } = parseRange(sp, 30);
  const where: Prisma.StockMovementWhereInput = { createdAt: { gte: from, lt: to } };
  const itemType = sp.get("itemType");
  if (itemType === "PRODUCT" || itemType === "INGREDIENT") where.itemType = itemType;
  if (sp.get("productId")) where.productId = sp.get("productId");
  if (sp.get("ingredientId")) where.ingredientId = sp.get("ingredientId");
  if (sp.get("movementType")) where.movementType = sp.get("movementType") as MovementType;
  if (sp.get("search")) {
    where.OR = [
      { notes: { contains: sp.get("search") as string, mode: "insensitive" } },
      { product: { name: { contains: sp.get("search") as string, mode: "insensitive" } } },
      { ingredient: { name: { contains: sp.get("search") as string, mode: "insensitive" } } },
    ];
  }
  const [total, rows] = await Promise.all([
    prisma.stockMovement.count({ where }),
    prisma.stockMovement.findMany({
      where, orderBy: { createdAt: "desc" }, skip, take,
      include: {
        product: { select: { name: true, unit: { select: { symbol: true } } } },
        ingredient: { select: { name: true, unit: { select: { symbol: true } } } },
        createdBy: { select: { name: true } },
      },
    }),
  ]);
  return ok(plain(rows), { meta: pageMeta(total, page, limit) });
});
