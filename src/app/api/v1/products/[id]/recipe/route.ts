import type { NextRequest } from "next/server";
import { apiHandler, ok, readJson, requirePermission, ApiError, getClientIp } from "@/lib/api";
import { recipeSchema } from "@/lib/validation";
import { prisma } from "@/lib/prisma";
import { computeRecipeCostPerUnit, getRecipePayload } from "@/lib/recipe";
import { round2, toNum } from "@/lib/format";
import { plain } from "@/lib/serialize";
import { writeAudit } from "@/lib/audit";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

export const GET = apiHandler(async (_req: NextRequest, ctx: Ctx) => {
  await requirePermission("products.read");
  const { id } = await ctx.params;
  return ok(plain(await getRecipePayload(id)));
});

export const PUT = apiHandler(async (req: NextRequest, ctx: Ctx) => {
  const session = await requirePermission("products.write");
  const { id } = await ctx.params;
  const body = await readJson(req, recipeSchema);
  const product = await prisma.product.findFirst({ where: { id, deletedAt: null } });
  if (!product) throw new ApiError("Produk tidak ditemukan.", 404, "PRODUCT_NOT_FOUND");

  // Validasi duplikat bahan
  const ids = body.items.map((i) => i.ingredientId);
  if (new Set(ids).size !== ids.length) throw new ApiError("Bahan baku yang sama tidak boleh dipilih dua kali.", 422, "DUPLICATE_INGREDIENT");

  const ingredients = await prisma.ingredient.findMany({ where: { id: { in: ids }, deletedAt: null } });
  if (ingredients.length !== ids.length) throw new ApiError("Ada bahan baku yang tidak ditemukan.", 422, "INGREDIENT_NOT_FOUND");
  const units = await prisma.unit.findMany({ where: { id: { in: body.items.map((i) => i.unitId) } } });
  if (units.length !== new Set(body.items.map((i) => i.unitId)).size) throw new ApiError("Ada satuan yang tidak ditemukan.", 422, "UNIT_NOT_FOUND");

  const costMap = new Map(ingredients.map((i) => [i.id, toNum(i.costPerUnit)]));
  const computedHpp = computeRecipeCostPerUnit(
    body.items.map((i) => ({ quantity: i.quantity, ingredient: { costPerUnit: costMap.get(i.ingredientId) ?? 0 } })),
    body.yieldQty
  );

  await prisma.$transaction(async (tx) => {
    const existing = await tx.recipe.findUnique({ where: { productId: id } });
    if (existing) {
      await tx.recipe.update({ where: { id: existing.id }, data: { name: body.name, yieldQty: body.yieldQty, notes: body.notes || null, isActive: body.isActive && body.items.length > 0 } });
      await tx.recipeItem.deleteMany({ where: { recipeId: existing.id } });
      if (body.items.length > 0) {
        await tx.recipeItem.createMany({ data: body.items.map((i) => ({ recipeId: existing.id, ingredientId: i.ingredientId, quantity: i.quantity, unitId: i.unitId })) });
      }
    } else if (body.items.length > 0) {
      await tx.recipe.create({
        data: {
          productId: id, name: body.name, yieldQty: body.yieldQty, notes: body.notes || null, isActive: body.isActive,
          items: { create: body.items.map((i) => ({ ingredientId: i.ingredientId, quantity: i.quantity, unitId: i.unitId })) },
        },
      });
    }
    if (body.items.length > 0 && body.isActive) {
      // HPP otomatis diterapkan ke harga modal produk
      await tx.product.update({ where: { id }, data: { priceCost: round2(computedHpp) } });
    }
  });

  await writeAudit({
    userId: session.id, userName: session.name, action: "RECIPE_SAVE", entity: "recipe", entityId: id,
    after: { items: body.items.length, hpp: computedHpp }, ip: getClientIp(req),
  });
  return ok(plain(await getRecipePayload(id)));
});

export const DELETE = apiHandler(async (req: NextRequest, ctx: Ctx) => {
  const session = await requirePermission("products.write");
  const { id } = await ctx.params;
  const existing = await prisma.recipe.findUnique({ where: { productId: id } });
  if (!existing) throw new ApiError("Resep tidak ditemukan.", 404, "RECIPE_NOT_FOUND");
  await prisma.recipe.delete({ where: { id: existing.id } });
  await writeAudit({ userId: session.id, userName: session.name, action: "RECIPE_DELETE", entity: "recipe", entityId: id, ip: getClientIp(req) });
  return ok({ deleted: true });
});
