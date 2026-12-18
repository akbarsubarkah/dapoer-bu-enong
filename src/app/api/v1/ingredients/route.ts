import type { NextRequest } from "next/server";
import { apiHandler, ok, readJson, requirePermission, ApiError, getClientIp } from "@/lib/api";
import { ingredientSchema } from "@/lib/validation";
import { prisma } from "@/lib/prisma";
import { toNum } from "@/lib/format";
import { stockIn } from "@/lib/stock-service";
import { plain } from "@/lib/serialize";
import { writeAudit } from "@/lib/audit";

export const dynamic = "force-dynamic";

export const GET = apiHandler(async () => {
  await requirePermission("inventory.read");
  const items = await prisma.ingredient.findMany({
    where: { deletedAt: null }, include: { unit: true, inventoryBalance: true }, orderBy: { name: "asc" },
  });
  return ok(plain(items.map((i) => ({
    id: i.id, name: i.name, sku: i.sku, unitId: i.unitId, unit: i.unit?.symbol || "", unitName: i.unit?.name || "",
    costPerUnit: toNum(i.costPerUnit), minStock: i.inventoryBalance ? toNum(i.inventoryBalance.minStock) : toNum(i.minStock),
    stockQty: i.inventoryBalance ? toNum(i.inventoryBalance.quantity) : 0, isActive: i.isActive, createdAt: i.createdAt,
  }))));
});

export const POST = apiHandler(async (req: NextRequest) => {
  const session = await requirePermission("inventory.write");
  const body = await readJson(req, ingredientSchema);
  const unit = await prisma.unit.findUnique({ where: { id: body.unitId } });
  if (!unit) throw new ApiError("Satuan tidak ditemukan.", 422, "UNIT_NOT_FOUND");
  if (body.sku) {
    const dup = await prisma.ingredient.findUnique({ where: { sku: body.sku } });
    if (dup) throw new ApiError("SKU bahan baku sudah digunakan.", 409, "SKU_TAKEN");
  }
  const created = await prisma.$transaction(async (tx) => {
    const ing = await tx.ingredient.create({
      data: { name: body.name.trim(), sku: body.sku, unitId: body.unitId, costPerUnit: body.costPerUnit, minStock: body.minStock, isActive: body.isActive },
    });
    if (body.initialStock > 0) {
      await stockIn(tx, {
        itemType: "INGREDIENT", ingredientId: ing.id, quantity: body.initialStock, unitCost: body.costPerUnit,
        movementType: "INITIAL", notes: "Stok awal bahan baku", createdById: session.id, minStock: body.minStock,
      });
    } else {
      await tx.inventoryBalance.create({ data: { itemType: "INGREDIENT", ingredientId: ing.id, quantity: 0, minStock: body.minStock } });
    }
    return ing;
  });
  await writeAudit({ userId: session.id, userName: session.name, action: "INGREDIENT_CREATE", entity: "ingredient", entityId: created.id, after: { name: created.name }, ip: getClientIp(req) });
  return ok(plain(created), { status: 201 });
});
