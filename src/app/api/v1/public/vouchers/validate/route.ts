import type { NextRequest } from "next/server";
import { apiHandler, ok, readJson, ApiError } from "@/lib/api";
import { voucherValidateSchema } from "@/lib/validation";
import { validateVoucher } from "@/lib/pricing";
import { prisma } from "@/lib/prisma";
import { toNum } from "@/lib/format";

export const dynamic = "force-dynamic";

export const POST = apiHandler(async (req: NextRequest) => {
  const body = await readJson(req, voucherValidateSchema);
  const voucher = await prisma.voucher.findUnique({ where: { code: body.code.trim().toUpperCase() } });
  if (!voucher) throw new ApiError("Kode voucher tidak ditemukan.", 404, "VOUCHER_NOT_FOUND");
  const { discount } = validateVoucher(voucher, body.subtotal);
  return ok({
    code: voucher.code, name: voucher.name, description: voucher.description,
    discountType: voucher.discountType, discountValue: toNum(voucher.discountValue), discount,
  });
});
