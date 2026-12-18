import type { Metadata } from "next";
import { CustomersView } from "@/components/admin/CustomersView";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Pelanggan" };

export default function AdminCustomersPage() {
  return <CustomersView />;
}
