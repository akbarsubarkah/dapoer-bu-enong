import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { Prisma, type PaymentMethod, type PaymentStatus, type UserRole } from "@prisma/client";
import { prisma } from "./prisma";
import { ApiError } from "./errors";
import { formatRupiah, toNum } from "./format";
import { getSettings } from "./settings";
import { appendNote, orderInclude, type Actor, type OrderFull } from "./order-service";
import {
  createAdminNotification, notifyAdminOrderWhatsApp, queueWhatsApp, siteUrl, type AdminOrderEvent,
} from "./notifications";
import { kickWhatsAppQueue } from "./whatsapp";
import { publish } from "./realtime";
import { writeAudit } from "./audit";
import { saveUpload } from "./storage";

export function safeCompare(a: string, b: string): boolean {
  const ha = createHash("sha256").update(a).digest();
  const hb = createHash("sha256").update(b).digest();
  return timingSafeEqual(ha, hb);
}

export async function authorizeTrackingOrder(
  orderNumber: string,
  token?: string | null,
  session?: { id: string; role: UserRole } | null
): Promise<OrderFull> {
  const order = await prisma.order.findUnique({ where: { orderNumber }, include: orderInclude });
  if (!order) throw new ApiError("Pesanan tidak ditemukan.", 404, "ORDER_NOT_FOUND");

  let authorized = false;
  if (token && order.guestToken && safeCompare(token.trim(), order.guestToken)) authorized = true;
  if (!authorized && session?.role === "CUSTOMER") {
    const customer = await prisma.customer.findUnique({ where: { userId: session.id }, select: { id: true } });
    if (customer && order.customerId === customer.id) authorized = true;
  }
  if (!authorized) throw new ApiError("Token pelacakan tidak valid atau tidak memiliki akses ke pesanan ini.", 403, "INVALID_TRACKING_TOKEN");
  return order;
}

async function sendCustomerPaymentWa(
  db: Prisma.TransactionClient,
  args: {
    order: { id: string; orderNumber: string; customerName: string; customerPhone: string; guestToken: string };
    key: "payment_verified" | "payment_rejected" | "payment_refunded";
    amount: number;
    eventId: string;
    reason?: string;
  }
): Promise<void> {
  const trackingUrl = `${siteUrl()}/track/${args.order.orderNumber}?token=${args.order.guestToken}`;
  const total = formatRupiah(args.amount);
  let message = "";
  if (args.key === "payment_verified") {
    message = `Halo ${args.order.customerName}, pembayaran pesanan ${args.order.orderNumber} sebesar ${total} sudah terverifikasi (LUNAS). Terima kasih! Lacak: ${trackingUrl}`;
  } else if (args.key === "payment_rejected") {
    message = `Halo ${args.order.customerName}, bukti pembayaran pesanan ${args.order.orderNumber} ditolak.${args.reason ? ` Alasan: ${args.reason}.` : ""} Silakan unggah ulang bukti pembayaran: ${trackingUrl}`;
  } else {
    message = `Halo ${args.order.customerName}, pembayaran pesanan ${args.order.orderNumber} sebesar ${total} telah dikembalikan (refund).${args.reason ? ` Catatan: ${args.reason}.` : ""}`;
  }
  await queueWhatsApp(db, {
    recipientType: "CUSTOMER", recipientName: args.order.customerName, recipientPhone: args.order.customerPhone,
    templateKey: args.key, message, idempotencyKey: `wa:${args.key}:${args.eventId}:customer`, orderId: args.order.id,
  });
}

export async function uploadPaymentProof(args: {
  orderNumber: string;
  token?: string | null;
  session?: { id: string; role: UserRole } | null;
  file: File;
  note?: string;
}): Promise<OrderFull> {
  const order = await authorizeTrackingOrder(args.orderNumber, args.token, args.session);
  const payment = order.payment;
  if (!payment) throw new ApiError("Tagihan pembayaran tidak ditemukan.", 404, "PAYMENT_NOT_FOUND");
  if (payment.method === "COD" || payment.method === "CASH") {
    throw new ApiError("Pembayaran COD/tunai tidak memerlukan bukti transfer.", 422, "PROOF_NOT_REQUIRED");
  }
  if (payment.status === "PAID") throw new ApiError("Pembayaran pesanan ini sudah lunas.", 409, "ALREADY_PAID");
  if (payment.status === "REFUNDED") throw new ApiError("Pembayaran sudah dikembalikan.", 409, "PAYMENT_REFUNDED");
  if (order.status === "CANCELLED") throw new ApiError("Pesanan sudah dibatalkan.", 409, "ORDER_CANCELLED");

  const uploaded = await saveUpload(args.file, "payment-proof");
  const settings = await getSettings();

  const result = await prisma.$transaction(async (tx) => {
    const proof = await tx.paymentProof.create({
      data: { paymentId: payment.id, imageUrl: uploaded.url, note: args.note?.trim() || null, uploadedBy: order.customerName },
    });
    await tx.payment.update({ where: { id: payment.id }, data: { status: "WAITING_VERIFICATION" } });
    await tx.order.update({ where: { id: order.id }, data: { paymentStatus: "WAITING_VERIFICATION" } });

    await createAdminNotification(tx, {
      title: "Bukti pembayaran baru",
      message: `${order.orderNumber} • ${order.customerName} • ${formatRupiah(payment.amount)} menunggu verifikasi.`,
      type: "PAYMENT", link: `/admin/orders/${order.id}`,
    });
    await notifyAdminOrderWhatsApp(tx, {
      event: "admin_payment_proof", eventId: proof.id,
      order: { id: order.id, orderNumber: order.orderNumber, customerName: order.customerName, total: toNum(payment.amount), source: order.source },
      settings,
    });
    return proof;
  });

  kickWhatsAppQueue();
  publish("payment.updated", { orderId: order.id, orderNumber: order.orderNumber, paymentStatus: "WAITING_VERIFICATION" });
  await writeAudit({
    userName: order.customerName, action: "PAYMENT_PROOF_UPLOAD", entity: "payment", entityId: payment.id,
    after: { orderNumber: order.orderNumber, proofId: result.id, url: uploaded.url },
  });
  return authorizeTrackingOrder(args.orderNumber, args.token, args.session);
}

export async function verifyPayment(
  paymentId: string,
  actor: Actor,
  input: { reference?: string; notes?: string; receivedAmount?: number } = {}
): Promise<{ status: PaymentStatus; orderId: string }> {
  const settings = await getSettings();
  const payment = await prisma.payment.findUnique({ where: { id: paymentId }, include: { order: true, proofs: true } });
  if (!payment) throw new ApiError("Pembayaran tidak ditemukan.", 404, "PAYMENT_NOT_FOUND");
  if (payment.status === "PAID") return { status: "PAID", orderId: payment.orderId };
  if (payment.status === "REFUNDED") throw new ApiError("Pembayaran sudah dikembalikan.", 409, "PAYMENT_REFUNDED");
  if (payment.order.status === "CANCELLED") throw new ApiError("Pesanan sudah dibatalkan.", 409, "ORDER_CANCELLED");
  if ((payment.method === "BANK_TRANSFER" || payment.method === "QRIS") && payment.proofs.length === 0) {
    throw new ApiError("Belum ada bukti pembayaran yang diunggah untuk diverifikasi.", 409, "PROOF_REQUIRED");
  }

  const now = new Date();
  await prisma.$transaction(async (tx) => {
    await tx.payment.update({
      where: { id: payment.id },
      data: {
        status: "PAID", paidAt: payment.paidAt ?? now, verifiedAt: now,
        verifiedById: actor.id || null, verifiedByName: actor.name || "Admin",
        reference: input.reference?.trim() || payment.reference,
        notes: input.notes?.trim() ? appendNote(payment.notes, input.notes.trim()) : payment.notes,
        receivedAmount: input.receivedAmount ?? payment.amount,
      },
    });
    await tx.order.update({ where: { id: payment.orderId }, data: { paymentStatus: "PAID" } });
    await createAdminNotification(tx, {
      title: "Pembayaran terverifikasi",
      message: `${payment.order.orderNumber} • ${formatRupiah(toNum(payment.amount))} dinyatakan lunas.`,
      type: "PAYMENT", link: `/admin/orders/${payment.orderId}`,
    });
    await sendCustomerPaymentWa(tx, {
      order: {
        id: payment.order.id, orderNumber: payment.order.orderNumber, customerName: payment.order.customerName,
        customerPhone: payment.order.customerPhone, guestToken: payment.order.guestToken,
      },
      key: "payment_verified", amount: toNum(payment.amount), eventId: `${payment.id}:verified`,
    });
    await notifyAdminOrderWhatsApp(tx, {
      event: "admin_payment_verified", eventId: `${payment.id}:verified`,
      order: { id: payment.order.id, orderNumber: payment.order.orderNumber, customerName: payment.order.customerName, total: toNum(payment.amount), source: payment.order.source },
      settings,
    });
  });

  kickWhatsAppQueue();
  publish("payment.updated", { orderId: payment.orderId, orderNumber: payment.order.orderNumber, paymentStatus: "PAID" });
  await writeAudit({
    userId: actor.id || null, userName: actor.name || null, action: "PAYMENT_VERIFY", entity: "payment", entityId: payment.id,
    before: { status: payment.status }, after: { status: "PAID", method: payment.method, amount: toNum(payment.amount) },
  });
  return { status: "PAID", orderId: payment.orderId };
}

export async function rejectPayment(paymentId: string, actor: Actor, reason: string): Promise<{ status: PaymentStatus; orderId: string }> {
  const payment = await prisma.payment.findUnique({ where: { id: paymentId }, include: { order: true } });
  if (!payment) throw new ApiError("Pembayaran tidak ditemukan.", 404, "PAYMENT_NOT_FOUND");
  if (payment.status === "PAID") throw new ApiError("Pembayaran sudah lunas. Gunakan fitur refund bila perlu.", 409, "ALREADY_PAID");
  if (payment.status === "REFUNDED") throw new ApiError("Pembayaran sudah dikembalikan.", 409, "PAYMENT_REFUNDED");

  await prisma.$transaction(async (tx) => {
    await tx.payment.update({
      where: { id: payment.id },
      data: { status: "FAILED", notes: appendNote(payment.notes, `Ditolak: ${reason}`), verifiedById: actor.id || null, verifiedByName: actor.name || "Admin", verifiedAt: new Date() },
    });
    await tx.order.update({ where: { id: payment.orderId }, data: { paymentStatus: "FAILED" } });
    await createAdminNotification(tx, {
      title: "Pembayaran ditolak", message: `${payment.order.orderNumber} • ${payment.order.customerName} • ${reason}`,
      type: "PAYMENT", link: `/admin/orders/${payment.orderId}`,
    });
    await sendCustomerPaymentWa(tx, {
      order: {
        id: payment.order.id, orderNumber: payment.order.orderNumber, customerName: payment.order.customerName,
        customerPhone: payment.order.customerPhone, guestToken: payment.order.guestToken,
      },
      key: "payment_rejected", amount: toNum(payment.amount), eventId: `${payment.id}:rejected:${Date.now()}`, reason,
    });
  });

  kickWhatsAppQueue();
  publish("payment.updated", { orderId: payment.orderId, orderNumber: payment.order.orderNumber, paymentStatus: "FAILED" });
  await writeAudit({
    userId: actor.id || null, userName: actor.name || null, action: "PAYMENT_REJECT", entity: "payment", entityId: payment.id,
    before: { status: payment.status }, after: { status: "FAILED", reason },
  });
  return { status: "FAILED", orderId: payment.orderId };
}

export async function refundPayment(paymentId: string, actor: Actor, reason: string): Promise<{ status: PaymentStatus; orderId: string }> {
  const payment = await prisma.payment.findUnique({ where: { id: paymentId }, include: { order: true } });
  if (!payment) throw new ApiError("Pembayaran tidak ditemukan.", 404, "PAYMENT_NOT_FOUND");
  if (payment.status !== "PAID") throw new ApiError("Hanya pembayaran lunas yang dapat direfund.", 409, "NOT_PAID");

  await prisma.$transaction(async (tx) => {
    await tx.payment.update({
      where: { id: payment.id },
      data: { status: "REFUNDED", notes: appendNote(payment.notes, `Refund: ${reason}`), verifiedById: actor.id || null, verifiedByName: actor.name || "Admin", verifiedAt: new Date() },
    });
    await tx.order.update({ where: { id: payment.orderId }, data: { paymentStatus: "REFUNDED" } });
    await createAdminNotification(tx, {
      title: "Pembayaran direfund", message: `${payment.order.orderNumber} • ${formatRupiah(toNum(payment.amount))} • ${reason}`,
      type: "PAYMENT", link: `/admin/orders/${payment.orderId}`,
    });
    await sendCustomerPaymentWa(tx, {
      order: {
        id: payment.order.id, orderNumber: payment.order.orderNumber, customerName: payment.order.customerName,
        customerPhone: payment.order.customerPhone, guestToken: payment.order.guestToken,
      },
      key: "payment_refunded", amount: toNum(payment.amount), eventId: `${payment.id}:refunded:${Date.now()}`, reason,
    });
  });

  kickWhatsAppQueue();
  publish("payment.updated", { orderId: payment.orderId, orderNumber: payment.order.orderNumber, paymentStatus: "REFUNDED" });
  await writeAudit({
    userId: actor.id || null, userName: actor.name || null, action: "PAYMENT_REFUND", entity: "payment", entityId: payment.id,
    before: { status: payment.status }, after: { status: "REFUNDED", reason },
  });
  return { status: "REFUNDED", orderId: payment.orderId };
}

export async function listPayments(args: {
  page?: number; limit?: number; status?: string; method?: string; search?: string;
  from?: Date; to?: Date;
}) {
  const page = Math.max(1, args.page || 1);
  const limit = Math.min(100, Math.max(1, args.limit || 20));
  const where: Prisma.PaymentWhereInput = {};
  if (args.status) where.status = args.status as PaymentStatus;
  if (args.method) where.method = args.method as PaymentMethod;
  if (args.from || args.to) where.createdAt = { ...(args.from ? { gte: args.from } : {}), ...(args.to ? { lt: args.to } : {}) };
  if (args.search) {
    where.OR = [
      { paymentNumber: { contains: args.search, mode: "insensitive" } },
      { order: { orderNumber: { contains: args.search, mode: "insensitive" } } },
      { order: { customerName: { contains: args.search, mode: "insensitive" } } },
    ];
  }
  const [total, items] = await Promise.all([
    prisma.payment.count({ where }),
    prisma.payment.findMany({
      where, orderBy: { createdAt: "desc" }, skip: (page - 1) * limit, take: limit,
      include: { order: { select: { id: true, orderNumber: true, customerName: true, customerPhone: true, status: true, source: true } }, proofs: true },
    }),
  ]);
  return { total, page, limit, items };
}
