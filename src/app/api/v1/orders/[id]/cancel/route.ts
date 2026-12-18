import type { NextRequest } from "next/server";
import { apiHandler, ok, readJson, requirePermission } from "@/lib/api";
import { cancelOrderSchema } from "@/lib/validation";
import { cancelOrder } from "@/lib/order-service";
import { plain } from "@/lib/serialize";

export const dynamic = "force-dynamic";

export const POST = apiHandler(async (req: NextRequest, ctx: { params: Promise<{ id: string }> }) => {
  const session = await requirePermission("orders.write");
  const { id } = await ctx.params;
  const body = await readJson(req, cancelOrderSchema);
  const updated = await cancelOrder(id, body.reason, { id: session.id, name: session.name, role: session.role });
  return ok(plain(updated));
});
