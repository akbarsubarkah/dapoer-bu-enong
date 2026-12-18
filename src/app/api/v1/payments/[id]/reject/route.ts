import type { NextRequest } from "next/server";
import { apiHandler, ok, readJson, requirePermission } from "@/lib/api";
import { paymentRejectSchema } from "@/lib/validation";
import { rejectPayment } from "@/lib/payment-service";
import { plain } from "@/lib/serialize";

export const dynamic = "force-dynamic";

export const POST = apiHandler(async (req: NextRequest, ctx: { params: Promise<{ id: string }> }) => {
  const session = await requirePermission("orders.write");
  const { id } = await ctx.params;
  const body = await readJson(req, paymentRejectSchema);
  const result = await rejectPayment(id, { id: session.id, name: session.name, role: session.role }, body.reason);
  return ok(plain(result));
});
