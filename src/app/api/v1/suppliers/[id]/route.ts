import type { NextRequest } from "next/server";
import { apiHandler, ok, readJson, requirePermission, ApiError, getClientIp } from "@/lib/api";
import { supplierSchema } from "@/lib/validation";
import { prisma } from "@/lib/prisma";
import { plain } from "@/lib/serialize";
import { writeAudit } from "@/lib/audit";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

export const PATCH = apiHandler(async (req: NextRequest, ctx: Ctx) => {
  const session = await requirePermission("purchases.write");
  const { id } = await ctx.params;
  const existing = await prisma.supplier.findFirst({ where: { id, deletedAt: null } });
  if (!existing) throw new ApiError("Supplier tidak ditemukan.", 404, "SUPPLIER_NOT_FOUND");
  const body = await readJson(req, supplierSchema.partial());
  const data: Record<string, unknown> = {};
  for (const f of ["name", "contactName", "phone", "address", "notes", "isActive"] as const) {
    if (body[f] !== undefined) data[f] = body[f];
  }
  const updated = await prisma.supplier.update({ where: { id }, data });
  await writeAudit({ userId: session.id, userName: session.name, action: "SUPPLIER_UPDATE", entity: "supplier", entityId: id, after: data, ip: getClientIp(req) });
  return ok(plain(updated));
});

export const DELETE = apiHandler(async (req: NextRequest, ctx: Ctx) => {
  const session = await requirePermission("purchases.write");
  const { id } = await ctx.params;
  const existing = await prisma.supplier.findFirst({ where: { id, deletedAt: null } });
  if (!existing) throw new ApiError("Supplier tidak ditemukan.", 404, "SUPPLIER_NOT_FOUND");
  await prisma.supplier.update({ where: { id }, data: { deletedAt: new Date(), isActive: false } });
  await writeAudit({ userId: session.id, userName: session.name, action: "SUPPLIER_DELETE", entity: "supplier", entityId: id, ip: getClientIp(req) });
  return ok({ deleted: true });
});
