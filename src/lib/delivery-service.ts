import { Prisma, type DeliveryStatus, type UserRole } from "@prisma/client";
import { prisma } from "./prisma";
import { ApiError } from "./errors";
import { toNum } from "./format";
import { appendNote, changeOrderStatus, orderInclude, type Actor, type OrderFull } from "./order-service";
import { createAdminNotification } from "./notifications";
import { publish } from "./realtime";
import { writeAudit } from "./audit";

export const deliveryInclude = {
  order: { select: { id: true, orderNumber: true, status: true, paymentStatus: true, source: true, customerName: true, customerPhone: true, total: true, notes: true, payment: { select: { id: true, method: true, status: true } } } },
  courier: { select: { id: true, name: true, role: true, phone: true } },
  proofs: { orderBy: { createdAt: "desc" as const } },
} satisfies Prisma.DeliveryInclude;

export async function getDeliveryDetail(id: string) {
  return prisma.delivery.findUnique({ where: { id }, include: deliveryInclude });
}

export async function listDeliveries(args: { page?: number; limit?: number; status?: string; search?: string } = {}) {
  const page = Math.max(1, args.page || 1);
  const limit = Math.min(50, Math.max(1, args.limit || 20));
  const where: Prisma.DeliveryWhereInput = {};
  if (args.status) where.status = args.status as DeliveryStatus;
  if (args.search) {
    where.OR = [
      { order: { orderNumber: { contains: args.search, mode: "insensitive" } } },
      { recipientName: { contains: args.search, mode: "insensitive" } },
      { phone: { contains: args.search } },
      { address: { contains: args.search, mode: "insensitive" } },
    ];
  }
  const [total, items] = await Promise.all([
    prisma.delivery.count({ where }),
    prisma.delivery.findMany({
      where, orderBy: { createdAt: "desc" }, skip: (page - 1) * limit, take: limit,
      include: deliveryInclude,
    }),
  ]);
  return { total, page, limit, items };
}

export async function assignDelivery(
  deliveryId: string,
  input: { courierId?: string | null; courierName?: string; notes?: string },
  actor: Actor
) {
  const delivery = await prisma.delivery.findUnique({ where: { id: deliveryId }, include: { order: { select: { status: true, orderNumber: true } } } });
  if (!delivery) throw new ApiError("Pengiriman tidak ditemukan.", 404, "DELIVERY_NOT_FOUND");
  if (delivery.status === "DELIVERED") throw new ApiError("Pengiriman sudah selesai.", 409, "ALREADY_DELIVERED");
  if (delivery.order.status === "CANCELLED") throw new ApiError("Pesanan sudah dibatalkan.", 409, "ORDER_CANCELLED");

  let courierName = input.courierName?.trim() || "";
  let courierId: string | null = null;
  if (input.courierId) {
    const courier = await prisma.user.findUnique({ where: { id: input.courierId } });
    if (!courier || !courier.isActive) throw new ApiError("Petugas pengiriman tidak ditemukan atau tidak aktif.", 422, "COURIER_NOT_FOUND");
    courierId = courier.id;
    courierName = courierName || courier.name;
  }
  if (!courierName) courierName = actor.name || "Petugas";

  const updated = await prisma.delivery.update({
    where: { id: deliveryId },
    data: {
      courierId, courierName, status: delivery.status === "IN_TRANSIT" ? "IN_TRANSIT" : "ASSIGNED",
      assignedAt: delivery.assignedAt ?? new Date(),
      notes: input.notes?.trim() ? appendNote(delivery.notes, input.notes.trim()) : delivery.notes,
    },
    include: deliveryInclude,
  });
  publish("delivery.updated", { deliveryId, orderId: delivery.orderId, status: updated.status });
  await writeAudit({
    userId: actor.id || null, userName: actor.name || null, action: "DELIVERY_ASSIGN", entity: "delivery", entityId: deliveryId,
    after: { courierId, courierName, status: updated.status },
  });
  return updated;
}

function orderActorFor(actor: Actor): Actor {
  if (actor.role === "COURIER") return { id: actor.id, name: actor.name || "Kurir", role: "SYSTEM" };
  return actor;
}

export async function updateDeliveryStatus(
  deliveryId: string,
  input: { status: "ASSIGNED" | "IN_TRANSIT" | "DELIVERED" | "FAILED"; receiverName?: string; note?: string },
  actor: Actor
): Promise<{ delivery: NonNullable<Awaited<ReturnType<typeof getDeliveryDetail>>>; order: OrderFull }> {
  const delivery = await prisma.delivery.findUnique({ where: { id: deliveryId } });
  if (!delivery) throw new ApiError("Pengiriman tidak ditemukan.", 404, "DELIVERY_NOT_FOUND");
  const target = input.status;
  const orderActor = orderActorFor(actor);

  if (target === "IN_TRANSIT") {
    if (delivery.status === "DELIVERED") throw new ApiError("Pengiriman sudah selesai.", 409, "ALREADY_DELIVERED");
    if (delivery.status === "FAILED") throw new ApiError("Pengiriman gagal tidak dapat diberangkatkan.", 409, "DELIVERY_FAILED");
    if (delivery.status === "PENDING" && !delivery.courierName) {
      await assignDelivery(deliveryId, { courierId: actor.role === "COURIER" ? actor.id || null : null, courierName: actor.name || "Petugas" }, actor);
    }
    let order = await prisma.order.findUniqueOrThrow({ where: { id: delivery.orderId }, include: orderInclude });
    if (order.status === "READY") {
      order = await changeOrderStatus(order.id, "OUT_FOR_DELIVERY", orderActor, { note: input.note || "Pesanan diberangkatkan" });
    } else if (order.status !== "OUT_FOR_DELIVERY") {
      throw new ApiError("Pesanan belum siap dikirim. Selesaikan persiapan di dapur terlebih dahulu.", 409, "ORDER_NOT_READY");
    }
    const updatedDelivery = await prisma.delivery.update({
      where: { id: deliveryId },
      data: {
        status: "IN_TRANSIT", departedAt: delivery.departedAt ?? new Date(),
        notes: input.note?.trim() ? appendNote(delivery.notes, input.note.trim()) : delivery.notes,
      },
      include: deliveryInclude,
    });
    publish("delivery.updated", { deliveryId, orderId: delivery.orderId, status: "IN_TRANSIT" });
    await writeAudit({ userId: actor.id || null, userName: actor.name || null, action: "DELIVERY_DEPART", entity: "delivery", entityId: deliveryId });
    return { delivery: updatedDelivery, order: await prisma.order.findUniqueOrThrow({ where: { id: delivery.orderId }, include: orderInclude }) };
  }

  if (target === "DELIVERED") {
    if (delivery.status === "DELIVERED") {
      const order = await prisma.order.findUniqueOrThrow({ where: { id: delivery.orderId }, include: orderInclude });
      return { delivery: (await getDeliveryDetail(deliveryId))!, order };
    }
    if (delivery.status === "FAILED") throw new ApiError("Pengiriman yang gagal tidak dapat ditandai selesai.", 409, "DELIVERY_FAILED");
    let order = await prisma.order.findUniqueOrThrow({ where: { id: delivery.orderId }, include: orderInclude });
    if (order.status === "READY") {
      order = await changeOrderStatus(order.id, "OUT_FOR_DELIVERY", orderActor, { note: "Langsung diantar" });
      order = await changeOrderStatus(order.id, "DELIVERED", orderActor, { note: input.note || `Diterima oleh ${input.receiverName || order.customerName}` });
    } else if (order.status === "OUT_FOR_DELIVERY") {
      order = await changeOrderStatus(order.id, "DELIVERED", orderActor, { note: input.note || `Diterima oleh ${input.receiverName || order.customerName}` });
    } else {
      throw new ApiError("Pesanan belum siap dikirim. Selesaikan persiapan di dapur terlebih dahulu.", 409, "ORDER_NOT_READY");
    }
    const receiverName = input.receiverName?.trim() || delivery.receiverName || order.customerName;
    const updatedDelivery = await prisma.delivery.update({
      where: { id: deliveryId },
      data: {
        status: "DELIVERED", arrivedAt: delivery.arrivedAt ?? new Date(), receiverName, courierName: delivery.courierName || actor.name || null,
        notes: input.note?.trim() ? appendNote(delivery.notes, input.note.trim()) : delivery.notes,
      },
      include: deliveryInclude,
    });
    publish("delivery.updated", { deliveryId, orderId: delivery.orderId, status: "DELIVERED" });
    await writeAudit({ userId: actor.id || null, userName: actor.name || null, action: "DELIVERY_DONE", entity: "delivery", entityId: deliveryId, after: { receiverName } });
    return { delivery: updatedDelivery, order: await prisma.order.findUniqueOrThrow({ where: { id: delivery.orderId }, include: orderInclude }) };
  }

  if (target === "FAILED") {
    if (delivery.status === "DELIVERED") throw new ApiError("Pengiriman sudah selesai.", 409, "ALREADY_DELIVERED");
    const updatedDelivery = await prisma.delivery.update({
      where: { id: deliveryId },
      data: { status: "FAILED", notes: appendNote(delivery.notes, input.note?.trim() || "Pengiriman gagal") },
      include: deliveryInclude,
    });
    await createAdminNotification(prisma, {
      title: "Pengiriman gagal", message: `${updatedDelivery.order.orderNumber} • ${input.note || "Pengiriman gagal"}`, type: "ORDER_STATUS", link: "/admin/deliveries",
    }).catch(() => undefined);
    publish("delivery.updated", { deliveryId, orderId: delivery.orderId, status: "FAILED" });
    await writeAudit({ userId: actor.id || null, userName: actor.name || null, action: "DELIVERY_FAILED", entity: "delivery", entityId: deliveryId, after: { note: input.note || null } });
    return { delivery: updatedDelivery, order: await prisma.order.findUniqueOrThrow({ where: { id: delivery.orderId }, include: orderInclude }) };
  }

  // ASSIGNED
  await assignDelivery(deliveryId, { courierId: input.receiverName ? null : null, notes: input.note }, actor);
  const order = await prisma.order.findUniqueOrThrow({ where: { id: delivery.orderId }, include: orderInclude });
  return { delivery: (await getDeliveryDetail(deliveryId))!, order };
}

export async function addDeliveryProof(args: {
  deliveryId: string;
  imageUrl: string;
  note?: string;
  receiverName?: string;
  actor: Actor;
}) {
  const delivery = await prisma.delivery.findUnique({ where: { id: args.deliveryId } });
  if (!delivery) throw new ApiError("Pengiriman tidak ditemukan.", 404, "DELIVERY_NOT_FOUND");
  const proof = await prisma.deliveryProof.create({
    data: {
      deliveryId: args.deliveryId, imageUrl: args.imageUrl, note: args.note?.trim() || null,
      uploadedById: args.actor.id || null, receiverName: args.receiverName?.trim() || null,
    },
  });
  if (args.receiverName?.trim()) {
    await prisma.delivery.update({ where: { id: args.deliveryId }, data: { receiverName: args.receiverName.trim() } });
  }
  publish("delivery.updated", { deliveryId: args.deliveryId, orderId: delivery.orderId, status: delivery.status });
  await writeAudit({ userId: args.actor.id || null, userName: args.actor.name || null, action: "DELIVERY_PROOF", entity: "delivery", entityId: args.deliveryId, after: { imageUrl: args.imageUrl } });
  return proof;
}

export async function listDeliveryStaff() {
  return prisma.user.findMany({
    where: { isActive: true, deletedAt: null, role: { in: ["COURIER", "ADMIN", "CASHIER"] } },
    select: { id: true, name: true, role: true, phone: true },
    orderBy: { name: "asc" },
  });
}
