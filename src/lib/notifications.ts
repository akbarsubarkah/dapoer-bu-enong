import type { NotificationType, OrderStatus, Prisma } from "@prisma/client";
import { prisma } from "./prisma";
import { getSettings } from "./settings";
import { formatRupiah, normalizePhone } from "./format";
import { isWhatsAppConfigured, whatsappFallbackLink } from "./whatsapp";

type Db = Prisma.TransactionClient;

export function siteUrl(): string {
  return (process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3200").replace(/\/$/, "");
}

export async function createAdminNotification(
  db: Db,
  data: { title: string; message: string; type: NotificationType; link?: string | null; userId?: string | null }
): Promise<void> {
  await db.notification.create({
    data: { title: data.title, message: data.message, type: data.type, link: data.link || null, userId: data.userId || null },
  });
}

export async function queueWhatsApp(
  db: Db,
  data: {
    recipientType: "CUSTOMER" | "ADMIN";
    recipientName?: string | null;
    recipientPhone: string;
    templateKey: string;
    message: string;
    idempotencyKey: string;
    orderId?: string | null;
  }
): Promise<void> {
  const phone = normalizePhone(data.recipientPhone);
  if (!phone) return;
  const configured = isWhatsAppConfigured();
  try {
    await db.notificationLog.create({
      data: {
        channel: "WHATSAPP",
        recipientType: data.recipientType,
        recipientName: data.recipientName || null,
        recipientPhone: phone,
        templateKey: data.templateKey,
        message: data.message,
        status: configured ? "PENDING" : "SKIPPED",
        attempts: 0,
        idempotencyKey: data.idempotencyKey,
        orderId: data.orderId || null,
        nextAttemptAt: configured ? new Date() : null,
        providerResponse: configured
          ? null
          : JSON.stringify({
              fallback: "click_to_chat",
              link: whatsappFallbackLink(phone, data.message),
              note: "WhatsApp Cloud API belum dikonfigurasi.",
            }),
      },
    });
  } catch (e: unknown) {
    if ((e as { code?: string })?.code !== "P2002") console.error("[wa] gagal enqueue", e);
  }
}

export const ORDER_TEMPLATE_KEY: Record<OrderStatus, string> = {
  PENDING: "order_received",
  CONFIRMED: "order_confirmed",
  PREPARING: "order_preparing",
  READY: "order_ready",
  OUT_FOR_DELIVERY: "order_out_for_delivery",
  DELIVERED: "order_delivered",
  CANCELLED: "order_cancelled",
};

export function buildOrderMessage(args: {
  status: OrderStatus;
  customerName: string;
  orderNumber: string;
  total: number;
  trackingUrl: string;
  businessName: string;
  reason?: string | null;
}): string {
  const { customerName, orderNumber, total, trackingUrl, businessName } = args;
  const totalText = formatRupiah(total);
  switch (args.status) {
    case "PENDING":
      return `Halo ${customerName}, terima kasih sudah memesan di ${businessName}! Pesanan ${orderNumber} (${totalText}) sudah kami terima dan menunggu konfirmasi. Lacak pesanan: ${trackingUrl}`;
    case "CONFIRMED":
      return `Halo ${customerName}, pesanan ${orderNumber} sudah dikonfirmasi. Total ${totalText}. Kami segera siapkan pesanan Anda. Lacak: ${trackingUrl}`;
    case "PREPARING":
      return `Halo ${customerName}, pesanan ${orderNumber} sedang disiapkan di dapur kami. Lacak: ${trackingUrl}`;
    case "READY":
      return `Halo ${customerName}, pesanan ${orderNumber} sudah siap dan segera diantar/diambil. Lacak: ${trackingUrl}`;
    case "OUT_FOR_DELIVERY":
      return `Halo ${customerName}, pesanan ${orderNumber} sedang dalam perjalanan ke alamat Anda. Mohon siapkan pembayaran bila COD (${totalText}). Lacak: ${trackingUrl}`;
    case "DELIVERED":
      return `Halo ${customerName}, pesanan ${orderNumber} telah selesai. Terima kasih sudah berbelanja di ${businessName}!`;
    case "CANCELLED":
      return `Halo ${customerName}, pesanan ${orderNumber} dibatalkan.${args.reason ? ` Alasan: ${args.reason}.` : ""} Silakan hubungi kami bila ada pertanyaan.`;
    default:
      return `Pesanan ${orderNumber} diperbarui. Lacak: ${trackingUrl}`;
  }
}

export async function notifyOrderStatusWhatsApp(
  db: Db,
  args: {
    order: { id: string; orderNumber: string; customerName: string; customerPhone: string; guestToken: string; total: number };
    status: OrderStatus;
    eventId: string;
    settings?: { businessName: string };
    reason?: string | null;
  }
): Promise<void> {
  const settings = args.settings ?? (await getSettings());
  const trackingUrl = `${siteUrl()}/track/${args.order.orderNumber}?token=${args.order.guestToken}`;
  const message = buildOrderMessage({
    status: args.status,
    customerName: args.order.customerName,
    orderNumber: args.order.orderNumber,
    total: args.order.total,
    trackingUrl,
    businessName: settings.businessName,
    reason: args.reason,
  });
  await queueWhatsApp(db, {
    recipientType: "CUSTOMER",
    recipientName: args.order.customerName,
    recipientPhone: args.order.customerPhone,
    templateKey: ORDER_TEMPLATE_KEY[args.status],
    message,
    idempotencyKey: `wa:order-status:${args.eventId}:customer`,
    orderId: args.order.id,
  });
}

export type AdminOrderEvent = "admin_new_order" | "admin_order_confirmed" | "admin_order_cancelled" | "admin_payment_proof" | "admin_payment_verified" | "admin_order_ready";

export async function notifyAdminOrderWhatsApp(
  db: Db,
  args: {
    event: AdminOrderEvent;
    eventId: string;
    order: { id: string; orderNumber: string; customerName: string; total: number; source?: string };
    extra?: string;
    settings?: { businessName: string; whatsappNumber: string };
  }
): Promise<void> {
  const settings = args.settings ?? (await getSettings());
  const o = args.order;
  const totalText = formatRupiah(o.total);
  let message = "";
  switch (args.event) {
    case "admin_new_order":
      message = `🔔 Pesanan baru ${o.orderNumber} dari ${o.customerName} (${o.source === "POS" ? "POS" : "Online"}) total ${totalText}. Segera konfirmasi di dashboard.`;
      break;
    case "admin_order_confirmed":
      message = `✅ Pesanan ${o.orderNumber} dikonfirmasi. Total ${totalText}.`;
      break;
    case "admin_order_cancelled":
      message = `❌ Pesanan ${o.orderNumber} dibatalkan. ${args.extra || ""}`.trim();
      break;
    case "admin_payment_proof":
      message = `💳 Bukti pembayaran baru untuk pesanan ${o.orderNumber} (${totalText}). Menunggu verifikasi admin.`;
      break;
    case "admin_payment_verified":
      message = `💰 Pembayaran pesanan ${o.orderNumber} sebesar ${totalText} telah terverifikasi.`;
      break;
    case "admin_order_ready":
      message = `🍽️ Pesanan ${o.orderNumber} siap diambil/dikirim. ${args.extra || ""}`.trim();
      break;
  }
  await queueWhatsApp(db, {
    recipientType: "ADMIN",
    recipientName: "Admin",
    recipientPhone: settings.whatsappNumber,
    templateKey: args.event,
    message,
    idempotencyKey: `wa:${args.event}:${args.eventId}:admin`,
    orderId: o.id,
  });
}

export async function notifyAdminStockWhatsApp(
  db: Db,
  args: {
    status: "LOW_STOCK" | "OUT_OF_STOCK";
    eventId: string;
    itemName: string;
    remaining: string;
    minStock?: string;
  }
): Promise<void> {
  try {
    const settings = await getSettings();
    const message =
      args.status === "OUT_OF_STOCK"
        ? `🚨 Stok habis: ${args.itemName}. Segera lakukan pembelian atau penyesuaian stok.`
        : `⚠️ Stok menipis: ${args.itemName} tersisa ${args.remaining} (minimum ${args.minStock || "0"}).`;
    await queueWhatsApp(db, {
      recipientType: "ADMIN",
      recipientName: "Admin",
      recipientPhone: settings.whatsappNumber,
      templateKey: args.status === "OUT_OF_STOCK" ? "admin_out_of_stock" : "admin_low_stock",
      message,
      idempotencyKey: `wa:stock:${args.eventId}:admin`,
    });
  } catch (e) {
    console.error("[notifications] gagal membuat notifikasi stok WA", e);
  }
}

export async function notifyLowStockInApp(
  db: Db,
  args: { status: "LOW_STOCK" | "OUT_OF_STOCK"; itemName: string; remaining: string; type?: "PRODUCT" | "INGREDIENT" }
): Promise<void> {
  const title = args.status === "OUT_OF_STOCK" ? "Stok habis" : "Stok menipis";
  const msg =
    args.status === "OUT_OF_STOCK"
      ? `${args.itemName} habis (0). Segera lakukan pembelian atau penyesuaian stok.`
      : `${args.itemName} tersisa ${args.remaining}.`;
  await createAdminNotification(db, {
    title,
    message: msg,
    type: args.status === "OUT_OF_STOCK" ? "OUT_OF_STOCK" : "LOW_STOCK",
    link: "/admin/inventory",
  });
}

export async function getAdminWhatsappNumber(): Promise<string> {
  const s = await getSettings();
  return s.whatsappNumber;
}

export { prisma };
