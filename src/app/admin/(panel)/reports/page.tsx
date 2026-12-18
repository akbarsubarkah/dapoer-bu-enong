import type { Metadata } from "next";
import { ReportsView } from "@/components/admin/ReportsView";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Laporan" };

export default async function AdminReportsPage({ searchParams }: { searchParams: Promise<{ type?: string }> }) {
  const sp = await searchParams;
  return <ReportsView initialType={sp.type || "sales"} />;
}
