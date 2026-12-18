import type { NextRequest } from "next/server";
import { apiHandler, ok, requirePermission, ApiError } from "@/lib/api";
import { prisma } from "@/lib/prisma";
import { buildReceiptPayload } from "@/lib/order-service";
import { getSettings } from "@/lib/settings";
import { plain } from "@/lib/serialize";

export const dynamic = "force-dynamic";

export const GET = apiHandler(async (req: NextRequest, ctx: { params: Promise<{ id: string }> }) => {
  await requirePermission("pos");
  const { id } = await ctx.params;
  const order = await prisma.order.findUnique({ where: { id }, include: { items: true, payment: true } });
  if (!order) throw new ApiError("Transaksi POS tidak ditemukan.", 404, "ORDER_NOT_FOUND");
  const settings = await getSettings();
  const receipt = buildReceiptPayload(order, settings, order.payment?.verifiedByName || "Kasir");
  return ok(plain(receipt));
});
