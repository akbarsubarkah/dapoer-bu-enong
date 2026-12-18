import type { NextRequest } from "next/server";
import { apiHandler, ok, readJson, requirePermission } from "@/lib/api";
import { statusUpdateSchema } from "@/lib/validation";
import { changeOrderStatus } from "@/lib/order-service";
import { plain } from "@/lib/serialize";

export const dynamic = "force-dynamic";

export const PATCH = apiHandler(async (req: NextRequest, ctx: { params: Promise<{ id: string }> }) => {
  const session = await requirePermission("kitchen");
  const { id } = await ctx.params;
  const body = await readJson(req, statusUpdateSchema);
  const updated = await changeOrderStatus(
    id, body.status,
    { id: session.id, name: session.name, role: session.role },
    { note: body.note?.trim() || undefined }
  );
  return ok(plain(updated), { meta: { status: updated.status } });
});
