import type { NextRequest } from "next/server";
import { apiHandler, ok, requirePermission } from "@/lib/api";
import { getInventoryOverview } from "@/lib/stock-service";
import { plain } from "@/lib/serialize";

export const dynamic = "force-dynamic";

export const GET = apiHandler(async (req: NextRequest) => {
  await requirePermission("inventory.read");
  const overview = await getInventoryOverview();
  const type = req.nextUrl.searchParams.get("type");
  if (type === "PRODUCT") return ok(plain({ products: overview.products, lowStock: overview.lowStock.filter((r) => r.itemType === "PRODUCT"), totalValue: overview.totalValue }));
  if (type === "INGREDIENT") return ok(plain({ ingredients: overview.ingredients, lowStock: overview.lowStock.filter((r) => r.itemType === "INGREDIENT"), totalValue: overview.totalValue }));
  return ok(plain(overview), { meta: { total: overview.products.length + overview.ingredients.length } });
});
