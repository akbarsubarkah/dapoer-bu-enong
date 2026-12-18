import type { NextRequest } from "next/server";
import { apiHandler, ok, readJson, requirePermission } from "@/lib/api";
import { whatsappSendSchema } from "@/lib/validation";
import { isWhatsAppConfigured, sendWhatsAppDirect, whatsappFallbackLink } from "@/lib/whatsapp";
import { plain } from "@/lib/serialize";

export const dynamic = "force-dynamic";

export const POST = apiHandler(async (req: NextRequest) => {
  await requirePermission("notifications.write");
  const body = await readJson(req, whatsappSendSchema);
  const log = await sendWhatsAppDirect({ phone: body.phone, message: body.message, templateKey: body.templateKey });
  return ok(plain(log), {
    status: 201,
    meta: {
      configured: isWhatsAppConfigured(),
      ...(log.status === "SKIPPED" ? { fallbackLink: whatsappFallbackLink(body.phone, body.message) } : {}),
    },
  });
});
