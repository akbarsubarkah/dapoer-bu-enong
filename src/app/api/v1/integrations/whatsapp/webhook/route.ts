import type { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { normalizePhone } from "@/lib/format";
import { publish } from "@/lib/realtime";

export const dynamic = "force-dynamic";

// Verifikasi webhook Meta / WhatsApp Business Cloud API
export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams;
  const mode = sp.get("hub.mode");
  const token = sp.get("hub.verify_token");
  const challenge = sp.get("hub.challenge");
  const expected = process.env.WHATSAPP_VERIFY_TOKEN || "";
  if (mode === "subscribe" && expected && token === expected) {
    return new Response(challenge || "", { status: 200, headers: { "Content-Type": "text/plain" } });
  }
  return new Response("Forbidden", { status: 403 });
}

type WaValue = {
  messaging_product?: string;
  metadata?: { display_phone_number?: string; phone_number_id?: string };
  contacts?: { profile?: { name?: string }; wa_id?: string }[];
  messages?: { from?: string; id?: string; timestamp?: string; type?: string; text?: { body?: string }; button?: { text?: string }; interactive?: { button_reply?: { title?: string } } }[];
  statuses?: { id?: string; status?: string; timestamp?: string; recipient_id?: string; errors?: unknown }[];
};

export async function POST(req: NextRequest) {
  let body: { entry?: { changes?: { field?: string; value?: WaValue }[] }[] };
  try {
    body = await req.json();
  } catch {
    return new Response("Invalid JSON", { status: 400 });
  }
  try {
    for (const entry of body.entry || []) {
      for (const change of entry.changes || []) {
        const value = change.value || {};
        const contactName = value.contacts?.[0]?.profile?.name || "";
        for (const msg of value.messages || []) {
          const from = normalizePhone(msg.from || "");
          if (!from) continue;
          const text = msg.text?.body || msg.button?.text || msg.interactive?.button_reply?.title || `[${msg.type || "pesan"}]`;
          const idempotencyKey = `inbound:${msg.id || `${from}:${msg.timestamp || Date.now()}`}`;
          try {
            await prisma.notificationLog.create({
              data: {
                channel: "WHATSAPP_IN", recipientType: "CUSTOMER", recipientName: contactName || null,
                recipientPhone: from, templateKey: "inbound", message: text, status: "SENT",
                attempts: 0, idempotencyKey, sentAt: new Date(), providerResponse: JSON.stringify(msg),
              },
            });
          } catch (e) {
            if ((e as { code?: string }).code !== "P2002") throw e;
          }
          publish("whatsapp.inbound", { from, name: contactName, message: text });
        }
        for (const st of value.statuses || []) {
          // Update status pengiriman bila id pesan provider tersimpan di providerResponse
          const candidates = await prisma.notificationLog.findMany({
            where: { channel: "WHATSAPP", status: { in: ["PENDING", "SENT", "FAILED"] }, providerResponse: { contains: st.id || "__none__" } },
            take: 5,
          });
          for (const log of candidates) {
            if (st.status === "failed" && log.status !== "SENT") {
              await prisma.notificationLog.update({ where: { id: log.id }, data: { status: "FAILED", error: "Provider melaporkan gagal", providerResponse: JSON.stringify(st) } });
            }
          }
        }
      }
    }
  } catch (e) {
    console.error("[whatsapp-webhook]", e);
  }
  return new Response("EVENT_RECEIVED", { status: 200 });
}
