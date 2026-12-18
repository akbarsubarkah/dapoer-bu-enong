import type { NextRequest } from "next/server";
import { apiHandler, ok, readJson, requirePermission, ApiError, getClientIp } from "@/lib/api";
import { statusUpdateSchema } from "@/lib/validation";
import { changeOrderStatus } from "@/lib/order-service";
import { plain } from "@/lib/serialize";

export const dynamic = "force-dynamic";

export const PATCH = apiHandler(async (req: NextRequest, ctx: { params: Promise<{ id: string }> }) => {
  const session = await requirePermission("orders.write");
  const { id } = await ctx.params;
  const body = await readJson(req, statusUpdateSchema);
  if (body.status === "CANCELLED" && !body.note?.trim()) {
    throw new ApiError("Alasan pembatalan wajib diisi.", 422, "REASON_REQUIRED");
  }
  const updated = await changeOrderStatus(
    id, body.status,
    { id: session.id, name: session.name, role: session.role },
    { note: body.note?.trim() || undefined, reason: body.status === "CANCELLED" ? body.note?.trim() : undefined }
  );
  return ok(plain(updated));
});
