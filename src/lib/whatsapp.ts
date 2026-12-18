import type { NotificationLog } from "@prisma/client";
import { prisma } from "./prisma";
import { normalizePhone, waLink } from "./format";

export function isWhatsAppConfigured(): boolean {
  return Boolean(process.env.WHATSAPP_PHONE_NUMBER_ID && process.env.WHATSAPP_API_TOKEN);
}

export function whatsappFallbackLink(phone: string, message: string): string {
  return waLink(phone, message);
}

export function templateNameFor(templateKey: string): string {
  if (templateKey.startsWith("order_")) return process.env.WHATSAPP_TEMPLATE_ORDER || "order_update";
  if (templateKey.startsWith("payment_")) return process.env.WHATSAPP_TEMPLATE_PAYMENT || "payment_update";
  if (templateKey.startsWith("admin_")) return process.env.WHATSAPP_TEMPLATE_ORDER || "order_update";
  return process.env.WHATSAPP_TEMPLATE_DEFAULT || "hello_world";
}

type SendResult = { ok: boolean; response: string; error?: string };

export async function sendViaProvider(log: Pick<NotificationLog, "recipientPhone" | "message" | "templateKey">): Promise<SendResult> {
  if (!isWhatsAppConfigured()) {
    return { ok: false, response: "", error: "WhatsApp Cloud API belum dikonfigurasi." };
  }
  const base = process.env.WHATSAPP_API_URL || "https://graph.facebook.com";
  const version = process.env.WHATSAPP_API_VERSION || "v20.0";
  const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID as string;
  const token = process.env.WHATSAPP_API_TOKEN as string;
  const to = normalizePhone(log.recipientPhone);
  const useTemplate = process.env.WHATSAPP_USE_TEMPLATE === "true";

  const payload = useTemplate
    ? {
        messaging_product: "whatsapp",
        to,
        type: "template",
        template: {
          name: templateNameFor(log.templateKey),
          language: { code: process.env.WHATSAPP_TEMPLATE_LANG || "id" },
          components: [{ type: "body", parameters: [{ type: "text", text: log.message.slice(0, 1024) }] }],
        },
      }
    : {
        messaging_product: "whatsapp",
        recipient_type: "individual",
        to,
        type: "text",
        text: { preview_url: false, body: log.message.slice(0, 4096) },
      };

  try {
    const res = await fetch(`${base}/${version}/${phoneNumberId}/messages`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(15000),
    });
    const text = await res.text();
    if (!res.ok) return { ok: false, response: text.slice(0, 1500), error: `HTTP ${res.status}` };
    return { ok: true, response: text.slice(0, 1500) };
  } catch (e: unknown) {
    return { ok: false, response: "", error: e instanceof Error ? e.message : "Gagal menghubungi provider" };
  }
}

export async function processWhatsAppQueue(limit = 20): Promise<{ processed: number; sent: number; failed: number; skipped: number }> {
  const now = new Date();

  if (!isWhatsAppConfigured()) {
    const pending = await prisma.notificationLog.findMany({
      where: { status: { in: ["PENDING", "FAILED"] } },
      orderBy: { createdAt: "asc" },
      take: limit,
    });
    for (const log of pending) {
      await prisma.notificationLog.update({
        where: { id: log.id },
        data: {
          status: "SKIPPED",
          nextAttemptAt: null,
          providerResponse: JSON.stringify({
            fallback: "click_to_chat",
            link: whatsappFallbackLink(log.recipientPhone, log.message),
            note: "WhatsApp Cloud API belum dikonfigurasi — gunakan tautan click-to-chat.",
          }),
        },
      });
    }
    return { processed: pending.length, sent: 0, failed: 0, skipped: pending.length };
  }

  const logs = await prisma.notificationLog.findMany({
    where: {
      status: { in: ["PENDING", "FAILED"] },
      attempts: { lt: 3 },
      OR: [{ nextAttemptAt: null }, { nextAttemptAt: { lte: now } }],
    },
    orderBy: { createdAt: "asc" },
    take: limit,
  });

  let sent = 0;
  let failed = 0;
  for (const log of logs) {
    const result = await sendViaProvider(log);
    const attempts = log.attempts + 1;
    if (result.ok) {
      sent++;
      await prisma.notificationLog.update({
        where: { id: log.id },
        data: {
          status: "SENT", attempts, sentAt: new Date(), providerResponse: result.response,
          error: null, nextAttemptAt: null,
        },
      });
    } else {
      failed++;
      const backoffMin = Math.min(60, Math.pow(2, attempts));
      await prisma.notificationLog.update({
        where: { id: log.id },
        data: {
          status: "FAILED", attempts, providerResponse: result.response.slice(0, 1500),
          error: result.error || "Gagal mengirim", nextAttemptAt: new Date(Date.now() + backoffMin * 60_000),
        },
      });
    }
  }
  return { processed: logs.length, sent, failed, skipped: 0 };
}

export async function sendWhatsAppDirect(args: {
  phone: string; message: string; templateKey?: string; recipientName?: string; recipientType?: string;
}): Promise<NotificationLog> {
  const phone = normalizePhone(args.phone);
  const configured = isWhatsAppConfigured();
  const log = await prisma.notificationLog.create({
    data: {
      channel: "WHATSAPP",
      recipientType: args.recipientType || "MANUAL",
      recipientName: args.recipientName || null,
      recipientPhone: phone,
      templateKey: args.templateKey || "manual",
      message: args.message,
      status: configured ? "PENDING" : "SKIPPED",
      attempts: 0,
      idempotencyKey: `manual:${Date.now()}:${Math.random().toString(36).slice(2, 10)}`,
      nextAttemptAt: configured ? new Date() : null,
      providerResponse: configured
        ? null
        : JSON.stringify({ fallback: "click_to_chat", link: whatsappFallbackLink(phone, args.message), note: "WhatsApp Cloud API belum dikonfigurasi." }),
    },
  });
  if (!configured) return log;

  const result = await sendViaProvider(log);
  const attempts = 1;
  if (result.ok) {
    return prisma.notificationLog.update({
      where: { id: log.id },
      data: { status: "SENT", attempts, sentAt: new Date(), providerResponse: result.response, nextAttemptAt: null },
    });
  }
  return prisma.notificationLog.update({
    where: { id: log.id },
    data: {
      status: "FAILED", attempts, error: result.error || "Gagal mengirim",
      providerResponse: result.response, nextAttemptAt: new Date(Date.now() + 2 * 60_000),
    },
  });
}

/** Jalankan antrean di latar belakang tanpa menahan response HTTP. */
export function kickWhatsAppQueue(): void {
  if (!isWhatsAppConfigured()) return;
  setTimeout(() => {
    processWhatsAppQueue().catch((e) => console.error("[wa-queue]", e));
  }, 80);
}
