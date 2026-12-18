import type { Metadata } from "next";
import { OrdersView } from "@/components/admin/OrdersView";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Pesanan & Pengiriman" };

export default async function AdminOrdersPage({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  const sp = await searchParams;
  return <OrdersView initialStatus={sp.status || ""} />;
}
