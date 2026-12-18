import type { Metadata } from "next";
import { FinanceView } from "@/components/admin/FinanceView";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Keuangan" };

export default function AdminFinancePage() {
  return <FinanceView />;
}
