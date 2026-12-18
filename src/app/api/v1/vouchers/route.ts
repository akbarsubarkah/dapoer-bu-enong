import type { NextRequest } from "next/server";
import { apiHandler, ok, readJson, requirePermission, getClientIp, ApiError } from "@/lib/api";
import { voucherSchema } from "@/lib/validation";
import { prisma } from "@/lib/prisma";
import { plain } from "@/lib/serialize";
import { writeAudit } from "@/lib/audit";

export const dynamic = "force-dynamic";

export const GET = apiHandler(async () => {
  await requirePermission("promos.read");
  const vouchers = await prisma.voucher.findMany({
    orderBy: { createdAt: "desc" },
    include: { _count: { select: { usages: true } } },
  });
  return ok(plain(vouchers.map((v) => ({ ...v, usageCount: v._count.usages, _count: undefined }))));
});

export const POST = apiHandler(async (req: NextRequest) => {
  const session = await requirePermission("promos.write");
  const body = await readJson(req, voucherSchema);
  const code = body.code.trim().toUpperCase();
  const existing = await prisma.voucher.findUnique({ where: { code } });
  if (existing) throw new ApiError("Kode voucher sudah ada.", 409, "VOUCHER_TAKEN");
  const created = await prisma.voucher.create({
    data: {
      code, name: body.name.trim(), description: body.description || null,
      discountType: body.discountType, discountValue: body.discountValue, minPurchase: body.minPurchase,
      maxDiscount: body.maxDiscount, quota: body.quota ?? null, startsAt: body.startsAt ?? null,
      expiresAt: body.expiresAt ?? null, isActive: body.isActive,
    },
  });
  await writeAudit({ userId: session.id, userName: session.name, action: "VOUCHER_CREATE", entity: "voucher", entityId: created.id, after: { code, discountValue: body.discountValue }, ip: getClientIp(req) });
  return ok(plain(created), { status: 201 });
});

