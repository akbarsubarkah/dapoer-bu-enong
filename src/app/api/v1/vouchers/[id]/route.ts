import type { NextRequest } from "next/server";
import { apiHandler, ok, readJson, requirePermission, ApiError, getClientIp } from "@/lib/api";
import { voucherBaseSchema } from "@/lib/validation";
import { prisma } from "@/lib/prisma";
import { plain } from "@/lib/serialize";
import { writeAudit } from "@/lib/audit";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

export const PATCH = apiHandler(async (req: NextRequest, ctx: Ctx) => {
  const session = await requirePermission("promos.write");
  const { id } = await ctx.params;
  const existing = await prisma.voucher.findUnique({ where: { id } });
  if (!existing) throw new ApiError("Voucher tidak ditemukan.", 404, "VOUCHER_NOT_FOUND");
  const body = await readJson(req, voucherBaseSchema.partial());
  if (body.code !== undefined) {
    const code = body.code.trim().toUpperCase();
    if (code !== existing.code) {
      const dup = await prisma.voucher.findUnique({ where: { code } });
      if (dup) throw new ApiError("Kode voucher sudah dipakai.", 409, "VOUCHER_TAKEN");
    }
  }
  const data: Record<string, unknown> = {};
  for (const f of ["name", "description", "discountType", "discountValue", "minPurchase", "maxDiscount", "quota", "startsAt", "expiresAt", "isActive"] as const) {
    if (body[f] !== undefined) data[f] = body[f];
  }
  if (body.code !== undefined) data.code = body.code.trim().toUpperCase();
  const updated = await prisma.voucher.update({ where: { id }, data });
  await writeAudit({ userId: session.id, userName: session.name, action: "VOUCHER_UPDATE", entity: "voucher", entityId: id, before: { code: existing.code }, after: { code: updated.code, isActive: updated.isActive }, ip: getClientIp(req) });
  return ok(plain(updated));
});

export const DELETE = apiHandler(async (req: NextRequest, ctx: Ctx) => {
  const session = await requirePermission("promos.write");
  const { id } = await ctx.params;
  const existing = await prisma.voucher.findUnique({ where: { id }, include: { _count: { select: { usages: true } } } });
  if (!existing) throw new ApiError("Voucher tidak ditemukan.", 404, "VOUCHER_NOT_FOUND");
  if (existing._count.usages > 0) {
    const updated = await prisma.voucher.update({ where: { id }, data: { isActive: false } });
    return ok(plain({ ...updated, deactivated: true }));
  }
  await prisma.voucher.delete({ where: { id } });
  await writeAudit({ userId: session.id, userName: session.name, action: "VOUCHER_DELETE", entity: "voucher", entityId: id, before: { code: existing.code }, ip: getClientIp(req) });
  return ok({ deleted: true });
});
