import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, PackageSearch } from "lucide-react";
import { authorizeTrackingOrder } from "@/lib/payment-service";
import { getPublicSettings } from "@/lib/settings";
import { plain } from "@/lib/serialize";
import { formatDateTimeWIB, formatRupiah, toNum } from "@/lib/format";
import { ORDER_STATUS_META, PAYMENT_METHOD_LABEL } from "@/lib/constants";
import { PrintButton } from "@/components/admin/PrintButton";
import { TrackLookupForm } from "@/components/store/TrackLookupForm";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Nota Digital 58mm" };

type NotaOrder = {
  orderNumber: string;
  createdAt: string;
  status: keyof typeof ORDER_STATUS_META;
  paymentStatus: "PENDING" | "WAITING_VERIFICATION" | "PAID" | "FAILED" | "REFUNDED";
  fulfillment: "DELIVERY" | "PICKUP";
  scheduleType: "ASAP" | "SCHEDULED";
  scheduledAt: string | null;
  customerName: string;
  customerPhone: string;
  customerEmail: string | null;
  address: string | null;
  village: string | null;
  kecamatan: string | null;
  landmark: string | null;
  deliveryZoneName: string | null;
  subtotal: number | string;
  discount: number | string;
  deliveryFee: number | string;
  total: number | string;
  voucherCode: string | null;
  notes: string | null;
  items: {
    id: string;
    productName: string;
    variantName: string | null;
    quantity: number;
    unitPrice: number | string;
    subtotal: number | string;
    notes: string | null;
  }[];
  payment: {
    method: keyof typeof PAYMENT_METHOD_LABEL;
    paidAt: string | null;
    verifiedByName: string | null;
  } | null;
};

export default async function NotaDigitalPage({
  params,
  searchParams,
}: {
  params: Promise<{ orderNumber: string }>;
  searchParams: Promise<{ token?: string }>;
}) {
  const { orderNumber } = await params;
  const sp = await searchParams;
  const token = sp.token || "";

  try {
    const orderRaw = await authorizeTrackingOrder(orderNumber, token || null, null);
    const settings = await getPublicSettings();
    const order = plain(orderRaw) as unknown as NotaOrder;
    const pay = order.payment;
    const backHref = `/track/${order.orderNumber}${token ? `?token=${encodeURIComponent(token)}` : ""}`;
    const paymentLabel =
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
      <div className="min-h-[70vh] bg-[#f3ede4]/60 py-6 print:bg-white print:py-0">
        <div className="no-print mx-auto mb-4 flex w-full max-w-[280px] flex-wrap items-center justify-between gap-2 px-2">
          <Link href={backHref} className="btn btn-outline btn-sm">
            <ArrowLeft className="h-3.5 w-3.5" /> Kembali
          </Link>
          <PrintButton label="Cetak Nota 58mm" />
        </div>

        <div className="px-3 print:px-0">
          <div
            id="print-area"
            className="print-58mm mx-auto w-full max-w-[240px] rounded-xl border border-line bg-white px-3 py-4 font-mono text-[10px] leading-snug text-black shadow-sm print:max-w-none print:rounded-none print:border-0 print:shadow-none"
          >
            {/* Header Nota */}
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
            <div className="border-b border-dashed border-stone-400 py-2 text-[9.5px]">
              <p className="font-bold">{order.customerName} ({order.customerPhone})</p>
              {order.fulfillment === "DELIVERY" && order.address ? (
                <p className="mt-0.5 text-[9px] text-stone-700">
                  {order.address}
                  {order.village ? `, ${order.village}` : ""}
                  {order.kecamatan ? `, Kec. ${order.kecamatan}` : ""}
                  {order.landmark ? ` (${order.landmark})` : ""}
                </p>
              ) : null}
            </div>

            {/* Daftar Item */}
            <div className="space-y-2 border-b border-dashed border-stone-400 py-2">
              {order.items.map((it) => (
                <div key={it.id}>
                  <p className="font-semibold">
                    {it.productName}
                    {it.variantName ? ` (${it.variantName})` : ""}
                  </p>
                  <div className="flex justify-between text-[9.5px] text-stone-700">
                    <span>
                      {it.quantity} x {formatRupiah(it.unitPrice)}
                    </span>
                    <span className="font-semibold text-black">{formatRupiah(it.subtotal)}</span>
                  </div>
                  {it.notes ? <p className="text-[9px] italic text-stone-600">* {it.notes}</p> : null}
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
            <div className="space-y-0.5 border-b border-dashed border-stone-400 py-2 text-[9.5px]">
              <div className="flex justify-between">
                <span>Metode</span>
                <span>{pay ? PAYMENT_METHOD_LABEL[pay.method] : "-"}</span>
              </div>
              <div className="flex justify-between font-bold">
                <span>Pembayaran</span>
                <span>{paymentLabel}</span>
              </div>
              {order.notes ? <p className="pt-1 text-[9px] text-stone-700">Cat: {order.notes}</p> : null}
            </div>

            {/* Footer */}
            <div className="pt-2.5 text-center text-[9.5px] text-stone-700">
              <p className="font-bold text-black">Terima kasih sudah memesan!</p>
              <p className="mt-0.5">{settings.businessName}</p>
            </div>
          </div>
        </div>
      </div>
    );
  } catch {
    return (
      <div className="wrap py-12">
        <div className="mx-auto max-w-lg rounded-[2rem] border border-line bg-white p-7 shadow-sm sm:p-9">
          <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-cream text-maroon">
            <PackageSearch className="h-7 w-7" />
          </div>
          <h1 className="mt-5 font-display text-2xl font-black text-ink">Nota tidak dapat diakses</h1>
          <p className="mt-2 text-sm leading-relaxed text-ink-soft">
            Masukkan token pelacakan yang Anda terima di link WhatsApp untuk membuka nota digital pesanan ini.
          </p>
          <div className="mt-6">
            <TrackLookupForm defaultOrderNumber={orderNumber} />
          </div>
        </div>
      </div>
    );
  }
}
