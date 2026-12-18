import type { NextRequest } from "next/server";
import type { Prisma } from "@prisma/client";
import { apiHandler, ok, readJson, requirePermission, ApiError, getClientIp } from "@/lib/api";
import { zoneSchema } from "@/lib/validation";
import { prisma } from "@/lib/prisma";
import { plain } from "@/lib/serialize";
import { writeAudit } from "@/lib/audit";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

export const PATCH = apiHandler(async (req: NextRequest, ctx: Ctx) => {
  const session = await requirePermission("settings.write");
  const { id } = await ctx.params;
  const existing = await prisma.deliveryZone.findUnique({ where: { id } });
  if (!existing) throw new ApiError("Zona pengiriman tidak ditemukan.", 404, "ZONE_NOT_FOUND");
  const body = await readJson(req, zoneSchema.partial());
  const data: Prisma.DeliveryZoneUpdateInput = {};
  for (const f of ["name", "kecamatan", "fee", "minOrder", "freeDeliveryMin", "isActive", "sortOrder"] as const) {
    if (body[f] !== undefined) (data as Record<string, unknown>)[f] = body[f];
  }
  if (body.villages !== undefined) data.villages = body.villages as Prisma.InputJsonValue;
  const updated = await prisma.deliveryZone.update({ where: { id }, data });
  await writeAudit({ userId: session.id, userName: session.name, action: "ZONE_UPDATE", entity: "delivery_zone", entityId: id, before: { name: existing.name }, after: body, ip: getClientIp(req) });
  return ok(plain(updated));
});

export const DELETE = apiHandler(async (req: NextRequest, ctx: Ctx) => {
  const session = await requirePermission("settings.write");
  const { id } = await ctx.params;
  const existing = await prisma.deliveryZone.findUnique({ where: { id }, include: { _count: { select: { orders: true } } } });
  if (!existing) throw new ApiError("Zona pengiriman tidak ditemukan.", 404, "ZONE_NOT_FOUND");
  if (existing._count.orders > 0) {
    const updated = await prisma.deliveryZone.update({ where: { id }, data: { isActive: false } });
    return ok(plain({ ...updated, deactivated: true }));
  }
  await prisma.deliveryZone.delete({ where: { id } });
  await writeAudit({ userId: session.id, userName: session.name, action: "ZONE_DELETE", entity: "delivery_zone", entityId: id, before: { name: existing.name }, ip: getClientIp(req) });
  return ok({ deleted: true });
});
