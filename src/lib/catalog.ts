import { Prisma } from "@prisma/client";
import { prisma } from "./prisma";
import { effectiveUnitPrice } from "./pricing";
import { toNum } from "./format";

export type CatalogVariant = { id: string; name: string; priceDelta: number; price: number; isDefault: boolean };

export type CatalogProduct = {
  id: string; name: string; slug: string; sku: string; categoryId: string; categoryName: string; categorySlug: string;
  description: string; imageUrl: string | null; priceSell: number; pricePromo: number | null; effectivePrice: number;
  isPromo: boolean; trackStock: boolean; isAvailable: boolean; isActive: boolean; isFeatured: boolean;
  prepTimeMinutes: number; soldCount: number; ratingAvg: number; ratingCount: number; unit: string;
  stockQty: number; inStock: boolean; variants: CatalogVariant[];
  images?: { id: string; url: string; alt: string | null }[];
  reviews?: { id: string; customerName: string; rating: number; comment: string | null; createdAt: string }[];
};

const catalogInclude = {
  category: true,
  unit: true,
  variants: { where: { isActive: true }, orderBy: { sortOrder: "asc" as const } },
  inventoryBalance: true,
} satisfies Prisma.ProductInclude;

type ProductRow = Prisma.ProductGetPayload<{ include: typeof catalogInclude }>;

function mapCatalogProduct(p: ProductRow): CatalogProduct {
  const stockQty = p.inventoryBalance ? toNum(p.inventoryBalance.quantity) : 0;
  const sell = toNum(p.priceSell);
  const promo = toNum(p.pricePromo);
  return {
    id: p.id, name: p.name, slug: p.slug, sku: p.sku,
    categoryId: p.categoryId, categoryName: p.category.name, categorySlug: p.category.slug,
    description: p.description, imageUrl: p.imageUrl,
    priceSell: sell, pricePromo: promo > 0 ? promo : null,
    effectivePrice: effectiveUnitPrice(p),
    isPromo: promo > 0 && promo < sell,
    trackStock: p.trackStock, isAvailable: p.isAvailable, isActive: p.isActive, isFeatured: p.isFeatured,
    prepTimeMinutes: p.prepTimeMinutes, soldCount: p.soldCount,
    ratingAvg: Math.round(toNum(p.ratingAvg) * 10) / 10, ratingCount: p.ratingCount,
    unit: p.unit?.symbol || "pcs",
    stockQty, inStock: !p.trackStock || stockQty > 0,
    variants: p.variants.map((v) => ({
      id: v.id, name: v.name, priceDelta: toNum(v.priceDelta),
      price: effectiveUnitPrice(p, v.priceDelta), isDefault: v.isDefault,
    })),
  };
}

export async function listCatalogProducts(opts: {
  search?: string; category?: string; promo?: boolean; featured?: boolean; sort?: string; limit?: number;
} = {}): Promise<CatalogProduct[]> {
  const where: Prisma.ProductWhereInput = {
    deletedAt: null, isActive: true, category: { isActive: true, deletedAt: null },
  };
  if (opts.search?.trim()) {
    const q = opts.search.trim();
    where.OR = [
      { name: { contains: q, mode: "insensitive" } },
      { description: { contains: q, mode: "insensitive" } },
      { sku: { contains: q, mode: "insensitive" } },
    ];
  }
  if (opts.category) where.category = { ...(where.category as object), slug: opts.category };
  if (opts.promo) where.pricePromo = { not: null };
  if (opts.featured) where.isFeatured = true;

  const orderBy: Prisma.ProductOrderByWithRelationInput[] = (() => {
    switch (opts.sort) {
      case "newest": return [{ createdAt: "desc" }];
      case "price_asc": return [{ priceSell: "asc" }];
      case "price_desc": return [{ priceSell: "desc" }];
      case "name": return [{ name: "asc" }];
      default: return [{ soldCount: "desc" }, { sortOrder: "asc" }];
    }
  })();

  const rows = await prisma.product.findMany({
    where, include: catalogInclude, orderBy,
    take: opts.limit && opts.limit > 0 ? opts.limit : undefined,
  });
  return rows.map(mapCatalogProduct).filter((p) => (opts.promo ? p.isPromo : true));
}

export async function getCatalogProduct(slug: string): Promise<(CatalogProduct & { images: { id: string; url: string; alt: string | null }[]; reviews: { id: string; customerName: string; rating: number; comment: string | null; createdAt: string }[] }) | null> {
  const p = await prisma.product.findFirst({
    where: { slug, deletedAt: null, isActive: true, category: { isActive: true, deletedAt: null } },
    include: {
      ...catalogInclude,
      images: { orderBy: { sortOrder: "asc" } },
      reviews: { where: { isPublished: true }, orderBy: { createdAt: "desc" }, take: 12 },
    },
  });
  if (!p) return null;
  const base = mapCatalogProduct(p);
  return {
    ...base,
    images: p.images.map((i) => ({ id: i.id, url: i.url, alt: i.alt })),
    reviews: p.reviews.map((r) => ({ id: r.id, customerName: r.customerName, rating: r.rating, comment: r.comment, createdAt: r.createdAt.toISOString() })),
  };
}

export async function listPublicCategories() {
  const categories = await prisma.category.findMany({
    where: { isActive: true, deletedAt: null },
    orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    include: {
      _count: { select: { products: { where: { deletedAt: null, isActive: true } } } },
    },
  });
  return categories.map((c) => ({
    id: c.id, name: c.name, slug: c.slug, description: c.description, imageUrl: c.imageUrl,
    productCount: c._count.products,
  }));
}

export async function listFeaturedReviews(limit = 6) {
  const reviews = await prisma.review.findMany({
    where: { isPublished: true, rating: { gte: 4 }, comment: { not: null } },
    orderBy: { createdAt: "desc" }, take: limit,
    include: { product: { select: { name: true, slug: true } } },
  });
  return reviews.map((r) => ({
    id: r.id, customerName: r.customerName, rating: r.rating, comment: r.comment,
    productName: r.product?.name ?? "Produk", productSlug: r.product?.slug ?? null,
    createdAt: r.createdAt.toISOString(),
  }));
}

export async function listAdminProducts(opts: { search?: string; categoryId?: string; status?: string } = {}) {
  const where: Prisma.ProductWhereInput = { deletedAt: null };
  if (opts.search?.trim()) {
    where.OR = [
      { name: { contains: opts.search.trim(), mode: "insensitive" } },
      { sku: { contains: opts.search.trim(), mode: "insensitive" } },
    ];
  }
  if (opts.categoryId) where.categoryId = opts.categoryId;
  if (opts.status === "active") where.isActive = true;
  if (opts.status === "inactive") where.isActive = false;
  if (opts.status === "out") where.isAvailable = false;

  const products = await prisma.product.findMany({
    where,
    orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    include: {
      category: true, unit: true, inventoryBalance: true,
      variants: { orderBy: { sortOrder: "asc" } },
      images: { orderBy: { sortOrder: "asc" } },
      recipe: { include: { items: { include: { ingredient: true, unit: true } } } },
    },
  });
  return products.map((p) => {
    const stockQty = p.inventoryBalance ? toNum(p.inventoryBalance.quantity) : 0;
    const minStock = p.inventoryBalance ? toNum(p.inventoryBalance.minStock) : 0;
    return {
      id: p.id, name: p.name, slug: p.slug, sku: p.sku, barcode: p.barcode,
      categoryId: p.categoryId, categoryName: p.category.name, description: p.description,
      imageUrl: p.imageUrl, imageUrls: p.images.map((i) => i.url),
      priceCost: toNum(p.priceCost), priceSell: toNum(p.priceSell), pricePromo: p.pricePromo ? toNum(p.pricePromo) : null,
      effectivePrice: effectiveUnitPrice(p), unitId: p.unitId, unit: p.unit?.symbol || "pcs",
      trackStock: p.trackStock, stockQty, minStock,
      isActive: p.isActive, isAvailable: p.isAvailable, isFeatured: p.isFeatured,
      prepTimeMinutes: p.prepTimeMinutes, soldCount: p.soldCount, sortOrder: p.sortOrder,
      ratingAvg: toNum(p.ratingAvg), ratingCount: p.ratingCount,
      recipeCost: p.recipe && p.recipe.isActive && p.recipe.items.length
        ? Math.round(p.recipe.items.reduce((s, i) => s + toNum(i.quantity) * toNum(i.ingredient.costPerUnit), 0) / Math.max(1, toNum(p.recipe.yieldQty)) * 100) / 100
        : null,
      recipeItems: p.recipe?.items.map((i) => ({ ingredientName: i.ingredient.name, quantity: toNum(i.quantity), unit: i.unit?.symbol || "" })) ?? [],
      variants: p.variants.map((v) => ({ id: v.id, name: v.name, priceDelta: toNum(v.priceDelta), isDefault: v.isDefault, isActive: v.isActive, sortOrder: v.sortOrder })),
    };
  });
}
