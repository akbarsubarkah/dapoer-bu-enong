import type { NextRequest } from "next/server";
import { apiHandler, ok, readJson, requirePermission, ApiError, getClientIp } from "@/lib/api";
import { productUpdateSchema } from "@/lib/validation";
import { prisma } from "@/lib/prisma";
import { toNum } from "@/lib/format";
import { getInventoryOverview } from "@/lib/stock-service";
import { plain } from "@/lib/serialize";
import { writeAudit } from "@/lib/audit";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

async function getProductDetail(id: string) {
  const product = await prisma.product.findFirst({
    where: { id, deletedAt: null },
    include: {
      category: true, unit: true, variants: { orderBy: { sortOrder: "asc" } },
      images: { orderBy: { sortOrder: "asc" } }, inventoryBalance: true,
      recipe: { include: { items: { include: { ingredient: true, unit: true } } } },
    },
  });
  if (!product) throw new ApiError("Produk tidak ditemukan.", 404, "PRODUCT_NOT_FOUND");
  return product;
}

export const GET = apiHandler(async (_req: NextRequest, ctx: Ctx) => {
  await requirePermission("products.read");
  const { id } = await ctx.params;
  const product = await getProductDetail(id);
  return ok(plain({
    ...product,
    stockQty: product.inventoryBalance ? toNum(product.inventoryBalance.quantity) : 0,
    minStock: product.inventoryBalance ? toNum(product.inventoryBalance.minStock) : 0,
  }));
});

export const PATCH = apiHandler(async (req: NextRequest, ctx: Ctx) => {
  const session = await requirePermission("products.write");
  const { id } = await ctx.params;
  const body = await readJson(req, productUpdateSchema);
  const existing = await prisma.product.findFirst({ where: { id, deletedAt: null }, include: { inventoryBalance: true } });
  if (!existing) throw new ApiError("Produk tidak ditemukan.", 404, "PRODUCT_NOT_FOUND");

  if (body.categoryId) {
    const category = await prisma.category.findFirst({ where: { id: body.categoryId, deletedAt: null } });
    if (!category) throw new ApiError("Kategori tidak ditemukan.", 422, "CATEGORY_NOT_FOUND");
  }
  if (body.sku && body.sku !== existing.sku) {
    const dup = await prisma.product.findUnique({ where: { sku: body.sku } });
    if (dup && dup.id !== id) throw new ApiError("SKU sudah digunakan produk lain.", 409, "SKU_TAKEN");
  }

  const updated = await prisma.$transaction(async (tx) => {
    const data: Record<string, unknown> = {};
    const fields: (keyof typeof body)[] = [
      "name", "sku", "barcode", "categoryId", "description", "imageUrl", "priceCost", "priceSell", "pricePromo",
      "unitId", "trackStock", "isActive", "isAvailable", "isFeatured", "prepTimeMinutes", "sortOrder",
    ];
    for (const f of fields) {
      if (body[f] !== undefined) data[f] = body[f];
    }
    if (body.name !== undefined && typeof data.name === "string") data.name = data.name.trim();
    if (body.sku !== undefined && !body.sku) data.sku = existing.sku;

    const imageUrls = body.imageUrls;
    if (imageUrls !== undefined) {
      const urls = imageUrls.length > 0 ? imageUrls : body.imageUrl ? [body.imageUrl] : [];
      await tx.productImage.deleteMany({ where: { productId: id } });
      if (urls.length > 0) {
        await tx.productImage.createMany({ data: urls.map((url, i) => ({ productId: id, url, alt: body.name || existing.name, sortOrder: i, isPrimary: i === 0 })) });
      }
      data.imageUrl = body.imageUrl ?? urls[0] ?? null;
    }

    if (body.variants !== undefined) {
      await tx.productVariant.deleteMany({ where: { productId: id } });
      for (let i = 0; i < body.variants.length; i++) {
        const v = body.variants[i];
        await tx.productVariant.create({ data: { productId: id, name: v.name, priceDelta: v.priceDelta, isDefault: v.isDefault, isActive: v.isActive, sortOrder: v.sortOrder ?? i } });
      }
    }

    await tx.product.update({ where: { id }, data });

    if (body.minStock !== undefined) {
      if (existing.inventoryBalance) {
        await tx.inventoryBalance.update({ where: { id: existing.inventoryBalance.id }, data: { minStock: body.minStock } });
      } else {
        await tx.inventoryBalance.create({ data: { itemType: "PRODUCT", productId: id, quantity: 0, minStock: body.minStock } });
      }
    }
    return getProductDetail(id);
  }, { timeout: 20000 });

  await writeAudit({
    userId: session.id, userName: session.name, action: "PRODUCT_UPDATE", entity: "product", entityId: id,
    before: { name: existing.name, priceSell: toNum(existing.priceSell), priceCost: toNum(existing.priceCost) },
    after: { name: updated.name, priceSell: toNum(updated.priceSell), priceCost: toNum(updated.priceCost) },
    ip: getClientIp(req),
  });
  return ok(plain(updated));
});

export const DELETE = apiHandler(async (req: NextRequest, ctx: Ctx) => {
  const session = await requirePermission("products.write");
  const { id } = await ctx.params;
  const existing = await prisma.product.findFirst({ where: { id, deletedAt: null } });
  if (!existing) throw new ApiError("Produk tidak ditemukan.", 404, "PRODUCT_NOT_FOUND");
  await prisma.product.update({ where: { id }, data: { deletedAt: new Date(), isActive: false, isAvailable: false } });
  await writeAudit({ userId: session.id, userName: session.name, action: "PRODUCT_DELETE", entity: "product", entityId: id, before: { name: existing.name }, ip: getClientIp(req) });
  return ok({ deleted: true });
});

