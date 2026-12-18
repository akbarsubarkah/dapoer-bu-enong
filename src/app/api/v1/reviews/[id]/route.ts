import type { NextRequest } from "next/server";
import { z } from "zod";
import { apiHandler, ok, readJson, requirePermission, ApiError, getClientIp } from "@/lib/api";
import { prisma } from "@/lib/prisma";
import { plain } from "@/lib/serialize";
import { writeAudit } from "@/lib/audit";

export const dynamic = "force-dynamic";

const schema = z.object({ isPublished: z.boolean() });

export const PATCH = apiHandler(async (req: NextRequest, ctx: { params: Promise<{ id: string }> }) => {
  const session = await requirePermission("products.write");
  const { id } = await ctx.params;
  const body = await readJson(req, schema);
  const existing = await prisma.review.findUnique({ where: { id } });
  if (!existing) throw new ApiError("Ulasan tidak ditemukan.", 404, "REVIEW_NOT_FOUND");
  const updated = await prisma.$transaction(async (tx) => {
    const review = await tx.review.update({ where: { id }, data: { isPublished: body.isPublished } });
    const agg = await tx.review.aggregate({ where: { productId: review.productId, isPublished: true }, _avg: { rating: true }, _count: { _all: true } });
    await tx.product.update({ where: { id: review.productId }, data: { ratingAvg: Math.round((agg._avg.rating || 0) * 100) / 100, ratingCount: agg._count._all } });
    return review;
  });
  await writeAudit({ userId: session.id, userName: session.name, action: "REVIEW_MODERATE", entity: "review", entityId: id, after: { isPublished: body.isPublished }, ip: getClientIp(req) });
  return ok(plain(updated));
});
