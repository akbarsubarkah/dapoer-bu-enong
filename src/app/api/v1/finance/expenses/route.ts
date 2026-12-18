import type { NextRequest } from "next/server";
import { apiHandler, ok, readJson, requirePermission, parsePagination, pageMeta, parseRange, getClientIp, ApiError } from "@/lib/api";
import { expenseSchema } from "@/lib/validation";
import { prisma } from "@/lib/prisma";
import { nextDailyNumber } from "@/lib/order-service";
import { round2, toNum } from "@/lib/format";
import { plain } from "@/lib/serialize";
import { writeAudit } from "@/lib/audit";
import type { Prisma } from "@prisma/client";

export const dynamic = "force-dynamic";

export const GET = apiHandler(async (req: NextRequest) => {
  await requirePermission("finance.read");
  const sp = req.nextUrl.searchParams;
  const { page, limit, skip, take } = parsePagination(sp, 20, 100);
  const { from, to } = parseRange(sp, 30);
  const where: Prisma.ExpenseWhereInput = { date: { gte: from, lt: to } };
  const categoryId = sp.get("categoryId");
  if (categoryId) where.categoryId = categoryId;
  if (sp.get("search")) {
    where.OR = [
      { description: { contains: sp.get("search") as string, mode: "insensitive" } },
      { expenseNumber: { contains: sp.get("search") as string, mode: "insensitive" } },
    ];
  }
  const [total, items, agg] = await Promise.all([
    prisma.expense.count({ where }),
    prisma.expense.findMany({
      where, orderBy: { date: "desc" }, skip, take,
      include: { category: { select: { id: true, name: true } }, createdBy: { select: { name: true } } },
    }),
    prisma.expense.aggregate({ where, _sum: { amount: true } }),
  ]);
  return ok(plain(items), { meta: { ...pageMeta(total, page, limit), totalAmount: round2(toNum(agg._sum.amount)) } });
});

export const POST = apiHandler(async (req: NextRequest) => {
  const session = await requirePermission("finance.write");
  const body = await readJson(req, expenseSchema);
  const category = await prisma.expenseCategory.findUnique({ where: { id: body.categoryId } });
  if (!category) throw new ApiError("Kategori biaya tidak ditemukan.", 422, "CATEGORY_NOT_FOUND");
  const created = await prisma.$transaction(async (tx) => {
    const expenseNumber = await nextDailyNumber(tx, "expense", body.date);
    return tx.expense.create({
      data: {
        expenseNumber, categoryId: body.categoryId, date: body.date, description: body.description.trim(),
        amount: body.amount, paymentMethod: body.paymentMethod || null, reference: body.reference || null, createdById: session.id,
      },
      include: { category: { select: { name: true } } },
    });
  });
  await writeAudit({
    userId: session.id, userName: session.name, action: "EXPENSE_CREATE", entity: "expense", entityId: created.id,
    after: { amount: body.amount, category: category.name, description: body.description }, ip: getClientIp(req),
  });
  return ok(plain(created), { status: 201 });
});

