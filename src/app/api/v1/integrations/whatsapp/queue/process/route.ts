import { apiHandler, ok, requirePermission } from "@/lib/api";
import { isWhatsAppConfigured, processWhatsAppQueue } from "@/lib/whatsapp";

export const dynamic = "force-dynamic";

export const POST = apiHandler(async () => {
  await requirePermission("notifications.write");
  const result = await processWhatsAppQueue();
  return ok({ ...result, configured: isWhatsAppConfigured() });
});
