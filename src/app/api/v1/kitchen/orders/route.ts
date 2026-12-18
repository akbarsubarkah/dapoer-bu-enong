import type { NextRequest } from "next/server";
import { apiHandler, ok, requirePermission } from "@/lib/api";
import { getKitchenOrders } from "@/lib/order-service";

export const dynamic = "force-dynamic";

export const GET = apiHandler(async (req: NextRequest) => {
  await requirePermission("kitchen");
  const source = req.nextUrl.searchParams.get("source") || undefined;
  const orders = await getKitchenOrders({ source });
  return ok(orders, { meta: { total: orders.length, generatedAt: new Date().toISOString() } });
});
