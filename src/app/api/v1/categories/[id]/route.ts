import type { NextRequest } from "next/server";
import { apiHandler, ok, readJson, requirePermission, ApiError, getClientIp } from "@/lib/api";
import { categorySchema } from "@/lib/validation";
import { prisma } from "@/lib/prisma";
import { plain } from "@/lib/serialize";
import { writeAudit } from "@/lib/audit";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

export const PATCH = apiHandler(async (req: NextRequest, ctx: Ctx) => {
  const session = await requirePermission("products.write");
  const { id } = await ctx.params;
  const existing = await prisma.category.findFirst({ where: { id, deletedAt: null } });
  if (!existing) throw new ApiError("Kategori tidak ditemukan.", 404, "CATEGORY_NOT_FOUND");
  const body = await readJson(req, categorySchema.partial());
  const data: Record<string, unknown> = {};
  if (body.name !== undefined) data.name = body.name.trim();
  if (body.description !== undefined) data.description = body.description || null;
  if (body.imageUrl !== undefined) data.imageUrl = body.imageUrl;
  if (body.sortOrder !== undefined) data.sortOrder = body.sortOrder;
  if (body.isActive !== undefined) data.isActive = body.isActive;
  const updated = await prisma.category.update({ where: { id }, data });
  await writeAudit({ userId: session.id, userName: session.name, action: "CATEGORY_UPDATE", entity: "category", entityId: id, before: { name: existing.name }, after: data, ip: getClientIp(req) });
  return ok(plain(updated));
});

export const DELETE = apiHandler(async (req: NextRequest, ctx: Ctx) => {
  const session = await requirePermission("products.write");
  const { id } = await ctx.params;
  const existing = await prisma.category.findFirst({ where: { id, deletedAt: null }, include: { _count: { select: { products: { where: { deletedAt: null } } } } } });
  if (!existing) throw new ApiError("Kategori tidak ditemukan.", 404, "CATEGORY_NOT_FOUND");
  if (existing._count.products > 0) throw new ApiError("Kategori masih memiliki produk. Pindahkan produk terlebih dahulu.", 409, "CATEGORY_NOT_EMPTY");
  await prisma.category.update({ where: { id }, data: { deletedAt: new Date(), isActive: false } });
  await writeAudit({ userId: session.id, userName: session.name, action: "CATEGORY_DELETE", entity: "category", entityId: id, before: { name: existing.name }, ip: getClientIp(req) });
  return ok({ deleted: true });
});
