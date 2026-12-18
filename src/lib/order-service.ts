import { randomBytes } from "node:crypto";
import { Prisma, type KitchenTicketStatus, type OrderSource, type OrderStatus, type UserRole } from "@prisma/client";
import type { z } from "zod";
import { prisma } from "./prisma";
import { ApiError } from "./errors";
import { resolveTransition } from "./order-status";
import {
  calcCashChange, calcDeliveryFee, calcOrderTotal, effectiveUnitPrice, validateVoucher,
} from "./pricing";
import { formatRupiah, normalizePhone, round2, toNum, ymdCompactWIB } from "./format";
import { getSettings } from "./settings";
import { deductOrderStock, restoreOrderStock } from "./stock-service";
import { hppFromProduct, type ProductWithRecipe } from "./recipe";
import {
  createAdminNotification, notifyAdminOrderWhatsApp, notifyOrderStatusWhatsApp,
} from "./notifications";
import { kickWhatsAppQueue } from "./whatsapp";
import { publish } from "./realtime";
import { writeAudit } from "./audit";
import type { onlineOrderSchema, posOrderSchema } from "./validation";

export type Db = Prisma.TransactionClient;
export type Actor = { id?: string | null; name?: string | null; role: UserRole | "SYSTEM" };
export type OnlineOrderInput = z.infer<typeof onlineOrderSchema>;
export type PosOrderInput = z.infer<typeof posOrderSchema>;

export const orderInclude = {
  items: true,
  statusHistory: { orderBy: { createdAt: "asc" as const } },
  delivery: { include: { proofs: { orderBy: { createdAt: "desc" as const } }, courier: { select: { id: true, name: true, role: true } } } },
  payment: { include: { proofs: { orderBy: { createdAt: "desc" as const } } } },
  kitchenTicket: { include: { items: true } },
  voucherUsage: true,
  customer: { select: { id: true, name: true, phone: true, email: true } },
} satisfies Prisma.OrderInclude;

export type OrderFull = Prisma.OrderGetPayload<{ include: typeof orderInclude }>;

export function appendNote(existing: string | null | undefined, extra: string): string {
  if (!existing) return extra;
  if (existing.includes(extra)) return existing;
  return `${existing} | ${extra}`;
}

/** Nomor unik harian: DBE-YYYYMMDD-0001 / PAY-... / PUR-... / EXP-... (aman dari race via advisory lock). */
export async function nextDailyNumber(
  tx: Db,
  kind: "order" | "payment" | "purchase" | "expense",
  date: Date = new Date()
): Promise<string> {
  const ymd = ymdCompactWIB(date);
  const prefix = { order: "DBE", payment: "PAY", purchase: "PUR", expense: "EXP" }[kind];
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`seq:${kind}:${ymd}`}))`;
  const startsWith = `${prefix}-${ymd}-`;
  let count = 0;
  if (kind === "order") count = await tx.order.count({ where: { orderNumber: { startsWith } } });
  else if (kind === "payment") count = await tx.payment.count({ where: { paymentNumber: { startsWith } } });
  else if (kind === "purchase") count = await tx.purchase.count({ where: { purchaseNumber: { startsWith } } });
  else count = await tx.expense.count({ where: { expenseNumber: { startsWith } } });
  return `${startsWith}${String(count + 1).padStart(4, "0")}`;
}

type ProductForOrder = Prisma.ProductGetPayload<{
  include: {
    variants: true;
    inventoryBalance: true;
    recipe: { include: { items: { include: { ingredient: true } } } };
  };
}>;

async function loadProductsForOrder(tx: Db, items: { productId: string }[]): Promise<Map<string, ProductForOrder>> {
  const ids = Array.from(new Set(items.map((i) => i.productId)));
  const products = await tx.product.findMany({
    where: { id: { in: ids } },
    include: {
      variants: { orderBy: { sortOrder: "asc" } },
      inventoryBalance: true,
      recipe: { include: { items: { include: { ingredient: true } } } },
    },
  });
  return new Map(products.map((p) => [p.id, p]));
}

type ComputedLine = {
  productId: string; productName: string; productSku: string | null;
  variantId: string | null; variantName: string | null;
  unitPrice: number; costPrice: number; quantity: number; notes: string | null; subtotal: number;
};

function computeOrderLines(
  items: { productId: string; variantId?: string | null; quantity: number; notes?: string }[],
  productMap: Map<string, ProductForOrder>
): { lines: ComputedLine[]; subtotal: number } {
  const lines: ComputedLine[] = [];
  const needByProduct = new Map<string, number>();

  for (const item of items) {
    const p = productMap.get(item.productId);
    if (!p || p.deletedAt) throw new ApiError("Produk tidak ditemukan.", 404, "PRODUCT_NOT_FOUND");
    if (!p.isActive) throw new ApiError(`Produk ${p.name} sedang tidak aktif.`, 422, "PRODUCT_INACTIVE");
    if (!p.isAvailable) throw new ApiError(`Produk ${p.name} sedang habis dan tidak dapat dipesan.`, 409, "PRODUCT_UNAVAILABLE");

    let variant: { id: string; name: string; priceDelta: Prisma.Decimal } | null = null;
    if (item.variantId) {
      const found = p.variants.find((v) => v.id === item.variantId && v.isActive);
      if (!found) throw new ApiError(`Varian untuk produk ${p.name} tidak ditemukan.`, 422, "VARIANT_NOT_FOUND");
      variant = { id: found.id, name: found.name, priceDelta: found.priceDelta };
    }

    const unitPrice = effectiveUnitPrice(p, variant?.priceDelta ?? 0);
    const costPrice = hppFromProduct(p as unknown as ProductWithRecipe);
    const quantity = item.quantity;
    const subtotal = round2(unitPrice * quantity);
    lines.push({
      productId: p.id, productName: p.name, productSku: p.sku,
      variantId: variant?.id ?? null, variantName: variant?.name ?? null,
      unitPrice, costPrice, quantity, notes: item.notes?.trim() || null, subtotal,
    });
    if (p.trackStock) needByProduct.set(p.id, (needByProduct.get(p.id) || 0) + quantity);
  }

  for (const [productId, need] of needByProduct) {
    const p = productMap.get(productId)!;
    const available = p.inventoryBalance ? toNum(p.inventoryBalance.quantity) : 0;
    if (available + 0.0005 < need) {
      throw new ApiError(
        `Stok ${p.name} tidak mencukupi (tersisa ${available}).`,
        409,
        "INSUFFICIENT_STOCK",
        { productId, productName: p.name, available, needed: need }
      );
    }
  }

  const subtotal = round2(lines.reduce((acc, l) => acc + l.subtotal, 0));
  return { lines, subtotal };
}

function orderItemCreates(lines: ComputedLine[]) {
  return lines.map((l) => ({
    productId: l.productId, productName: l.productName, productSku: l.productSku,
    variantId: l.variantId, variantName: l.variantName,
    unitPrice: l.unitPrice, costPrice: l.costPrice, quantity: l.quantity, notes: l.notes, subtotal: l.subtotal,
  }));
}

async function ticketItemsFromOrder(tx: Db, orderId: string) {
  const items = await tx.orderItem.findMany({ where: { orderId }, orderBy: { createdAt: "asc" } });
  return items.map((i) => ({
    orderItemId: i.id, productName: i.productName, variantName: i.variantName, quantity: i.quantity, notes: i.notes,
  }));
}

export type CreateOnlineResult = {
  orderId: string;
  orderNumber: string;
  guestToken: string;
  trackingUrl: string;
  status: OrderStatus;
  paymentStatus: string;
  paymentMethod: string;
  subtotal: number;
  discount: number;
  deliveryFee: number;
  total: number;
  trackingToken: string;
};

export async function createOnlineOrder(
  input: OnlineOrderInput,
  opts: { session?: { id: string; role: UserRole } | null; ip?: string } = {}
): Promise<CreateOnlineResult> {
  const settings = await getSettings();
  const zone = await prisma.deliveryZone.findUnique({ where: { id: input.zoneId } });
  if (!zone || !zone.isActive) throw new ApiError("Wilayah pengiriman tidak ditemukan atau tidak aktif.", 422, "ZONE_NOT_FOUND");
  if (zone.kecamatan.trim().toLowerCase() !== input.kecamatan.trim().toLowerCase()) {
    throw new ApiError("Kecamatan tidak sesuai dengan zona pengiriman yang dipilih.", 422, "ZONE_MISMATCH");
  }

  let scheduledAt: Date | null = null;
  if (input.scheduleType === "SCHEDULED") {
    if (!input.scheduledAt) throw new ApiError("Waktu pengiriman wajib dipilih.", 422, "SCHEDULE_REQUIRED");
    const raw = input.scheduledAt;
    const iso = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(raw) ? `${raw}:00+07:00` : raw;
    scheduledAt = new Date(iso);
    if (Number.isNaN(scheduledAt.getTime())) throw new ApiError("Waktu pengiriman tidak valid.", 422, "INVALID_SCHEDULE");
    if (scheduledAt.getTime() < Date.now() - 5 * 60_000) throw new ApiError("Waktu pengiriman tidak boleh di masa lalu.", 422, "INVALID_SCHEDULE");
  }

  const phone = normalizePhone(input.customerPhone);
  if (phone.length < 9) throw new ApiError("Nomor WhatsApp tidak valid.", 422, "INVALID_PHONE");

  const created = await prisma.$transaction(async (tx) => {
    const productMap = await loadProductsForOrder(tx, input.items);
    const { lines, subtotal } = computeOrderLines(input.items, productMap);

    let voucher: Awaited<ReturnType<typeof tx.voucher.findUnique>> = null;
    let voucherDiscount = 0;
    if (input.voucherCode?.trim()) {
      voucher = await tx.voucher.findUnique({ where: { code: input.voucherCode.trim().toUpperCase() } });
      voucherDiscount = validateVoucher(voucher, subtotal).discount;
    }

    const delivery = calcDeliveryFee(subtotal, zone, settings.minOrder);
    const totals = calcOrderTotal({ subtotal, discount: voucherDiscount, deliveryFee: delivery.fee });

    let customerId: string | null = null;
    if (opts.session?.role === "CUSTOMER") {
      const cust = await tx.customer.findUnique({ where: { userId: opts.session.id } });
      if (cust) customerId = cust.id;
    }
    if (!customerId) {
      const existing = await tx.customer.findUnique({ where: { phone } });
      if (existing) customerId = existing.id;
      else {
        const newCust = await tx.customer.create({ data: { name: input.customerName.trim(), phone, email: input.customerEmail || null } });
        customerId = newCust.id;
      }
    }

    const orderNumber = await nextDailyNumber(tx, "order");
    const paymentNumber = await nextDailyNumber(tx, "payment");
    const guestToken = randomBytes(24).toString("hex");

    const order = await tx.order.create({
      data: {
        orderNumber, source: "ONLINE", fulfillment: "DELIVERY", status: "PENDING", paymentStatus: "PENDING",
        customerId, customerName: input.customerName.trim(), customerPhone: phone, customerEmail: input.customerEmail || null,
        guestToken,
        address: input.address.trim(), kecamatan: input.kecamatan.trim(), village: input.village?.trim() || null,
        landmark: input.landmark?.trim() || null, lat: input.lat ?? null, lng: input.lng ?? null,
        deliveryZoneId: zone.id, deliveryZoneName: zone.name,
        deliveryFee: totals.deliveryFee, subtotal: totals.subtotal, discount: totals.discount, total: totals.total,
        voucherId: voucher?.id ?? null, voucherCode: voucher?.code ?? null,
        notes: input.notes?.trim() || null,
        scheduleType: input.scheduleType, scheduledAt,
        items: { create: orderItemCreates(lines) },
        payment: { create: { paymentNumber, method: input.paymentMethod, status: "PENDING", amount: totals.total } },
        delivery: {
          create: {
            recipientName: input.customerName.trim(), phone, address: input.address.trim(), kecamatan: input.kecamatan.trim(),
            village: input.village?.trim() || null, landmark: input.landmark?.trim() || null,
            lat: input.lat ?? null, lng: input.lng ?? null, zoneName: zone.name, fee: totals.deliveryFee,
          },
        },
        statusHistory: {
          create: { fromStatus: null, toStatus: "PENDING", note: "Pesanan dibuat melalui website", changedByName: input.customerName.trim() },
        },
      },
      include: { items: true, payment: true, delivery: true, statusHistory: true },
    });

    await tx.kitchenTicket.create({
      data: {
        orderId: order.id, ticketNumber: orderNumber.replace("DBE-", "T-"), status: "WAITING",
        notes: input.notes?.trim() || null,
        items: {
          create: order.items.map((i) => ({
            orderItemId: i.id, productName: i.productName, variantName: i.variantName, quantity: i.quantity, notes: i.notes,
          })),
        },
      },
    });

    if (voucher) {
      await tx.voucher.update({ where: { id: voucher.id }, data: { usedCount: { increment: 1 } } });
      await tx.voucherUsage.create({
        data: { voucherId: voucher.id, orderId: order.id, customerId, discountAmount: voucherDiscount },
      });
    }

    const history = order.statusHistory[0];
    const orderForMsg = {
      id: order.id, orderNumber, customerName: order.customerName, customerPhone: order.customerPhone,
      guestToken, total: totals.total,
    };
    await notifyOrderStatusWhatsApp(tx, { order: orderForMsg, status: "PENDING", eventId: history.id, settings });
    await notifyAdminOrderWhatsApp(tx, {
      event: "admin_new_order", eventId: history.id,
      order: { id: order.id, orderNumber, customerName: order.customerName, total: totals.total, source: "ONLINE" },
      settings,
    });
    await createAdminNotification(tx, {
      title: "Pesanan online baru",
      message: `${orderNumber} dari ${order.customerName} • ${formatRupiah(totals.total)}`,
      type: "ORDER_NEW",
      link: `/admin/orders/${order.id}`,
    });

    return { order, orderNumber, guestToken, totals, paymentNumber };
  }, { timeout: 25000 });

  kickWhatsAppQueue();
  publish("order.created", {
    orderId: created.order.id, orderNumber: created.orderNumber, source: "ONLINE", status: "PENDING", total: created.totals.total,
  });
  await writeAudit({
    action: "ORDER_CREATE", entity: "order", entityId: created.order.id,
    after: { orderNumber: created.orderNumber, total: created.totals.total, source: "ONLINE" }, ip: opts.ip,
  });

  const siteUrl = (process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3200").replace(/\/$/, "");
  const query = `?token=${created.guestToken}`;
  return {
    orderId: created.order.id,
    orderNumber: created.orderNumber,
    guestToken: created.guestToken,
    trackingToken: created.guestToken,
    trackingUrl: `${siteUrl}/track/${created.orderNumber}${query}`,
    status: "PENDING",
    paymentStatus: "PENDING",
    paymentMethod: created.order.payment!.method,
    subtotal: created.totals.subtotal,
    discount: created.totals.discount,
    deliveryFee: created.totals.deliveryFee,
    total: created.totals.total,
  };
}

export type PosOrderResult = Awaited<ReturnType<typeof createPosOrder>>;

export async function createPosOrder(input: PosOrderInput, actor: Actor) {
  if (!actor?.id) throw new ApiError("Sesi kasir tidak valid. Silakan masuk kembali.", 401, "UNAUTHENTICATED");
  const settings = await getSettings();

  const txResult = await prisma.$transaction(async (tx) => {
    const productMap = await loadProductsForOrder(tx, input.items);
    const { lines, subtotal } = computeOrderLines(input.items, productMap);

    let voucher: Awaited<ReturnType<typeof tx.voucher.findUnique>> = null;
    let voucherDiscount = 0;
    if (input.voucherCode?.trim()) {
      voucher = await tx.voucher.findUnique({ where: { code: input.voucherCode.trim().toUpperCase() } });
      voucherDiscount = validateVoucher(voucher, subtotal).discount;
    }

    const manualDiscount = round2(Math.max(0, input.discount ?? 0));
    const totalDiscount = round2(Math.min(subtotal, voucherDiscount + manualDiscount));
    const totals = calcOrderTotal({ subtotal, discount: totalDiscount, deliveryFee: 0 });

    let receivedAmount = totals.total;
    let changeAmount = 0;
    if (input.paymentMethod === "CASH") {
      if (input.receivedAmount === undefined || input.receivedAmount === null) {
        throw new ApiError("Nominal uang diterima wajib diisi untuk pembayaran tunai.", 422, "RECEIVED_REQUIRED");
      }
      const c = calcCashChange(totals.total, input.receivedAmount);
      if (!c.valid) throw new ApiError("Uang diterima kurang dari total belanja.", 422, "INSUFFICIENT_PAYMENT");
      receivedAmount = round2(input.receivedAmount);
      changeAmount = c.change;
    }

    let customerId: string | null = null;
    const phone = input.customerPhone ? normalizePhone(input.customerPhone) : "";
    const customerName = input.customerName?.trim() || "Pelanggan POS";
    if (phone) {
      const existing = await tx.customer.findUnique({ where: { phone } });
      if (existing) customerId = existing.id;
      else {
        const createdCust = await tx.customer.create({ data: { name: customerName, phone } });
        customerId = createdCust.id;
      }
    }

    const orderNumber = await nextDailyNumber(tx, "order");
    const paymentNumber = await nextDailyNumber(tx, "payment");
    const guestToken = randomBytes(24).toString("hex");
    const now = new Date();

    const order = await tx.order.create({
      data: {
        orderNumber, source: "POS", fulfillment: "PICKUP", status: "CONFIRMED", paymentStatus: "PAID",
        customerId, customerName, customerPhone: phone || "-", guestToken,
        subtotal: totals.subtotal, discount: totals.discount, deliveryFee: 0, total: totals.total,
        voucherId: voucher?.id ?? null, voucherCode: voucher?.code ?? null, notes: input.notes?.trim() || null,
        createdById: actor.id, confirmedAt: now,
        items: { create: orderItemCreates(lines) },
        payment: {
          create: {
            paymentNumber, method: input.paymentMethod, status: "PAID", amount: totals.total,
            receivedAmount, changeAmount, paidAt: now, verifiedAt: now,
            verifiedById: actor.id, verifiedByName: actor.name || "Kasir",
            notes: input.paymentMethod === "CASH" ? "Pembayaran tunai di kasir" : "Pembayaran diterima di kasir",
          },
        },
        statusHistory: {
          create: {
            fromStatus: null, toStatus: "CONFIRMED", note: "Transaksi POS (lunas di kasir)",
            changedById: actor.id, changedByName: actor.name || "Kasir",
          },
        },
      },
      include: { items: true, payment: true, statusHistory: true },
    });

    await deductOrderStock(tx, order.id, actor.id);

    const ticketItems = await ticketItemsFromOrder(tx, order.id);
    await tx.kitchenTicket.create({
      data: {
        orderId: order.id, ticketNumber: orderNumber.replace("DBE-", "T-"), status: "WAITING",
        notes: input.notes?.trim() || null, items: { create: ticketItems },
      },
    });

    if (voucher) {
      await tx.voucher.update({ where: { id: voucher.id }, data: { usedCount: { increment: 1 } } });
      await tx.voucherUsage.create({
        data: { voucherId: voucher.id, orderId: order.id, customerId, discountAmount: voucherDiscount },
      });
    }

    const history = order.statusHistory[0];
    await createAdminNotification(tx, {
      title: "Transaksi POS baru",
      message: `${orderNumber} • ${formatRupiah(totals.total)} (${input.paymentMethod})`,
      type: "ORDER_NEW", link: `/admin/orders/${order.id}`,
    });
    await notifyAdminOrderWhatsApp(tx, {
      event: "admin_new_order", eventId: history.id,
      order: { id: order.id, orderNumber, customerName, total: totals.total, source: "POS" }, settings,
    });

    return { order, orderNumber, totals, paymentNumber };
  }, { timeout: 25000 });

  kickWhatsAppQueue();
  publish("order.created", {
    orderId: txResult.order.id, orderNumber: txResult.orderNumber, source: "POS", status: "CONFIRMED", total: txResult.totals.total,
  });
  await writeAudit({
    userId: actor.id, userName: actor.name || null, action: "POS_SALE", entity: "order", entityId: txResult.order.id,
    after: { orderNumber: txResult.orderNumber, total: txResult.totals.total, paymentMethod: input.paymentMethod },
  });

  return buildReceiptPayload(txResult.order, settings, actor.name || "Kasir");
}

export function buildReceiptPayload(
  order: Prisma.OrderGetPayload<{ include: { items: true; payment: true } }>,
  settings: { businessName: string; address: string; whatsappNumber: string; tagline?: string | null },
  cashierName: string
) {
  return {
    orderId: order.id,
    orderNumber: order.orderNumber,
    createdAt: order.createdAt.toISOString(),
    cashierName,
    businessName: settings.businessName,
    businessAddress: settings.address,
    businessPhone: settings.whatsappNumber,
    customerName: order.customerName,
    customerPhone: order.customerPhone,
    source: order.source,
    status: order.status,
    paymentStatus: order.paymentStatus,
    items: order.items.map((i) => ({
      productName: i.productName, variantName: i.variantName, quantity: i.quantity,
      unitPrice: toNum(i.unitPrice), discount: toNum(i.discount), notes: i.notes, subtotal: toNum(i.subtotal),
    })),
    subtotal: toNum(order.subtotal),
    discount: toNum(order.discount),
    deliveryFee: toNum(order.deliveryFee),
    total: toNum(order.total),
    voucherCode: order.voucherCode,
    notes: order.notes,
    payment: order.payment
      ? {
          method: order.payment.method, status: order.payment.status, amount: toNum(order.payment.amount),
          receivedAmount: order.payment.receivedAmount === null ? null : toNum(order.payment.receivedAmount),
          changeAmount: order.payment.changeAmount === null ? null : toNum(order.payment.changeAmount),
          paidAt: order.payment.paidAt ? order.payment.paidAt.toISOString() : null,
          cashierName: order.payment.verifiedByName || cashierName,
        }
      : null,
  };
}

/**
 * Perubahan status pesanan dengan validasi transisi, reservasi/pengembalian stok,
 * sinkronisasi tiket dapur, pengiriman, pembayaran, riwayat, dan notifikasi.
 */
export async function changeOrderStatus(
  orderId: string,
  target: OrderStatus,
  actor: Actor,
  opts: { note?: string; reason?: string } = {}
): Promise<OrderFull> {
  const settings = await getSettings();
  const before = await prisma.order.findUnique({ where: { id: orderId }, select: { status: true } });
  if (!before) throw new ApiError("Pesanan tidak ditemukan.", 404, "ORDER_NOT_FOUND");

  const updated = await prisma.$transaction(async (tx) => {
    const order = await tx.order.findUnique({ where: { id: orderId }, include: { items: true, payment: true, delivery: true } });
    if (!order) throw new ApiError("Pesanan tidak ditemukan.", 404, "ORDER_NOT_FOUND");

    const steps = resolveTransition(order.status, target, {
      role: actor.role, fulfillment: order.fulfillment, source: order.source,
    });

    let currentStatus: OrderStatus = order.status;
    let stockDeductedAt = order.stockDeductedAt;
    const now = new Date();

    for (const step of steps) {
      if (step === "CONFIRMED") {
        if (!stockDeductedAt) {
          await deductOrderStock(tx, order.id, actor.id || null);
          stockDeductedAt = new Date();
        }
      }

      if (step === "CANCELLED") {
        if (stockDeductedAt) await restoreOrderStock(tx, order.id, actor.id || null);
        const usage = await tx.voucherUsage.findUnique({ where: { orderId: order.id } });
        if (usage) {
          await tx.voucher.updateMany({ where: { id: usage.voucherId, usedCount: { gt: 0 } }, data: { usedCount: { decrement: 1 } } });
          await tx.voucherUsage.delete({ where: { id: usage.id } });
        }
        if (order.payment) {
          if (order.payment.status === "PAID") {
            await tx.payment.update({
              where: { id: order.payment.id },
              data: { status: "REFUNDED", notes: appendNote(order.payment.notes, `Refund: ${opts.reason || "pesanan dibatalkan"}`) },
            });
          } else if (order.payment.status === "PENDING" || order.payment.status === "WAITING_VERIFICATION") {
            await tx.payment.update({
              where: { id: order.payment.id },
              data: { status: "FAILED", notes: appendNote(order.payment.notes, `Dibatalkan: ${opts.reason || "pesanan dibatalkan"}`) },
            });
          }
        }
      }

      const data: Prisma.OrderUncheckedUpdateInput = { status: step };
      if (step === "CONFIRMED") {
        data.confirmedAt = now;
        if (currentStatus === "PREPARING") { data.preparingAt = null; data.readyAt = null; }
      }
      if (step === "PREPARING") {
        data.preparingAt = now;
        if (currentStatus === "READY") data.readyAt = null;
      }
      if (step === "READY") data.readyAt = now;
      if (step === "OUT_FOR_DELIVERY") data.outForDeliveryAt = now;
      if (step === "DELIVERED") data.deliveredAt = now;
      if (step === "CANCELLED") {
        data.cancelledAt = now;
        data.cancelReason = opts.reason || opts.note || "Dibatalkan";
        if (order.paymentStatus === "PAID") data.paymentStatus = "REFUNDED";
        else if (order.paymentStatus === "PENDING" || order.paymentStatus === "WAITING_VERIFICATION") data.paymentStatus = "FAILED";
      }
      if (opts.note && step === "CONFIRMED") data.kitchenNotes = appendNote(order.kitchenNotes, opts.note);

      await tx.order.update({ where: { id: order.id }, data });

      const history = await tx.orderStatusHistory.create({
        data: {
          orderId: order.id, fromStatus: currentStatus, toStatus: step,
          note: step === "CANCELLED" ? (opts.reason || opts.note || null) : (opts.note || null),
          changedById: actor.id || null,
          changedByName: actor.name || (actor.role === "SYSTEM" ? "Sistem" : null),
        },
      });

      // Sinkronisasi tiket dapur
      const ticket = await tx.kitchenTicket.findUnique({ where: { orderId: order.id } });
      if (ticket) {
        const ticketData: Prisma.KitchenTicketUncheckedUpdateInput = {};
        let ticketStatus: KitchenTicketStatus | null = null;
        if (step === "CONFIRMED") { ticketStatus = "WAITING"; ticketData.startedAt = null; ticketData.readyAt = null; ticketData.completedAt = null; }
        if (step === "PREPARING") { ticketStatus = "PREPARING"; ticketData.startedAt = now; ticketData.readyAt = null; ticketData.completedAt = null; }
        if (step === "READY") { ticketStatus = "READY"; ticketData.readyAt = now; }
        if (step === "DELIVERED") { ticketStatus = "COMPLETED"; ticketData.completedAt = now; }
        if (step === "CANCELLED") { ticketStatus = "CANCELLED"; ticketData.completedAt = now; }
        if (ticketStatus) {
          await tx.kitchenTicket.update({ where: { id: ticket.id }, data: { ...ticketData, status: ticketStatus } });
        }
      }

      // Sinkronisasi pengiriman
      if (order.delivery) {
        if (step === "OUT_FOR_DELIVERY") {
          await tx.delivery.update({
            where: { id: order.delivery.id },
            data: { status: "IN_TRANSIT", departedAt: order.delivery.departedAt ?? now },
          });
        }
        if (step === "DELIVERED") {
          await tx.delivery.update({
            where: { id: order.delivery.id },
            data: { status: "DELIVERED", arrivedAt: order.delivery.arrivedAt ?? now, receiverName: order.delivery.receiverName ?? order.customerName },
          });
        }
        if (step === "CANCELLED" && order.delivery.status !== "DELIVERED") {
          await tx.delivery.update({
            where: { id: order.delivery.id },
            data: { status: "FAILED", notes: appendNote(order.delivery.notes, `Dibatalkan: ${opts.reason || opts.note || "pesanan dibatalkan"}`) },
          });
        }
      }

      // Notifikasi
      const orderForMsg = {
        id: order.id, orderNumber: order.orderNumber, customerName: order.customerName,
        customerPhone: order.customerPhone, guestToken: order.guestToken, total: toNum(order.total),
      };
      await notifyOrderStatusWhatsApp(tx, {
        order: orderForMsg, status: step, eventId: history.id, settings,
        reason: step === "CANCELLED" ? (opts.reason || opts.note || null) : null,
      });
      if (step === "CANCELLED") {
        await notifyAdminOrderWhatsApp(tx, {
          event: "admin_order_cancelled", eventId: history.id,
          order: { ...orderForMsg, source: order.source }, extra: opts.reason || "", settings,
        });
      }
      if (step === "READY" && order.fulfillment === "DELIVERY") {
        await notifyAdminOrderWhatsApp(tx, {
          event: "admin_order_ready", eventId: history.id,
          order: { ...orderForMsg, source: order.source }, settings,
        });
      }
      if (step === "DELIVERED") {
        await createAdminNotification(tx, {
          title: "Pesanan selesai", message: `${order.orderNumber} telah diterima oleh ${order.customerName}.`,
          type: "ORDER_STATUS", link: `/admin/orders/${order.id}`,
        });
      }

      currentStatus = step;
    }

    return tx.order.findUniqueOrThrow({ where: { id: order.id }, include: orderInclude });
  }, { timeout: 25000 });

  kickWhatsAppQueue();
  publish("order.updated", {
    orderId: updated.id, orderNumber: updated.orderNumber, status: updated.status, source: updated.source,
  });
  publish("kitchen.refresh", { orderId: updated.id });
  await writeAudit({
    userId: actor.id || null, userName: actor.name || null, action: "ORDER_STATUS_CHANGE", entity: "order", entityId: orderId,
    before: { status: before.status }, after: { status: updated.status, note: opts.note || null, reason: opts.reason || null },
  });

  return updated;
}

export async function cancelOrder(orderId: string, reason: string, actor: Actor): Promise<OrderFull> {
  return changeOrderStatus(orderId, "CANCELLED", actor, { reason, note: reason });
}

export async function getOrderDetail(orderId: string): Promise<OrderFull | null> {
  return prisma.order.findUnique({ where: { id: orderId }, include: orderInclude });
}

export type KitchenOrderView = {
  id: string; orderNumber: string; source: OrderSource; fulfillment: string; status: OrderStatus;
  paymentStatus: string; paymentMethod: string | null; customerName: string;
  notes: string | null; kitchenNotes: string | null;
  createdAt: string; confirmedAt: string | null; preparingAt: string | null; readyAt: string | null;
  targetMinutes: number; ticketStatus: string | null; ticketNotes: string | null;
  items: { id: string; productName: string; variantName: string | null; quantity: number; notes: string | null }[];
};

export async function getKitchenOrders(filter?: { source?: string }): Promise<KitchenOrderView[]> {
  const where: Prisma.OrderWhereInput = { status: { in: ["PENDING", "CONFIRMED", "PREPARING", "READY"] } };
  if (filter?.source === "ONLINE" || filter?.source === "POS") where.source = filter.source;

  const orders = await prisma.order.findMany({
    where,
    orderBy: [{ createdAt: "asc" }],
    include: {
      items: { include: { product: { select: { prepTimeMinutes: true } } } },
      kitchenTicket: true,
      payment: { select: { method: true, status: true } },
    },
  });

  return orders.map((o) => {
    const prepTimes = o.items.map((i) => i.product?.prepTimeMinutes || 15);
    const targetMinutes = Math.max(8, ...prepTimes);
    return {
      id: o.id, orderNumber: o.orderNumber, source: o.source, fulfillment: o.fulfillment, status: o.status,
      paymentStatus: o.paymentStatus, paymentMethod: o.payment?.method ?? null, customerName: o.customerName,
      notes: o.notes, kitchenNotes: o.kitchenNotes,
      createdAt: o.createdAt.toISOString(), confirmedAt: o.confirmedAt?.toISOString() ?? null,
      preparingAt: o.preparingAt?.toISOString() ?? null, readyAt: o.readyAt?.toISOString() ?? null,
      targetMinutes, ticketStatus: o.kitchenTicket?.status ?? null, ticketNotes: o.kitchenTicket?.notes ?? null,
      items: o.items.map((i) => ({ id: i.id, productName: i.productName, variantName: i.variantName, quantity: i.quantity, notes: i.notes })),
    };
  });
}

export async function getPosTransactions(args: { page?: number; limit?: number; date?: string } = {}) {
  const page = Math.max(1, args.page || 1);
  const limit = Math.min(50, Math.max(1, args.limit || 15));
  const where: Prisma.OrderWhereInput = { source: "POS" };
  if (args.date) {
    const from = new Date(`${args.date}T00:00:00+07:00`);
    const to = new Date(from.getTime() + 86400000);
    if (!Number.isNaN(from.getTime())) where.createdAt = { gte: from, lt: to };
  }
  const [total, orders] = await Promise.all([
    prisma.order.count({ where }),
    prisma.order.findMany({
      where, orderBy: { createdAt: "desc" }, skip: (page - 1) * limit, take: limit,
      include: { items: true, payment: true },
    }),
  ]);
  return { total, page, limit, orders };
}
