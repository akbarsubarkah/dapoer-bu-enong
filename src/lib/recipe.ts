import type { Prisma } from "@prisma/client";
import { prisma } from "./prisma";
import { round2, toNum, type MoneyLike } from "./format";
import { ApiError } from "./errors";

type Db = Prisma.TransactionClient;

/** Biaya bahan baku per 1 unit produk sesuai resep. */
export function computeRecipeCostPerUnit(
  items: { quantity: MoneyLike; ingredient?: { costPerUnit: MoneyLike } | null }[],
  yieldQty: MoneyLike = 1
): number {
  const total = items.reduce((acc, it) => acc + toNum(it.quantity) * toNum(it.ingredient?.costPerUnit), 0);
  const y = toNum(yieldQty) > 0 ? toNum(yieldQty) : 1;
  return Math.round((total / y) * 10000) / 10000;
}

export type ProductWithRecipe = Prisma.ProductGetPayload<{
  include: { recipe: { include: { items: { include: { ingredient: true; unit: true } } } } };
}>;

/** HPP per unit: pakai resep aktif jika ada, jika tidak pakai priceCost produk. */
export function hppFromProduct(product: Pick<ProductWithRecipe, "priceCost" | "recipe">): number {
  const recipe = product.recipe;
  if (recipe && recipe.isActive && recipe.items.length > 0) {
    return computeRecipeCostPerUnit(recipe.items, recipe.yieldQty);
  }
  return toNum(product.priceCost);
}

export async function getProductWithRecipe(db: Db | typeof prisma, productId: string): Promise<ProductWithRecipe | null> {
  return db.product.findUnique({
    where: { id: productId },
    include: {
      recipe: {
        include: {
          items: { include: { ingredient: true, unit: true }, orderBy: { createdAt: "asc" } },
        },
      },
    },
  });
}

export async function getProductHpp(db: Db | typeof prisma, productId: string): Promise<number> {
  const product = await getProductWithRecipe(db, productId);
  return product ? hppFromProduct(product) : 0;
}

export async function getProductsHppMap(db: Db | typeof prisma, productIds: string[]): Promise<Map<string, number>> {
  const unique = Array.from(new Set(productIds));
  const map = new Map<string, number>();
  if (unique.length === 0) return map;
  const products = await db.product.findMany({
    where: { id: { in: unique } },
    include: {
      recipe: { include: { items: { include: { ingredient: true, unit: true } } } },
    },
  });
  for (const p of products) map.set(p.id, hppFromProduct(p));
  return map;
}


/** Payload lengkap untuk editor resep (dipakai halaman admin & API). */
export async function getRecipePayload(productId: string, db: Db | typeof prisma = prisma) {
  const product = await getProductWithRecipe(db, productId);
  if (!product || product.deletedAt) throw new ApiError("Produk tidak ditemukan.", 404, "PRODUCT_NOT_FOUND");
  const ingredients = await db.ingredient.findMany({
    where: { deletedAt: null, isActive: true },
    include: { unit: true, inventoryBalance: true },
    orderBy: { name: "asc" },
  });
  const recipe = product.recipe;
  const hpp = hppFromProduct(product);
  return {
    product: {
      id: product.id, name: product.name, slug: product.slug, imageUrl: product.imageUrl,
      priceSell: toNum(product.priceSell), priceCost: toNum(product.priceCost),
    },
    recipe: recipe
      ? {
          id: recipe.id, name: recipe.name, yieldQty: toNum(recipe.yieldQty), notes: recipe.notes, isActive: recipe.isActive,
          items: recipe.items.map((i) => ({
            id: i.id, ingredientId: i.ingredientId, ingredientName: i.ingredient.name,
            quantity: toNum(i.quantity), unitId: i.unitId, unit: i.unit?.symbol || "",
            costPerUnit: toNum(i.ingredient.costPerUnit), subtotal: round2(toNum(i.quantity) * toNum(i.ingredient.costPerUnit)),
          })),
        }
      : null,
    hpp,
    margin: toNum(product.priceSell) > 0 ? round2(((toNum(product.priceSell) - hpp) / toNum(product.priceSell)) * 100) : 0,
    ingredients: ingredients.map((i) => ({
      id: i.id, name: i.name, unitId: i.unitId, unit: i.unit?.symbol || "",
      costPerUnit: toNum(i.costPerUnit), stockQty: i.inventoryBalance ? toNum(i.inventoryBalance.quantity) : 0,
    })),
  };
}
export type RecipePayload = Awaited<ReturnType<typeof getRecipePayload>>;
