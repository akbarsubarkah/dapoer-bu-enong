import type { Metadata } from "next";
import { NotificationsView } from "@/components/admin/NotificationsView";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Notifikasi" };

export default async function AdminNotificationsPage() {
  const siteUrl = (process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3200").replace(/\/$/, "");
  const configured = Boolean(process.env.WHATSAPP_PHONE_NUMBER_ID && process.env.WHATSAPP_API_TOKEN);
  return (
    <NotificationsView
      configured={configured}
      webhookUrl={`${siteUrl}/api/v1/integrations/whatsapp/webhook`}
      verifyTokenConfigured={Boolean(process.env.WHATSAPP_VERIFY_TOKEN)}
      templateMode={process.env.WHATSAPP_USE_TEMPLATE === "true"}
    />
  );
}
