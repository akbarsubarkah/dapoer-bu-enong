import type { NextRequest } from "next/server";
import { apiHandler, ok, readJson, requirePermission, ApiError, getClientIp } from "@/lib/api";
import { ingredientUpdateSchema } from "@/lib/validation";
import { prisma } from "@/lib/prisma";
import { plain } from "@/lib/serialize";
import { writeAudit } from "@/lib/audit";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

export const PATCH = apiHandler(async (req: NextRequest, ctx: Ctx) => {
  const session = await requirePermission("inventory.write");
  const { id } = await ctx.params;
  const existing = await prisma.ingredient.findFirst({ where: { id, deletedAt: null } });
  if (!existing) throw new ApiError("Bahan baku tidak ditemukan.", 404, "INGREDIENT_NOT_FOUND");
  const body = await readJson(req, ingredientUpdateSchema);
  if (body.unitId) {
    const unit = await prisma.unit.findUnique({ where: { id: body.unitId } });
    if (!unit) throw new ApiError("Satuan tidak ditemukan.", 422, "UNIT_NOT_FOUND");
  }
  if (body.sku && body.sku !== existing.sku) {
    const dup = await prisma.ingredient.findUnique({ where: { sku: body.sku } });
    if (dup && dup.id !== id) throw new ApiError("SKU bahan baku sudah digunakan.", 409, "SKU_TAKEN");
  }
  const updated = await prisma.$transaction(async (tx) => {
    const data: Record<string, unknown> = {};
    for (const f of ["name", "sku", "unitId", "costPerUnit", "minStock", "isActive"] as const) {
      if (body[f] !== undefined) data[f] = body[f];
    }
    const ing = await tx.ingredient.update({ where: { id }, data });
    if (body.minStock !== undefined) {
      await tx.inventoryBalance.upsert({
        where: { ingredientId: id },
        update: { minStock: body.minStock },
        create: { itemType: "INGREDIENT", ingredientId: id, quantity: 0, minStock: body.minStock },
      });
    }
    return ing;
  });
  await writeAudit({ userId: session.id, userName: session.name, action: "INGREDIENT_UPDATE", entity: "ingredient", entityId: id, before: { name: existing.name }, after: body, ip: getClientIp(req) });
  return ok(plain(updated));
});

export const DELETE = apiHandler(async (req: NextRequest, ctx: Ctx) => {
  const session = await requirePermission("inventory.write");
  const { id } = await ctx.params;
  const existing = await prisma.ingredient.findFirst({ where: { id, deletedAt: null } });
  if (!existing) throw new ApiError("Bahan baku tidak ditemukan.", 404, "INGREDIENT_NOT_FOUND");
  const used = await prisma.recipeItem.count({ where: { ingredientId: id, recipe: { isActive: true } } });
  if (used > 0) throw new ApiError("Bahan baku masih dipakai di resep aktif. Hapus dari resep terlebih dahulu.", 409, "INGREDIENT_IN_USE");
  await prisma.ingredient.update({ where: { id }, data: { deletedAt: new Date(), isActive: false } });
  await writeAudit({ userId: session.id, userName: session.name, action: "INGREDIENT_DELETE", entity: "ingredient", entityId: id, before: { name: existing.name }, ip: getClientIp(req) });
  return ok({ deleted: true });
});
