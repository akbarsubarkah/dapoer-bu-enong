import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requireStaff } from "@/lib/auth";
import { getOrderDetail } from "@/lib/order-service";
import { plain } from "@/lib/serialize";
import { OrderDetailView } from "@/components/admin/OrderDetailView";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Detail Pesanan" };

export default async function AdminOrderDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const session = await requireStaff();
  const { id } = await params;
  const order = await getOrderDetail(id);
  if (!order) notFound();
  return <OrderDetailView initialOrder={plain(order) as never} role={session.role} userName={session.name} />;
}
