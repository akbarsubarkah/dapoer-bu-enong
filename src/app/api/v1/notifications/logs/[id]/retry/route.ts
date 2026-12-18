import type { NextRequest } from "next/server";
import { apiHandler, ok, requirePermission, ApiError } from "@/lib/api";
import { prisma } from "@/lib/prisma";
import { isWhatsAppConfigured, sendViaProvider, whatsappFallbackLink } from "@/lib/whatsapp";
import { plain } from "@/lib/serialize";

export const dynamic = "force-dynamic";

export const POST = apiHandler(async (_req: NextRequest, ctx: { params: Promise<{ id: string }> }) => {
  await requirePermission("notifications.write");
  const { id } = await ctx.params;
  const log = await prisma.notificationLog.findUnique({ where: { id } });
  if (!log) throw new ApiError("Log notifikasi tidak ditemukan.", 404, "LOG_NOT_FOUND");
  if (log.status === "SENT") return ok(plain(log), { meta: { alreadySent: true } });

  if (!isWhatsAppConfigured()) {
    const updated = await prisma.notificationLog.update({
      where: { id },
      data: {
        status: "SKIPPED",
        providerResponse: JSON.stringify({ fallback: "click_to_chat", link: whatsappFallbackLink(log.recipientPhone, log.message), note: "WhatsApp Cloud API belum dikonfigurasi." }),
      },
    });
    return ok(plain(updated), { meta: { configured: false, fallbackLink: whatsappFallbackLink(log.recipientPhone, log.message) } });
  }

  const result = await sendViaProvider(log);
  const attempts = log.attempts + 1;
  const updated = await prisma.notificationLog.update({
    where: { id },
    data: result.ok
      ? { status: "SENT", attempts, sentAt: new Date(), providerResponse: result.response, error: null, nextAttemptAt: null }
      : { status: "FAILED", attempts, error: result.error || "Gagal mengirim", providerResponse: result.response, nextAttemptAt: new Date(Date.now() + Math.min(60, Math.pow(2, attempts)) * 60_000) },
  });
  return ok(plain(updated), { meta: { configured: true, ok: result.ok } });
});
