import type { NextRequest } from "next/server";
import { createHash } from "node:crypto";
import {
  apiHandler, ok, readJson, requirePermission, parsePagination, pageMeta, parseRange, getIdempotencyKey, handleIdempotent,
} from "@/lib/api";
import { posOrderSchema, statusUpdateSchema } from "@/lib/validation";
import { prisma } from "@/lib/prisma";
import { createPosOrder } from "@/lib/order-service";
import { plain } from "@/lib/serialize";
import type { OrderSource, OrderStatus, PaymentStatus, Prisma } from "@prisma/client";

export const dynamic = "force-dynamic";

export const GET = apiHandler(async (req: NextRequest) => {
  await requirePermission("orders.read");
  const sp = req.nextUrl.searchParams;
  const { page, limit, skip, take } = parsePagination(sp, 20, 100);
  const where: Prisma.OrderWhereInput = {};
  const status = sp.get("status");
  if (status) where.status = status as OrderStatus;
  const source = sp.get("source");
  if (source === "ONLINE" || source === "POS") where.source = source as OrderSource;
  if (sp.get("paymentStatus")) where.paymentStatus = sp.get("paymentStatus") as PaymentStatus;
  if (sp.get("from") || sp.get("to")) {
    const { from, to } = parseRange(sp, 30);
    where.createdAt = { gte: from, lt: to };
  }
  const search = sp.get("search")?.trim();
  if (search) {
    where.OR = [
      { orderNumber: { contains: search, mode: "insensitive" } },
      { customerName: { contains: search, mode: "insensitive" } },
      { customerPhone: { contains: search } },
    ];
  }
  const [total, items] = await Promise.all([
    prisma.order.count({ where }),
    prisma.order.findMany({
      where, orderBy: { createdAt: "desc" }, skip, take,
      include: {
        items: { select: { id: true, productName: true, quantity: true, variantName: true } },
        payment: { select: { method: true, status: true } },
        delivery: { select: { status: true, courierName: true } },
      },
    }),
  ]);
  return ok(plain(items), { meta: pageMeta(total, page, limit) });
});

export const POST = apiHandler(async (req: NextRequest) => {
  const session = await requirePermission("orders.write");
  const body = await readJson(req, posOrderSchema);
  const idempotencyKey = getIdempotencyKey(req);
  const requestHash = createHash("sha256").update(JSON.stringify(body)).digest("hex");
  const { data, replayed } = await handleIdempotent({
    key: idempotencyKey, scope: "order.pos", requestHash,
    run: () => createPosOrder(body, { id: session.id, name: session.name, role: session.role }),
  });
  return ok(data, { status: 201, meta: replayed ? { idempotentReplay: true } : undefined });
});
