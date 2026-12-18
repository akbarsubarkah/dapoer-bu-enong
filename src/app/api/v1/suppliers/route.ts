import type { NextRequest } from "next/server";
import { apiHandler, ok, readJson, requirePermission, ApiError, getClientIp } from "@/lib/api";
import { supplierSchema } from "@/lib/validation";
import { prisma } from "@/lib/prisma";
import { plain } from "@/lib/serialize";
import { writeAudit } from "@/lib/audit";

export const dynamic = "force-dynamic";

export const GET = apiHandler(async (req: NextRequest) => {
  await requirePermission("purchases.read");
  const search = req.nextUrl.searchParams.get("search")?.trim();
  const suppliers = await prisma.supplier.findMany({
    where: { deletedAt: null, ...(search ? { OR: [{ name: { contains: search, mode: "insensitive" } }, { phone: { contains: search } }] } : {}) },
    orderBy: { name: "asc" }, include: { _count: { select: { purchases: true } } },
  });
  return ok(plain(suppliers.map((s) => ({ ...s, purchaseCount: s._count.purchases, _count: undefined }))));
});

export const POST = apiHandler(async (req: NextRequest) => {
  const session = await requirePermission("purchases.write");
  const body = await readJson(req, supplierSchema);
  const created = await prisma.supplier.create({
    data: { name: body.name.trim(), contactName: body.contactName, phone: body.phone, address: body.address, notes: body.notes, isActive: body.isActive },
  });
  await writeAudit({ userId: session.id, userName: session.name, action: "SUPPLIER_CREATE", entity: "supplier", entityId: created.id, after: { name: created.name }, ip: getClientIp(req) });
  return ok(plain(created), { status: 201 });
});
