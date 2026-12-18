import type { NextRequest } from "next/server";
import { apiHandler, ok, ApiError } from "@/lib/api";
import { getCatalogProduct } from "@/lib/catalog";

export const dynamic = "force-dynamic";

export const GET = apiHandler(async (_req: NextRequest, ctx: { params: Promise<{ slug: string }> }) => {
  const { slug } = await ctx.params;
  const product = await getCatalogProduct(slug);
  if (!product) throw new ApiError("Produk tidak ditemukan.", 404, "PRODUCT_NOT_FOUND");
  return ok(product);
});
