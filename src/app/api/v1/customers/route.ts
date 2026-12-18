import type { NextRequest } from "next/server";
import { apiHandler, ok, readJson, requirePermission, parsePagination, pageMeta, ApiError, getClientIp } from "@/lib/api";
import { customerCreateSchema } from "@/lib/validation";
import { listAdminCustomers } from "@/lib/customer-service";
import { prisma } from "@/lib/prisma";
import { plain } from "@/lib/serialize";
import { normalizePhone } from "@/lib/format";
import { writeAudit } from "@/lib/audit";

export const dynamic = "force-dynamic";

export const GET = apiHandler(async (req: NextRequest) => {
  await requirePermission("customers.read");
  const sp = req.nextUrl.searchParams;
  const { page, limit } = parsePagination(sp, 20, 100);
  const result = await listAdminCustomers({ search: sp.get("search") || undefined, page, limit });
  return ok(plain(result.items), { meta: pageMeta(result.total, page, limit) });
});

export const POST = apiHandler(async (req: NextRequest) => {
  const session = await requirePermission("customers.write");
  const body = await readJson(req, customerCreateSchema);
  const phone = normalizePhone(body.phone);
  if (phone.length < 9) throw new ApiError("Nomor WhatsApp tidak valid.", 422, "INVALID_PHONE");
  const existing = await prisma.customer.findUnique({ where: { phone } });
  if (existing && !existing.deletedAt) throw new ApiError("Nomor WhatsApp sudah terdaftar sebagai pelanggan.", 409, "PHONE_TAKEN");
  const customer = existing
    ? await prisma.customer.update({ where: { id: existing.id }, data: { name: body.name.trim(), email: body.email, notes: body.notes || null, isActive: body.isActive, deletedAt: null } })
    : await prisma.customer.create({ data: { name: body.name.trim(), phone, email: body.email, notes: body.notes || null, isActive: body.isActive } });
  await writeAudit({ userId: session.id, userName: session.name, action: "CUSTOMER_CREATE", entity: "customer", entityId: customer.id, after: { name: customer.name, phone }, ip: getClientIp(req) });
  return ok(plain(customer), { status: 201 });
});
