import type { NextRequest } from "next/server";
import { apiHandler, ok, readJson, requirePermission, getClientIp, ApiError } from "@/lib/api";
import { expenseCategorySchema } from "@/lib/validation";
import { prisma } from "@/lib/prisma";
import { plain } from "@/lib/serialize";
import { writeAudit } from "@/lib/audit";

export const dynamic = "force-dynamic";

export const GET = apiHandler(async () => {
  await requirePermission("finance.read");
  const categories = await prisma.expenseCategory.findMany({ orderBy: { name: "asc" } });
  return ok(plain(categories));
});

export const POST = apiHandler(async (req: NextRequest) => {
  const session = await requirePermission("finance.write");
  const body = await readJson(req, expenseCategorySchema);
  const existing = await prisma.expenseCategory.findUnique({ where: { name: body.name.trim() } });
  if (existing) throw new ApiError("Nama kategori sudah ada.", 409, "CATEGORY_TAKEN");
  const created = await prisma.expenseCategory.create({ data: { name: body.name.trim(), description: body.description || null, isActive: body.isActive } });
  await writeAudit({ userId: session.id, userName: session.name, action: "EXPENSE_CATEGORY_CREATE", entity: "expense_category", entityId: created.id, after: { name: created.name }, ip: getClientIp(req) });
  return ok(plain(created), { status: 201 });
});
