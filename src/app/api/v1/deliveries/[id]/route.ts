import type { NextRequest } from "next/server";
import { apiHandler, ok, requirePermission, ApiError } from "@/lib/api";
import { getDeliveryDetail } from "@/lib/delivery-service";
import { plain } from "@/lib/serialize";

export const dynamic = "force-dynamic";

export const GET = apiHandler(async (_req: NextRequest, ctx: { params: Promise<{ id: string }> }) => {
  await requirePermission("deliveries.read");
  const { id } = await ctx.params;
  const delivery = await getDeliveryDetail(id);
  if (!delivery) throw new ApiError("Pengiriman tidak ditemukan.", 404, "DELIVERY_NOT_FOUND");
  return ok(plain(delivery));
});
