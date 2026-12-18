import type { NextRequest } from "next/server";
import { z } from "zod";
import { apiHandler, ok, readJson, requirePermission, parsePagination, pageMeta, ApiError } from "@/lib/api";
import { listPayments } from "@/lib/payment-service";
import { prisma } from "@/lib/prisma";
import { nextDailyNumber } from "@/lib/order-service";
import { plain } from "@/lib/serialize";
import { parseRange } from "@/lib/api";

export const dynamic = "force-dynamic";

export const GET = apiHandler(async (req: NextRequest) => {
  await requirePermission("orders.write");
  const sp = req.nextUrl.searchParams;
  const { page, limit } = parsePagination(sp, 20, 100);
  const { from, to } = parseRange(sp, 30);
  const result = await listPayments({
    page, limit, status: sp.get("status") || undefined, method: sp.get("method") || undefined,
    search: sp.get("search") || undefined, from, to,
  });
  return ok(plain(result.items), { meta: pageMeta(result.total, page, limit) });
});

const createSchema = z.object({
  orderId: z.string().uuid(),
  method: z.enum(["COD", "BANK_TRANSFER", "QRIS", "CASH"]),
  amount: z.number().finite().min(0).optional(),
});

export const POST = apiHandler(async (req: NextRequest) => {
  await requirePermission("orders.write");
  const body = await readJson(req, createSchema);
  const order = await prisma.order.findUnique({ where: { id: body.orderId }, include: { payment: true } });
  if (!order) throw new ApiError("Pesanan tidak ditemukan.", 404, "ORDER_NOT_FOUND");
  if (order.payment) throw new ApiError("Pesanan sudah memiliki catatan pembayaran.", 409, "PAYMENT_EXISTS");
  const payment = await prisma.$transaction(async (tx) => {
    const paymentNumber = await nextDailyNumber(tx, "payment");
    return tx.payment.create({ data: { paymentNumber, orderId: order.id, method: body.method, status: "PENDING", amount: body.amount ?? order.total } });
  });
  return ok(plain(payment), { status: 201 });
});
