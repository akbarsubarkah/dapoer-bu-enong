import type { Metadata } from "next";
import { SettingsView } from "@/components/admin/SettingsView";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Pengaturan" };

export default function AdminSettingsPage() {
  return <SettingsView />;
}
