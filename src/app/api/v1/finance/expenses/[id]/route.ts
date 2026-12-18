import type { NextRequest } from "next/server";
import { apiHandler, ok, requirePermission, ApiError, getClientIp } from "@/lib/api";
import { prisma } from "@/lib/prisma";
import { writeAudit } from "@/lib/audit";

export const dynamic = "force-dynamic";

export const DELETE = apiHandler(async (req: NextRequest, ctx: { params: Promise<{ id: string }> }) => {
  const session = await requirePermission("finance.write");
  const { id } = await ctx.params;
  const existing = await prisma.expense.findUnique({ where: { id } });
  if (!existing) throw new ApiError("Pengeluaran tidak ditemukan.", 404, "EXPENSE_NOT_FOUND");
  await prisma.expense.delete({ where: { id } });
  await writeAudit({ userId: session.id, userName: session.name, action: "EXPENSE_DELETE", entity: "expense", entityId: id, before: { amount: existing.amount, description: existing.description }, ip: getClientIp(req) });
  return ok({ deleted: true });
});
