import type { NextRequest } from "next/server";
import { apiHandler, ok, readJson, requirePermission, ApiError, getClientIp } from "@/lib/api";
import { productCreateSchema } from "@/lib/validation";
import { listAdminProducts } from "@/lib/catalog";
import { prisma } from "@/lib/prisma";
import { slugify } from "@/lib/format";
import { stockIn } from "@/lib/stock-service";
import { plain } from "@/lib/serialize";
import { writeAudit } from "@/lib/audit";

export const dynamic = "force-dynamic";

export const GET = apiHandler(async (req: NextRequest) => {
  await requirePermission("products.read");
  const sp = req.nextUrl.searchParams;
  const items = await listAdminProducts({
    search: sp.get("search") || undefined,
    categoryId: sp.get("categoryId") || undefined,
    status: sp.get("status") || undefined,
  });
  return ok(plain(items), { meta: { total: items.length, page: 1, limit: items.length || 1, totalPages: 1 } });
});

export const POST = apiHandler(async (req: NextRequest) => {
  const session = await requirePermission("products.write");
  const body = await readJson(req, productCreateSchema);
  const category = await prisma.category.findFirst({ where: { id: body.categoryId, deletedAt: null } });
  if (!category) throw new ApiError("Kategori tidak ditemukan.", 422, "CATEGORY_NOT_FOUND");

  let slug = slugify(body.name);
  for (let i = 2; i < 50; i++) {
    const exists = await prisma.product.findUnique({ where: { slug } });
    if (!exists) break;
    slug = `${slugify(body.name)}-${i}`;
  }
  let sku = body.sku?.trim();
  if (!sku) sku = `SKU-${Date.now().toString(36).toUpperCase()}`;
  const skuExists = await prisma.product.findUnique({ where: { sku } });
  if (skuExists) throw new ApiError("SKU sudah digunakan produk lain.", 409, "SKU_TAKEN");

  const imageUrls = body.imageUrls.length > 0 ? body.imageUrls : body.imageUrl ? [body.imageUrl] : [];
  const primaryImage = body.imageUrl || imageUrls[0] || null;

  const created = await prisma.$transaction(async (tx) => {
    if (body.unitId) {
      const unit = await tx.unit.findUnique({ where: { id: body.unitId } });
      if (!unit) throw new ApiError("Satuan tidak ditemukan.", 422, "UNIT_NOT_FOUND");
    }
    const product = await tx.product.create({
      data: {
        categoryId: body.categoryId, name: body.name.trim(), slug, sku, barcode: body.barcode,
        description: body.description || "", imageUrl: primaryImage,
        priceCost: body.priceCost, priceSell: body.priceSell, pricePromo: body.pricePromo,
        unitId: body.unitId, trackStock: body.trackStock, isActive: body.isActive, isAvailable: body.isAvailable,
        isFeatured: body.isFeatured, prepTimeMinutes: body.prepTimeMinutes, sortOrder: body.sortOrder,
        variants: { create: body.variants.map((v, i) => ({ name: v.name, priceDelta: v.priceDelta, isDefault: v.isDefault, isActive: v.isActive, sortOrder: v.sortOrder ?? i })) },
        images: { create: imageUrls.map((url, i) => ({ url, alt: body.name, sortOrder: i, isPrimary: i === 0 })) },
      },
    });
    if (body.initialStock > 0) {
      await stockIn(tx, {
        itemType: "PRODUCT", productId: product.id, quantity: body.initialStock, unitCost: body.priceCost,
        movementType: "INITIAL", notes: "Stok awal produk", createdById: session.id, minStock: body.minStock,
      });
    } else {
      await tx.inventoryBalance.create({ data: { itemType: "PRODUCT", productId: product.id, quantity: 0, minStock: body.minStock } });
    }
    return product;
  }, { timeout: 20000 });

  await writeAudit({ userId: session.id, userName: session.name, action: "PRODUCT_CREATE", entity: "product", entityId: created.id, after: { name: created.name, priceSell: created.priceSell }, ip: getClientIp(req) });
  return ok(plain(created), { status: 201 });
});
