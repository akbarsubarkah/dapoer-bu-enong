import type { NextRequest } from "next/server";
import { apiHandler, ok, readJson, requirePermission } from "@/lib/api";
import { deliveryStatusSchema } from "@/lib/validation";
import { updateDeliveryStatus } from "@/lib/delivery-service";
import { plain } from "@/lib/serialize";

export const dynamic = "force-dynamic";

export const PATCH = apiHandler(async (req: NextRequest, ctx: { params: Promise<{ id: string }> }) => {
  const session = await requirePermission("deliveries.write");
  const { id } = await ctx.params;
  const body = await readJson(req, deliveryStatusSchema);
  const result = await updateDeliveryStatus(id, body, { id: session.id, name: session.name, role: session.role });
  return ok(plain(result));
});
