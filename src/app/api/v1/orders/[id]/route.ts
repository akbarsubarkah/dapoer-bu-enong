import type { NextRequest } from "next/server";
import { z } from "zod";
import { apiHandler, ok, readJson, requirePermission, ApiError, getClientIp } from "@/lib/api";
import { getOrderDetail, orderInclude } from "@/lib/order-service";
import { prisma } from "@/lib/prisma";
import { plain } from "@/lib/serialize";
import { writeAudit } from "@/lib/audit";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

export const GET = apiHandler(async (_req: NextRequest, ctx: Ctx) => {
  await requirePermission("orders.read");
  const { id } = await ctx.params;
  const order = await getOrderDetail(id);
  if (!order) throw new ApiError("Pesanan tidak ditemukan.", 404, "ORDER_NOT_FOUND");
  return ok(plain(order));
});

const patchSchema = z.object({ kitchenNotes: z.string().trim().max(300) });

export const PATCH = apiHandler(async (req: NextRequest, ctx: Ctx) => {
  const session = await requirePermission("orders.write");
  const { id } = await ctx.params;
  const body = await readJson(req, patchSchema);
  const existing = await prisma.order.findUnique({ where: { id }, select: { orderNumber: true, kitchenNotes: true } });
  if (!existing) throw new ApiError("Pesanan tidak ditemukan.", 404, "ORDER_NOT_FOUND");
  const updated = await prisma.order.update({ where: { id }, data: { kitchenNotes: body.kitchenNotes || null }, include: orderInclude });
  await writeAudit({ userId: session.id, userName: session.name, action: "ORDER_KITCHEN_NOTES", entity: "order", entityId: id, before: { kitchenNotes: existing.kitchenNotes }, after: { kitchenNotes: body.kitchenNotes }, ip: getClientIp(req) });
  return ok(plain(updated));
});
