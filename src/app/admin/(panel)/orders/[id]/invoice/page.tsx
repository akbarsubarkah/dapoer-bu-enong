import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { requireStaff } from "@/lib/auth";
import { getOrderDetail } from "@/lib/order-service";
import { getSettings } from "@/lib/settings";
import { plain } from "@/lib/serialize";
import { formatDateTimeWIB, formatRupiah, toNum } from "@/lib/format";
import { ORDER_STATUS_META, PAYMENT_METHOD_LABEL } from "@/lib/constants";
import { PrintButton } from "@/components/admin/PrintButton";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Nota Thermal 58mm" };

export default async function ThermalNotaPage({ params }: { params: Promise<{ id: string }> }) {
  await requireStaff();
  const { id } = await params;
  const [orderRaw, settings] = await Promise.all([getOrderDetail(id), getSettings()]);
  if (!orderRaw) notFound();
  const order = plain(orderRaw);
  const items = order.items;
  const pay = order.payment;
  const paymentStatusLabel =
    order.paymentStatus === "PAID"
      ? "LUNAS"
      : order.paymentStatus === "WAITING_VERIFICATION"
        ? "MENUNGGU VERIFIKASI"
        : order.paymentStatus === "REFUNDED"
          ? "REFUND"
          : order.paymentStatus === "FAILED"
            ? "DITOLAK"
            : "BELUM BAYAR";

  return (
    <div className="min-h-screen bg-[#f3ede4] py-6 print:bg-white print:py-0">
      <div className="no-print mx-auto mb-4 flex w-full max-w-[280px] items-center justify-between gap-2 px-2">
        <Link href={`/admin/orders/${id}`} className="btn btn-outline btn-sm">
          <ArrowLeft className="h-3.5 w-3.5" /> Kembali
        </Link>
        <PrintButton label="Cetak Nota 58mm" />
      </div>

      <div
        id="print-area"
        className="print-58mm mx-auto w-full max-w-[240px] rounded-xl border border-line bg-white px-3 py-4 font-mono text-[10px] leading-snug text-black shadow-sm print:max-w-none print:rounded-none print:border-0 print:shadow-none"
      >
        {/* Header Toko */}
        <div className="border-b border-dashed border-stone-400 pb-2.5 text-center">
          <p className="text-[12.5px] font-bold uppercase tracking-wide">{settings.businessName}</p>
          {settings.tagline ? <p className="text-[9px] text-stone-600">{settings.tagline}</p> : null}
          <p className="mt-1 text-[9px] text-stone-700">{settings.address}</p>
          <p className="text-[9px] text-stone-700">WA: {settings.whatsappNumber}</p>
        </div>

        {/* Info Pesanan */}
        <div className="space-y-0.5 border-b border-dashed border-stone-400 py-2 text-[9.5px]">
          <div className="flex justify-between gap-2">
            <span>No. Nota</span>
            <span className="font-bold">{order.orderNumber}</span>
          </div>
          <div className="flex justify-between gap-2">
            <span>Tanggal</span>
            <span>{formatDateTimeWIB(order.createdAt)}</span>
          </div>
          <div className="flex justify-between gap-2">
            <span>Layanan</span>
            <span>{order.fulfillment === "DELIVERY" ? "Delivery" : "Ambil Sendiri"}</span>
          </div>
          <div className="flex justify-between gap-2">
            <span>Status</span>
            <span>{ORDER_STATUS_META[order.status].label}</span>
          </div>
        </div>

        {/* Info Pelanggan */}
        <div className="border-b border-dashed border-stone-400 py-2.5 text-[10.5px]">
          <p className="font-bold">{order.customerName} ({order.customerPhone})</p>
          {order.fulfillment === "DELIVERY" && order.address ? (
            <p className="mt-0.5 text-[10px] text-stone-700">
              {order.address}
              {order.village ? `, ${order.village}` : ""}
              {order.kecamatan ? `, Kec. ${order.kecamatan}` : ""}
              {order.landmark ? ` (${order.landmark})` : ""}
            </p>
          ) : null}
        </div>

        {/* Daftar Item */}
        <div className="space-y-2 border-b border-dashed border-stone-400 py-2.5">
          {items.map((it) => (
            <div key={it.id}>
              <p className="font-semibold">
                {it.productName}
                {it.variantName ? ` (${it.variantName})` : ""}
              </p>
              <div className="flex justify-between text-[10.5px] text-stone-700">
                <span>
                  {it.quantity} x {formatRupiah(it.unitPrice)}
                </span>
                <span className="font-semibold text-black">{formatRupiah(it.subtotal)}</span>
              </div>
              {it.notes ? <p className="text-[9.5px] italic text-stone-600">* {it.notes}</p> : null}
            </div>
          ))}
        </div>

        {/* Ringkasan Total */}
        <div className="space-y-1 border-b border-dashed border-stone-400 py-2 text-[10px]">
          <div className="flex justify-between">
            <span>Subtotal</span>
            <span>{formatRupiah(order.subtotal)}</span>
          </div>
          {toNum(order.discount) > 0 ? (
            <div className="flex justify-between">
              <span>Diskon{order.voucherCode ? ` (${order.voucherCode})` : ""}</span>
              <span>- {formatRupiah(order.discount)}</span>
            </div>
          ) : null}
          {order.fulfillment === "DELIVERY" ? (
            <div className="flex justify-between">
              <span>Ongkir{order.deliveryZoneName ? ` (${order.deliveryZoneName})` : ""}</span>
              <span>{toNum(order.deliveryFee) === 0 ? "Gratis" : formatRupiah(order.deliveryFee)}</span>
            </div>
          ) : null}
          <div className="flex justify-between border-t border-dashed border-stone-400 pt-1 text-[11.5px] font-bold">
            <span>TOTAL</span>
            <span>{formatRupiah(order.total)}</span>
          </div>
        </div>

        {/* Pembayaran */}
        <div className="space-y-0.5 border-b border-dashed border-stone-400 py-2.5 text-[10.5px]">
          <div className="flex justify-between">
            <span>Metode</span>
            <span>{pay ? PAYMENT_METHOD_LABEL[pay.method] : "-"}</span>
          </div>
          <div className="flex justify-between font-bold">
            <span>Pembayaran</span>
            <span>{paymentStatusLabel}</span>
          </div>
          {order.notes ? <p className="pt-1 text-[10px] text-stone-700">Cat: {order.notes}</p> : null}
        </div>

        {/* Footer */}
        <div className="pt-3 text-center text-[10px] text-stone-700">
          <p className="font-bold text-black">Terima kasih sudah memesan!</p>
          <p className="mt-0.5">{settings.businessName}</p>
        </div>
      </div>
    </div>
  );
}
