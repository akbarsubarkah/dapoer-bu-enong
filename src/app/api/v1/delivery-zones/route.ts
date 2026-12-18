import type { NextRequest } from "next/server";
import type { Prisma } from "@prisma/client";
import { apiHandler, ok, readJson, requirePermission, getClientIp } from "@/lib/api";
import { zoneSchema } from "@/lib/validation";
import { prisma } from "@/lib/prisma";
import { plain } from "@/lib/serialize";
import { writeAudit } from "@/lib/audit";

export const dynamic = "force-dynamic";

export const GET = apiHandler(async () => {
  await requirePermission("settings.read");
  const zones = await prisma.deliveryZone.findMany({ orderBy: [{ sortOrder: "asc" }, { name: "asc" }] });
  return ok(plain(zones));
});

export const POST = apiHandler(async (req: NextRequest) => {
  const session = await requirePermission("settings.write");
  const body = await readJson(req, zoneSchema);
  const created = await prisma.deliveryZone.create({
    data: {
      name: body.name.trim(), kecamatan: body.kecamatan.trim(), villages: body.villages as Prisma.InputJsonValue,
      fee: body.fee, minOrder: body.minOrder, freeDeliveryMin: body.freeDeliveryMin, isActive: body.isActive, sortOrder: body.sortOrder,
    },
  });
  await writeAudit({ userId: session.id, userName: session.name, action: "ZONE_CREATE", entity: "delivery_zone", entityId: created.id, after: { name: created.name, fee: created.fee }, ip: getClientIp(req) });
  return ok(plain(created), { status: 201 });
});
