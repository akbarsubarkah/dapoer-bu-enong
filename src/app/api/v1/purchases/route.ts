import type { NextRequest } from "next/server";
import { apiHandler, ok, readJson, requirePermission, parsePagination, pageMeta, parseRange, ApiError, getClientIp } from "@/lib/api";
import { purchaseSchema } from "@/lib/validation";
import { prisma } from "@/lib/prisma";
import { nextDailyNumber } from "@/lib/order-service";
import { stockIn } from "@/lib/stock-service";
import { round2, toNum } from "@/lib/format";
import { plain } from "@/lib/serialize";
import { writeAudit } from "@/lib/audit";
import type { Prisma } from "@prisma/client";

export const dynamic = "force-dynamic";

const purchaseInclude = {
  supplier: { select: { id: true, name: true, phone: true } },
  createdBy: { select: { name: true } },
  items: { include: { ingredient: { select: { name: true, unit: { select: { symbol: true } } } } } },
} satisfies Prisma.PurchaseInclude;

export const GET = apiHandler(async (req: NextRequest) => {
  await requirePermission("purchases.read");
  const sp = req.nextUrl.searchParams;
  const { page, limit, skip, take } = parsePagination(sp, 20, 100);
  const { from, to } = parseRange(sp, 30);
  const where: Prisma.PurchaseWhereInput = { purchaseDate: { gte: from, lt: to } };
  if (sp.get("supplierId")) where.supplierId = sp.get("supplierId");
  if (sp.get("search")) {
    where.OR = [
      { purchaseNumber: { contains: sp.get("search") as string, mode: "insensitive" } },
      { notes: { contains: sp.get("search") as string, mode: "insensitive" } },
      { supplier: { name: { contains: sp.get("search") as string, mode: "insensitive" } } },
    ];
  }
  const [total, items, totalAgg] = await Promise.all([
    prisma.purchase.count({ where }),
    prisma.purchase.findMany({ where, orderBy: { purchaseDate: "desc" }, skip, take, include: purchaseInclude }),
    prisma.purchase.aggregate({ where, _sum: { total: true } }),
  ]);
  return ok(plain(items), {
    meta: { ...pageMeta(total, page, limit), totalAmount: toNum(totalAgg._sum.total), from: from.toISOString(), to: to.toISOString() },
  });
});

export const POST = apiHandler(async (req: NextRequest) => {
  const session = await requirePermission("purchases.write");
  const body = await readJson(req, purchaseSchema);
  if (body.supplierId) {
    const supplier = await prisma.supplier.findFirst({ where: { id: body.supplierId, deletedAt: null } });
    if (!supplier) throw new ApiError("Supplier tidak ditemukan.", 422, "SUPPLIER_NOT_FOUND");
  }
  const ingredientIds = [...new Set(body.items.map((i) => i.ingredientId))];
  const ingredients = await prisma.ingredient.findMany({ where: { id: { in: ingredientIds }, deletedAt: null } });
  if (ingredients.length !== ingredientIds.length) throw new ApiError("Ada bahan baku yang tidak ditemukan.", 422, "INGREDIENT_NOT_FOUND");

  const created = await prisma.$transaction(async (tx) => {
    const purchaseNumber = await nextDailyNumber(tx, "purchase", body.purchaseDate);
    const total = round2(body.items.reduce((acc, it) => acc + it.quantity * it.unitCost, 0));
    const purchase = await tx.purchase.create({
      data: {
        purchaseNumber, supplierId: body.supplierId, purchaseDate: body.purchaseDate, status: "RECEIVED",
        total, notes: body.notes || null, createdById: session.id,
        items: { create: body.items.map((it) => ({ ingredientId: it.ingredientId, quantity: it.quantity, unitCost: it.unitCost, subtotal: round2(it.quantity * it.unitCost) })) },
      },
    });
    for (const it of body.items) {
      await stockIn(tx, {
        itemType: "INGREDIENT", ingredientId: it.ingredientId, quantity: it.quantity, unitCost: it.unitCost,
        notes: `Pembelian ${purchaseNumber}`, referenceType: "PURCHASE", referenceId: purchase.id,
        createdById: session.id, movementType: "PURCHASE",
      });
    }
    return tx.purchase.findUniqueOrThrow({ where: { id: purchase.id }, include: purchaseInclude });
  }, { timeout: 30000 });

  await writeAudit({
    userId: session.id, userName: session.name, action: "PURCHASE_CREATE", entity: "purchase", entityId: created.id,
    after: { purchaseNumber: created.purchaseNumber, total: toNum(created.total), items: body.items.length }, ip: getClientIp(req),
  });
  return ok(plain(created), { status: 201 });
});
