import type { NextRequest } from "next/server";
import { z } from "zod";
import { apiHandler, ok, readJson, requirePermission, parsePagination, pageMeta, getClientIp, ApiError } from "@/lib/api";
import { prisma } from "@/lib/prisma";
import { listDeliveries, listDeliveryStaff, deliveryInclude } from "@/lib/delivery-service";
import { plain } from "@/lib/serialize";
import { publish } from "@/lib/realtime";

export const dynamic = "force-dynamic";

export const GET = apiHandler(async (req: NextRequest) => {
  await requirePermission("deliveries.read");
  const sp = req.nextUrl.searchParams;
  const { page, limit } = parsePagination(sp, 20, 100);
  const result = await listDeliveries({ page, limit, status: sp.get("status") || undefined, search: sp.get("search") || undefined });
  const staff = sp.get("staff") === "1" ? await listDeliveryStaff() : undefined;
  return ok(plain(result.items), { meta: { ...pageMeta(result.total, page, limit), ...(staff ? { staff: plain(staff) } : {}) } });
});

const createSchema = z.object({
  orderId: z.string().uuid(),
  courierId: z.string().uuid().nullable().optional(),
  note: z.string().trim().max(300).optional(),
});

export const POST = apiHandler(async (req: NextRequest) => {
  const session = await requirePermission("deliveries.write");
  const body = await readJson(req, createSchema);
  const order = await prisma.order.findUnique({ where: { id: body.orderId }, include: { delivery: true } });
  if (!order) throw new ApiError("Pesanan tidak ditemukan.", 404, "ORDER_NOT_FOUND");
  if (order.fulfillment !== "DELIVERY") throw new ApiError("Pesanan ini bukan pesanan pengiriman.", 422, "NOT_DELIVERY_ORDER");
  if (order.delivery) throw new ApiError("Pengiriman untuk pesanan ini sudah ada.", 409, "DELIVERY_EXISTS");
  if (!order.address || !order.kecamatan) throw new ApiError("Alamat pengiriman pesanan belum lengkap.", 422, "ADDRESS_REQUIRED");
  let courierName: string | null = null;
  let courierId: string | null = null;
  if (body.courierId) {
    const courier = await prisma.user.findUnique({ where: { id: body.courierId } });
    if (!courier) throw new ApiError("Kurir tidak ditemukan.", 422, "COURIER_NOT_FOUND");
    courierId = courier.id; courierName = courier.name;
  }
  const delivery = await prisma.delivery.create({
    data: {
      orderId: order.id, recipientName: order.customerName, phone: order.customerPhone,
      address: order.address, kecamatan: order.kecamatan, village: order.village, landmark: order.landmark,
      lat: order.lat, lng: order.lng, zoneName: order.deliveryZoneName, fee: order.deliveryFee,
      courierId, courierName, status: courierId ? "ASSIGNED" : "PENDING", assignedAt: courierId ? new Date() : null,
      notes: body.note || null,
    },
    include: deliveryInclude,
  });
  publish("delivery.updated", { deliveryId: delivery.id, orderId: order.id, status: delivery.status });
  await prisma.auditLog.create({ data: { userId: session.id, userName: session.name, action: "DELIVERY_CREATE", entity: "delivery", entityId: delivery.id, ip: getClientIp(req) } });
  return ok(plain(delivery), { status: 201 });
});
