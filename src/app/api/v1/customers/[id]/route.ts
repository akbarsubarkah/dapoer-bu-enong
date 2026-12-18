import type { NextRequest } from "next/server";
import { apiHandler, ok, readJson, requirePermission, ApiError, getClientIp } from "@/lib/api";
import { customerUpdateSchema } from "@/lib/validation";
import { getAdminCustomerDetail } from "@/lib/customer-service";
import { prisma } from "@/lib/prisma";
import { plain } from "@/lib/serialize";
import { normalizePhone } from "@/lib/format";
import { writeAudit } from "@/lib/audit";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

export const GET = apiHandler(async (_req: NextRequest, ctx: Ctx) => {
  await requirePermission("customers.read");
  const { id } = await ctx.params;
  return ok(plain(await getAdminCustomerDetail(id)));
});

export const PATCH = apiHandler(async (req: NextRequest, ctx: Ctx) => {
  const session = await requirePermission("customers.write");
  const { id } = await ctx.params;
  const body = await readJson(req, customerUpdateSchema);
  const existing = await prisma.customer.findUnique({ where: { id } });
  if (!existing || existing.deletedAt) throw new ApiError("Pelanggan tidak ditemukan.", 404, "CUSTOMER_NOT_FOUND");
  const data: Record<string, unknown> = {};
  if (body.name !== undefined) data.name = body.name.trim();
  if (body.phone !== undefined) {
    const phone = normalizePhone(body.phone);
    if (phone.length < 9) throw new ApiError("Nomor WhatsApp tidak valid.", 422, "INVALID_PHONE");
    data.phone = phone;
  }
  if (body.email !== undefined) data.email = body.email;
  if (body.notes !== undefined) data.notes = body.notes || null;
  if (body.isActive !== undefined) data.isActive = body.isActive;
  const updated = await prisma.customer.update({ where: { id }, data });
  await writeAudit({ userId: session.id, userName: session.name, action: "CUSTOMER_UPDATE", entity: "customer", entityId: id, before: { name: existing.name }, after: data, ip: getClientIp(req) });
  return ok(plain(updated));
});
