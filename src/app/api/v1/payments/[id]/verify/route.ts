import type { NextRequest } from "next/server";
import { apiHandler, ok, readJson, requirePermission } from "@/lib/api";
import { paymentVerifySchema } from "@/lib/validation";
import { verifyPayment } from "@/lib/payment-service";
import { plain } from "@/lib/serialize";

export const dynamic = "force-dynamic";

export const POST = apiHandler(async (req: NextRequest, ctx: { params: Promise<{ id: string }> }) => {
  const session = await requirePermission("orders.write");
  const { id } = await ctx.params;
  const body = await readJson(req, paymentVerifySchema);
  const result = await verifyPayment(id, { id: session.id, name: session.name, role: session.role }, body);
  return ok(plain(result));
});
