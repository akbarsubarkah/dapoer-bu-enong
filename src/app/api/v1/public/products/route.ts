import type { NextRequest } from "next/server";
import { apiHandler, ok, pageMeta, parsePagination } from "@/lib/api";
import { listCatalogProducts } from "@/lib/catalog";

export const dynamic = "force-dynamic";

export const GET = apiHandler(async (req: NextRequest) => {
  const sp = req.nextUrl.searchParams;
  const all = await listCatalogProducts({
    search: sp.get("search") || undefined,
    category: sp.get("category") || undefined,
    promo: sp.get("promo") === "1" || sp.get("promo") === "true",
    featured: sp.get("featured") === "1" || sp.get("featured") === "true",
    sort: sp.get("sort") || undefined,
  });
  const { page, limit, skip, take } = parsePagination(sp, 24, 100);
  return ok(all.slice(skip, skip + take), { meta: pageMeta(all.length, page, limit) });
});
