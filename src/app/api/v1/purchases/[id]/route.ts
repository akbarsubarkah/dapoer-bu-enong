import type { NextRequest } from "next/server";
import { apiHandler, ok, requirePermission, ApiError } from "@/lib/api";
import { prisma } from "@/lib/prisma";
import { plain } from "@/lib/serialize";

export const dynamic = "force-dynamic";

export const GET = apiHandler(async (_req: NextRequest, ctx: { params: Promise<{ id: string }> }) => {
  await requirePermission("purchases.read");
  const { id } = await ctx.params;
  const purchase = await prisma.purchase.findUnique({
    where: { id },
    include: {
      supplier: true, createdBy: { select: { name: true } },
      items: { include: { ingredient: { include: { unit: true } } } },
    },
  });
  if (!purchase) throw new ApiError("Pembelian tidak ditemukan.", 404, "PURCHASE_NOT_FOUND");
  return ok(plain(purchase));
});
