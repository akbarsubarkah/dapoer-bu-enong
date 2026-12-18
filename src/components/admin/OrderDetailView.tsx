"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft, Ban, Bike, CheckCircle2, ChefHat, Clock, CreditCard, FileText, MapPin, Phone, Printer, ReceiptText, Save, Truck, Upload, UserRound, Wallet,
} from "lucide-react";
import type { DeliveryStatus, OrderStatus, PaymentMethod, PaymentStatus, UserRole } from "@prisma/client";
import { apiFetch, errorMessage, formatApiDate } from "@/lib/client";
import { formatDateTimeWIB, formatRupiah, waLink } from "@/lib/format";
import {
  DELIVERY_STATUS_META, FULFILLMENT_LABEL, ORDER_STATUS_META, PAYMENT_METHOD_SHORT, PAYMENT_STATUS_META,
} from "@/lib/constants";
import { isBackwardTransition, nextStatuses } from "@/lib/order-status";
import { Badge } from "@/components/ui/primitives";
import { Modal } from "@/components/ui/Modal";
import { toast } from "@/components/ui/toast";

type Proof = { id: string; imageUrl: string; note: string | null; createdAt: string };
type OrderData = {
  id: string; orderNumber: string; guestToken?: string; source: "ONLINE" | "POS"; fulfillment: "DELIVERY" | "PICKUP";
  status: OrderStatus; paymentStatus: PaymentStatus; customerName: string; customerPhone: string; customerEmail: string | null;
  address: string | null; kecamatan: string | null; village: string | null; landmark: string | null; lat: number | null; lng: number | null;
  deliveryZoneName: string | null; deliveryFee: number; subtotal: number; discount: number; total: number; voucherCode: string | null;
  notes: string | null; kitchenNotes: string | null; scheduleType: "ASAP" | "SCHEDULED"; scheduledAt: string | null;
  createdAt: string; deliveredAt: string | null; cancelledAt: string | null; cancelReason: string | null;
  items: { id: string; productName: string; productSku: string | null; variantName: string | null; unitPrice: number; costPrice: number; quantity: number; notes: string | null; subtotal: number }[];
  statusHistory: { id: string; fromStatus: OrderStatus | null; toStatus: OrderStatus; note: string | null; changedByName: string | null; createdAt: string }[];
  delivery: {
    id: string; courierId: string | null; courierName: string | null; recipientName: string; phone: string; address: string;
    kecamatan: string; village: string | null; landmark: string | null; lat: number | null; lng: number | null;
    zoneName: string | null; fee: number; status: DeliveryStatus; notes: string | null; receiverName: string | null;
    departedAt: string | null; arrivedAt: string | null; proofs: Proof[];
  } | null;
  payment: {
    id: string; paymentNumber: string; method: PaymentMethod; status: PaymentStatus; amount: number; receivedAmount: number | null;
    changeAmount: number | null; reference: string | null; notes: string | null; paidAt: string | null; verifiedAt: string | null;
    verifiedByName: string | null; proofs: Proof[];
  } | null;
  kitchenTicket: { id: string; status: string; notes: string | null } | null;
};

const STATUS_ACTION: Partial<Record<OrderStatus, string>> = {
  CONFIRMED: "Konfirmasi Pesanan", PREPARING: "Mulai Siapkan", READY: "Tandai Siap",
  OUT_FOR_DELIVERY: "Kirim Sekarang", DELIVERED: "Tandai Selesai", CANCELLED: "Batalkan Pesanan",
};

export function OrderDetailView({ initialOrder, role, userName }: { initialOrder: OrderData; role: UserRole; userName: string }) {
  const router = useRouter();
  const [order, setOrder] = useState<OrderData>(initialOrder);
  const [busy, setBusy] = useState("");
  const [kitchenNotes, setKitchenNotes] = useState(initialOrder.kitchenNotes || "");

  const [cancelOpen, setCancelOpen] = useState(false);
  const [cancelReason, setCancelReason] = useState("");
  const [confirmTarget, setConfirmTarget] = useState<OrderStatus | null>(null);

  const [payModal, setPayModal] = useState<{ type: "verify" | "reject" | "refund" } | null>(null);
  const [payForm, setPayForm] = useState({ reference: "", notes: "", receivedAmount: "", reason: "" });

  const [staff, setStaff] = useState<{ id: string; name: string; role: UserRole }[]>([]);
  const [assignOpen, setAssignOpen] = useState(false);
  const [assignForm, setAssignForm] = useState({ courierId: "", notes: "" });

  const [deliverOpen, setDeliverOpen] = useState(false);
  const [deliverForm, setDeliverForm] = useState({ receiverName: "", note: "" });

  const [proofOpen, setProofOpen] = useState(false);
  const [proofFile, setProofFile] = useState<File | null>(null);
  const [proofNote, setProofNote] = useState("");
  const [proofReceiver, setProofReceiver] = useState("");

  const reload = useCallback(async () => {
    try {
      const fresh = await apiFetch<OrderData>(`/api/v1/orders/${order.id}`);
      setOrder(fresh);
      setKitchenNotes(fresh.kitchenNotes || "");
    } catch (e) { toast(errorMessage(e), "error"); }
  }, [order.id]);

  // Poll untuk update dari kitchen / pembayaran / pengiriman
  useEffect(() => {
    const t = setInterval(() => { void reload(); }, 15000);
    const origin = typeof window !== "undefined" ? window.location.origin : "https://dapoer-bu-enong.vercel.app";
  const notaUrl = `${origin}/track/${order.orderNumber}/nota${order.guestToken ? `?token=${encodeURIComponent(order.guestToken)}` : ""}`;
  const waNotaText = [
    `*NOTA DIGITAL — DAPOER BU ENONG*`,
    `No. Nota: *${order.orderNumber}*`,
    `Tanggal: ${formatDateTimeWIB(order.createdAt)}`,
    `Pelanggan: ${order.customerName}`,
    `Status: ${sm.label}`,
    `Pembayaran: ${payMeta.label}${pay ? ` (${PAYMENT_METHOD_SHORT[pay.method]})` : ""}`,
    ``,
    `*Rincian Pesanan:*`,
    ...order.items.map(
      (it) => `• ${it.quantity}x ${it.productName}${it.variantName ? ` (${it.variantName})` : ""} — ${formatRupiah(it.subtotal)}`
    ),
    ``,
    `Subtotal: ${formatRupiah(order.subtotal)}`,
    ...(order.discount > 0 ? [`Diskon: -${formatRupiah(order.discount)}`] : []),
    ...(order.fulfillment === "DELIVERY" ? [`Ongkir: ${order.deliveryFee === 0 ? "Gratis" : formatRupiah(order.deliveryFee)}`] : []),
    `*TOTAL: ${formatRupiah(order.total)}*`,
    ``,
    `Lihat Nota Digital & Lacak Pesanan:`,
    notaUrl,
    ``,
    `Terima kasih sudah memesan di Dapoer Bu Enong!`,
  ].join("\n");

  return () => clearInterval(t);
  }, [reload]);

  const runStatus = async (target: OrderStatus, note?: string) => {
    setBusy(`status:${target}`);
    try {
      const updated = await apiFetch<OrderData>(`/api/v1/orders/${order.id}/status`, { method: "PATCH", json: { status: target, ...(note ? { note } : {}) } });
      setOrder(updated);
      toast(`Status diubah ke ${ORDER_STATUS_META[updated.status].label}`, "success");
      router.refresh();
    } catch (e) { toast(errorMessage(e), "error"); } finally { setBusy(""); setConfirmTarget(null); }
  };

  const submitCancel = async () => {
    if (cancelReason.trim().length < 3) { toast("Alasan pembatalan minimal 3 karakter.", "error"); return; }
    setBusy("cancel");
    try {
      const updated = await apiFetch<OrderData>(`/api/v1/orders/${order.id}/cancel`, { method: "POST", json: { reason: cancelReason.trim() } });
      setOrder(updated);
      setCancelOpen(false);
      toast("Pesanan dibatalkan. Stok dikembalikan bila sudah tercatat.", "success");
      router.refresh();
    } catch (e) { toast(errorMessage(e), "error"); } finally { setBusy(""); }
  };

  const onStatusClick = (target: OrderStatus) => {
    if (target === "CANCELLED") { setCancelReason(""); setCancelOpen(true); return; }
    const needsConfirm = target === "DELIVERED" || isBackwardTransition(order.status, target);
    if (needsConfirm) { setConfirmTarget(target); return; }
    void runStatus(target);
  };

  const openPayModal = (type: "verify" | "reject" | "refund") => {
    setPayForm({ reference: "", notes: "", receivedAmount: order.payment ? String(order.payment.amount) : "", reason: "" });
    setPayModal({ type });
  };

  const submitPayment = async () => {
    if (!payModal || !order.payment) return;
    setBusy("payment");
    try {
      if (payModal.type === "verify") {
        const json: Record<string, unknown> = { reference: payForm.reference.trim() || undefined, notes: payForm.notes.trim() || undefined };
        if ((order.payment.method === "COD" || order.payment.method === "CASH") && payForm.receivedAmount) json.receivedAmount = Number(payForm.receivedAmount);
        await apiFetch(`/api/v1/payments/${order.payment.id}/verify`, { method: "POST", json });
        toast("Pembayaran diverifikasi sebagai LUNAS.", "success");
      } else if (payModal.type === "reject") {
        if (payForm.reason.trim().length < 3) { toast("Tuliskan alasan penolakan.", "error"); setBusy(""); return; }
        await apiFetch(`/api/v1/payments/${order.payment.id}/reject`, { method: "POST", json: { reason: payForm.reason.trim() } });
        toast("Bukti pembayaran ditolak. Pelanggan dapat mengunggah ulang.", "success");
      } else {
        if (payForm.reason.trim().length < 3) { toast("Tuliskan alasan refund.", "error"); setBusy(""); return; }
        await apiFetch(`/api/v1/payments/${order.payment.id}/refund`, { method: "POST", json: { reason: payForm.reason.trim() } });
        toast("Pembayaran direfund.", "success");
      }
      setPayModal(null);
      await reload();
      router.refresh();
    } catch (e) { toast(errorMessage(e), "error"); } finally { setBusy(""); }
  };

  const openAssign = async () => {
    setAssignForm({ courierId: order.delivery?.courierId || "", notes: "" });
    setAssignOpen(true);
    if (staff.length === 0) {
      try { setStaff(await apiFetch<{ id: string; name: string; role: UserRole }[]>("/api/v1/delivery-staff")); } catch (e) { toast(errorMessage(e), "error"); }
    }
  };

  const submitAssign = async () => {
    if (!order.delivery) return;
    setBusy("assign");
    try {
      await apiFetch(`/api/v1/deliveries/${order.delivery.id}/assign`, { method: "POST", json: { courierId: assignForm.courierId || null, notes: assignForm.notes.trim() || undefined } });
      toast("Petugas pengiriman ditugaskan.", "success");
      setAssignOpen(false);
      await reload();
    } catch (e) { toast(errorMessage(e), "error"); } finally { setBusy(""); }
  };

  const deliveryAction = async (status: "IN_TRANSIT" | "DELIVERED") => {
    if (!order.delivery) return;
    setBusy(`delivery:${status}`);
    try {
      const json: Record<string, unknown> = { status };
      if (status === "DELIVERED" && deliverForm.receiverName.trim()) json.receiverName = deliverForm.receiverName.trim();
      if (status === "DELIVERED" && deliverForm.note.trim()) json.note = deliverForm.note.trim();
      await apiFetch(`/api/v1/deliveries/${order.delivery.id}/status`, { method: "PATCH", json });
      toast(status === "DELIVERED" ? "Pengiriman selesai. Pesanan ditandai selesai." : "Pesanan diberangkatkan.", "success");
      setDeliverOpen(false);
      await reload();
      router.refresh();
    } catch (e) { toast(errorMessage(e), "error"); } finally { setBusy(""); }
  };

  const submitProof = async () => {
    if (!order.delivery) return;
    if (!proofFile) { toast("Pilih foto bukti pengiriman.", "error"); return; }
    setBusy("proof");
    try {
      const fd = new FormData();
      fd.append("file", proofFile);
      if (proofNote.trim()) fd.append("note", proofNote.trim());
      if (proofReceiver.trim()) fd.append("receiverName", proofReceiver.trim());
      await apiFetch(`/api/v1/deliveries/${order.delivery.id}/proof`, { method: "POST", body: fd });
      toast("Bukti pengiriman diunggah.", "success");
      setProofOpen(false); setProofFile(null); setProofNote(""); setProofReceiver("");
      await reload();
    } catch (e) { toast(errorMessage(e), "error"); } finally { setBusy(""); }
  };

  const saveKitchenNotes = async () => {
    setBusy("kitchen-notes");
    try {
      const updated = await apiFetch<OrderData>(`/api/v1/orders/${order.id}`, { method: "PATCH", json: { kitchenNotes: kitchenNotes.trim() } });
      setOrder(updated);
      toast("Catatan dapur disimpan.", "success");
    } catch (e) { toast(errorMessage(e), "error"); } finally { setBusy(""); }
  };

  const sm = ORDER_STATUS_META[order.status];
  const payMeta = PAYMENT_STATUS_META[order.paymentStatus];
  const actions = nextStatuses(order.status, { role, fulfillment: order.fulfillment });
  const pay = order.payment;
  const delivery = order.delivery;
  const mapQuery = order.lat && order.lng ? `${order.lat},${order.lng}` : `${order.address || ""}, ${order.kecamatan || ""}, Pandeglang`;

  const origin = typeof window !== "undefined" ? window.location.origin : "https://dapoer-bu-enong.vercel.app";
  const notaUrl = `${origin}/track/${order.orderNumber}/nota${order.guestToken ? `?token=${encodeURIComponent(order.guestToken)}` : ""}`;
  const waNotaText = [
    `*NOTA DIGITAL — DAPOER BU ENONG*`,
    `No. Nota: *${order.orderNumber}*`,
    `Tanggal: ${formatDateTimeWIB(order.createdAt)}`,
    `Pelanggan: ${order.customerName}`,
    `Status: ${sm.label}`,
    `Pembayaran: ${payMeta.label}${pay ? ` (${PAYMENT_METHOD_SHORT[pay.method]})` : ""}`,
    ``,
    `*Rincian Pesanan:*`,
    ...order.items.map(
      (it) => `• ${it.quantity}x ${it.productName}${it.variantName ? ` (${it.variantName})` : ""} — ${formatRupiah(it.subtotal)}`
    ),
    ``,
    `Subtotal: ${formatRupiah(order.subtotal)}`,
    ...(order.discount > 0 ? [`Diskon: -${formatRupiah(order.discount)}`] : []),
    ...(order.fulfillment === "DELIVERY" ? [`Ongkir: ${order.deliveryFee === 0 ? "Gratis" : formatRupiah(order.deliveryFee)}`] : []),
    `*TOTAL: ${formatRupiah(order.total)}*`,
    ``,
    `Lihat Nota Digital & Lacak Pesanan:`,
    notaUrl,
    ``,
    `Terima kasih sudah memesan di Dapoer Bu Enong!`,
  ].join("\n");

  return (
    <div>
      <Link href="/admin/orders" className="inline-flex items-center gap-1.5 text-sm font-semibold text-ink-soft transition hover:text-maroon"><ArrowLeft className="h-4 w-4" /> Semua Pesanan</Link>

      <div className="mt-3 flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="font-display text-2xl font-black text-ink sm:text-3xl">{order.orderNumber}</h1>
            <Badge tone={sm.tone}>{sm.label}</Badge>
            <Badge tone={payMeta.tone}>{pay ? `${PAYMENT_METHOD_SHORT[pay.method]} · ` : ""}{payMeta.label}</Badge>
            <Badge tone="gray">{FULFILLMENT_LABEL[order.fulfillment]}</Badge>
          </div>
          <p className="mt-1.5 text-sm text-ink-soft">Dibuat {formatDateTimeWIB(order.createdAt)} · {order.customerName} · {order.customerPhone}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link href={`/admin/orders/${order.id}/invoice`} target="_blank" className="btn btn-outline btn-sm"><Printer className="h-3.5 w-3.5" /> Nota Thermal</Link>
          <a href={waLink(order.customerPhone, waNotaText)} target="_blank" rel="noopener noreferrer" className="btn btn-sm bg-[#25D366] text-white hover:bg-[#1fb457]"><FileText className="h-3.5 w-3.5" /> Kirim Nota WA</a>
        </div>
      </div>

      {order.status === "CANCELLED" ? (
        <div className="mt-4 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
          <strong>Dibatalkan</strong>{order.cancelledAt ? ` pada ${formatDateTimeWIB(order.cancelledAt)}` : ""} — alasan: {order.cancelReason || "-"}
        </div>
      ) : null}

      {/* Aksi status */}
      <div className="card mt-5 p-4">
        <p className="text-[11px] font-bold uppercase tracking-wide text-ink-soft">Aksi Status Pesanan</p>
        <div className="mt-2.5 flex flex-wrap gap-2">
          {actions.length === 0 ? <p className="text-sm text-ink-soft">Tidak ada transisi status lanjutan untuk pesanan ini.</p> : null}
          {actions.map((target) => {
            const backward = isBackwardTransition(order.status, target);
            const label = backward ? `Kembalikan ke ${ORDER_STATUS_META[target].short}` : STATUS_ACTION[target] || target;
            const danger = target === "CANCELLED";
            const primary = target === "PREPARING" || target === "CONFIRMED" || target === "READY" || target === "DELIVERED" || target === "OUT_FOR_DELIVERY";
            const origin = typeof window !== "undefined" ? window.location.origin : "https://dapoer-bu-enong.vercel.app";
  const notaUrl = `${origin}/track/${order.orderNumber}/nota${order.guestToken ? `?token=${encodeURIComponent(order.guestToken)}` : ""}`;
  const waNotaText = [
    `*NOTA DIGITAL — DAPOER BU ENONG*`,
    `No. Nota: *${order.orderNumber}*`,
    `Tanggal: ${formatDateTimeWIB(order.createdAt)}`,
    `Pelanggan: ${order.customerName}`,
    `Status: ${sm.label}`,
    `Pembayaran: ${payMeta.label}${pay ? ` (${PAYMENT_METHOD_SHORT[pay.method]})` : ""}`,
    ``,
    `*Rincian Pesanan:*`,
    ...order.items.map(
      (it) => `• ${it.quantity}x ${it.productName}${it.variantName ? ` (${it.variantName})` : ""} — ${formatRupiah(it.subtotal)}`
    ),
    ``,
    `Subtotal: ${formatRupiah(order.subtotal)}`,
    ...(order.discount > 0 ? [`Diskon: -${formatRupiah(order.discount)}`] : []),
    ...(order.fulfillment === "DELIVERY" ? [`Ongkir: ${order.deliveryFee === 0 ? "Gratis" : formatRupiah(order.deliveryFee)}`] : []),
    `*TOTAL: ${formatRupiah(order.total)}*`,
    ``,
    `Lihat Nota Digital & Lacak Pesanan:`,
    notaUrl,
    ``,
    `Terima kasih sudah memesan di Dapoer Bu Enong!`,
  ].join("\n");

  return (
              <button
                key={target} type="button" onClick={() => onStatusClick(target)} disabled={Boolean(busy)}
                className={`btn btn-sm ${danger ? "btn-danger" : backward ? "btn-outline" : primary ? "btn-maroon" : "btn-outline"}`}
              >
                {danger ? <Ban className="h-3.5 w-3.5" /> : null}
                {busy === `status:${target}` ? "Memproses..." : label}
              </button>
            );
          })}
        </div>
        {order.status === "PENDING" && order.fulfillment === "DELIVERY" ? (
          <p className="mt-2 text-[11px] text-ink-soft">Konfirmasi pesanan akan mengurangi stok produk &amp; bahan baku sesuai resep. Jika stok tidak cukup, transaksi dibatalkan otomatis dan sistem menampilkan kekurangannya.</p>
        ) : null}
        {role !== "ADMIN" && ["PREPARING", "READY"].includes(order.status) ? (
          <p className="mt-2 text-[11px] text-ink-soft">Mengembalikan status ke tahap sebelumnya hanya dapat dilakukan Admin.</p>
        ) : null}
      </div>

      <div className="mt-5 grid gap-5 xl:grid-cols-[1fr_360px]">
        <div className="space-y-5">
          {/* Item */}
          <section className="card overflow-hidden">
            <div className="flex items-center justify-between gap-2 border-b border-line px-5 py-3.5">
              <h2 className="flex items-center gap-2 font-display text-lg font-black text-ink"><ReceiptText className="h-5 w-5 text-maroon" /> Item Pesanan</h2>
              <span className="text-xs text-ink-soft">{order.items.reduce((a, i) => a + i.quantity, 0)} item</span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-[13px]">
                <thead className="bg-cream/40 text-[11px] uppercase tracking-wide text-ink-soft">
                  <tr>
                    <th className="px-5 py-2.5 font-semibold">Produk</th>
                    <th className="px-3 py-2.5 text-right font-semibold">Harga</th>
                    <th className="px-3 py-2.5 text-center font-semibold">Qty</th>
                    <th className="px-5 py-2.5 text-right font-semibold">Subtotal</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {order.items.map((i) => (
                    <tr key={i.id}>
                      <td className="px-5 py-3">
                        <p className="font-semibold text-ink">{i.productName}{i.variantName ? <span className="font-normal text-ink-soft"> · {i.variantName}</span> : null}</p>
                        {i.notes ? <p className="mt-0.5 text-xs text-orange-dark">Catatan: {i.notes}</p> : null}
                        {i.productSku ? <p className="text-[10px] text-ink-soft">SKU {i.productSku}</p> : null}
                      </td>
                      <td className="whitespace-nowrap px-3 py-3 text-right text-ink-soft">{formatRupiah(i.unitPrice)}</td>
                      <td className="px-3 py-3 text-center font-semibold">{i.quantity}</td>
                      <td className="whitespace-nowrap px-5 py-3 text-right font-semibold text-ink">{formatRupiah(i.subtotal)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <dl className="space-y-1.5 border-t border-line bg-cream/25 px-5 py-4 text-sm">
              <div className="flex justify-between text-ink-soft"><dt>Subtotal</dt><dd>{formatRupiah(order.subtotal)}</dd></div>
              <div className="flex justify-between text-ink-soft"><dt>Diskon {order.voucherCode ? <span className="text-[11px]">({order.voucherCode})</span> : null}</dt><dd className="text-emerald-700">- {formatRupiah(order.discount)}</dd></div>
              {order.fulfillment === "DELIVERY" ? <div className="flex justify-between text-ink-soft"><dt>Ongkir {order.deliveryZoneName ? `(${order.deliveryZoneName})` : ""}</dt><dd>{order.deliveryFee === 0 ? "Gratis" : formatRupiah(order.deliveryFee)}</dd></div> : null}
              <div className="flex items-end justify-between border-t border-line pt-2"><dt className="font-semibold text-ink">Total</dt><dd className="font-display text-xl font-black text-maroon">{formatRupiah(order.total)}</dd></div>
            </dl>
          </section>

          {/* Pembayaran */}
          <section className="card p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="flex items-center gap-2 font-display text-lg font-black text-ink"><Wallet className="h-5 w-5 text-maroon" /> Pembayaran</h2>
              <Badge tone={payMeta.tone}>{payMeta.label}</Badge>
            </div>
            {pay ? (
              <>
                <div className="mt-4 grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
                  <p className="text-ink-soft">No. Pembayaran: <strong className="font-mono text-xs text-ink">{pay.paymentNumber}</strong></p>
                  <p className="text-ink-soft">Metode: <strong className="text-ink">{PAYMENT_METHOD_SHORT[pay.method]}</strong></p>
                  <p className="text-ink-soft">Nominal: <strong className="text-ink">{formatRupiah(pay.amount)}</strong></p>
                  {pay.receivedAmount !== null ? <p className="text-ink-soft">Diterima: <strong className="text-ink">{formatRupiah(pay.receivedAmount)}</strong>{pay.changeAmount ? ` · kembalian ${formatRupiah(pay.changeAmount)}` : ""}</p> : null}
                  {pay.paidAt ? <p className="text-ink-soft">Dibayar: <strong className="text-ink">{formatDateTimeWIB(pay.paidAt)}</strong></p> : null}
                  {pay.verifiedByName ? <p className="text-ink-soft">Diverifikasi: <strong className="text-ink">{pay.verifiedByName}</strong>{pay.verifiedAt ? ` · ${formatDateTimeWIB(pay.verifiedAt)}` : ""}</p> : null}
                  {pay.reference ? <p className="text-ink-soft">Referensi: <strong className="text-ink">{pay.reference}</strong></p> : null}
                </div>
                {pay.notes ? <p className="mt-3 rounded-xl bg-cream px-3.5 py-2.5 text-xs text-ink-soft"><strong className="text-ink">Catatan pembayaran:</strong> {pay.notes}</p> : null}
                {pay.proofs.length > 0 ? (
                  <div className="mt-4">
                    <p className="label">Bukti pembayaran dari pelanggan</p>
                    <div className="flex flex-wrap gap-2.5">
                      {pay.proofs.map((pr) => (
                        <a key={pr.id} href={pr.imageUrl} target="_blank" rel="noopener noreferrer" className="group relative h-24 w-24 overflow-hidden rounded-xl border border-line bg-cream" title={pr.note || "Lihat bukti"}>
                          { }
                          <img src={pr.imageUrl} alt="Bukti pembayaran" className="h-full w-full object-cover transition group-hover:scale-105" />
                        </a>
                      ))}
                    </div>
                    <p className="mt-1.5 text-[11px] text-ink-soft">Mengunggah bukti tidak otomatis melunasi pesanan — verifikasi manual oleh admin tetap diperlukan.</p>
                  </div>
                ) : <p className="mt-3 text-xs text-ink-soft">Belum ada bukti pembayaran diunggah.</p>}

                <div className="mt-4 flex flex-wrap gap-2">
                  {pay.status !== "PAID" && pay.status !== "REFUNDED" && order.status !== "CANCELLED" ? (
                    <>
                      <button type="button" onClick={() => openPayModal("verify")} className="btn btn-maroon btn-sm" disabled={Boolean(busy)}>
                        <CheckCircle2 className="h-3.5 w-3.5" /> {pay.method === "COD" || pay.method === "CASH" ? "Terima Pembayaran (Lunas)" : "Verifikasi Lunas"}
                      </button>
                      <button type="button" onClick={() => openPayModal("reject")} className="btn btn-outline btn-sm" disabled={Boolean(busy)}>Tolak Bukti</button>
                    </>
                  ) : null}
                  {pay.status === "PAID" && role === "ADMIN" ? (
                    <button type="button" onClick={() => openPayModal("refund")} className="btn btn-outline btn-sm" disabled={Boolean(busy)}>Refund</button>
                  ) : null}
                  {pay.status === "PAID" ? <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700"><CheckCircle2 className="h-3.5 w-3.5" /> Pembayaran lunas</span> : null}
                </div>
              </>
            ) : <p className="mt-3 text-sm text-ink-soft">Belum ada catatan pembayaran.</p>}
          </section>

          {/* Pengiriman */}
          {delivery ? (
            <section className="card p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="flex items-center gap-2 font-display text-lg font-black text-ink"><Truck className="h-5 w-5 text-maroon" /> Pengiriman</h2>
                <Badge tone={DELIVERY_STATUS_META[delivery.status].tone}>{DELIVERY_STATUS_META[delivery.status].label}</Badge>
              </div>
              <div className="mt-4 grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
                <p className="text-ink-soft">Kurir: <strong className="text-ink">{delivery.courierName || "Belum ditugaskan"}</strong></p>
                <p className="text-ink-soft">Penerima: <strong className="text-ink">{delivery.recipientName}</strong> · {delivery.phone}</p>
                <p className="text-ink-soft sm:col-span-2 flex items-start gap-1.5"><MapPin className="mt-0.5 h-4 w-4 shrink-0 text-orange" /> <span>{delivery.address}{delivery.village ? `, ${delivery.village}` : ""}, Kec. {delivery.kecamatan}{delivery.landmark ? ` · ${delivery.landmark}` : ""}</span></p>
                <p className="text-ink-soft">Zona: <strong className="text-ink">{delivery.zoneName || "-"}</strong> · Ongkir {formatRupiah(delivery.fee)}</p>
                {delivery.receiverName ? <p className="text-ink-soft">Diterima oleh: <strong className="text-ink">{delivery.receiverName}</strong></p> : null}
                {delivery.departedAt ? <p className="text-ink-soft">Berangkat: <strong className="text-ink">{formatDateTimeWIB(delivery.departedAt)}</strong></p> : null}
                {delivery.arrivedAt ? <p className="text-ink-soft">Tiba: <strong className="text-ink">{formatDateTimeWIB(delivery.arrivedAt)}</strong></p> : null}
              </div>
              <div className="mt-3 flex flex-wrap gap-2">
                <a href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(mapQuery)}`} target="_blank" rel="noopener noreferrer" className="btn btn-outline btn-sm">Google Maps</a>
                {delivery.lat && delivery.lng ? <a href={`https://www.openstreetmap.org/?mlat=${delivery.lat}&mlon=${delivery.lng}#map=16/${delivery.lat}/${delivery.lng}`} target="_blank" rel="noopener noreferrer" className="btn btn-outline btn-sm">OpenStreetMap</a> : null}
              </div>

              {delivery.proofs.length > 0 ? (
                <div className="mt-4">
                  <p className="label">Bukti pengiriman</p>
                  <div className="flex flex-wrap gap-2.5">
                    {delivery.proofs.map((pr) => (
                      <a key={pr.id} href={pr.imageUrl} target="_blank" rel="noopener noreferrer" className="h-24 w-24 overflow-hidden rounded-xl border border-line bg-cream">
                        { }
                        <img src={pr.imageUrl} alt="Bukti pengiriman" className="h-full w-full object-cover" />
                      </a>
                    ))}
                  </div>
                </div>
              ) : null}

              <div className="mt-4 flex flex-wrap gap-2">
                {delivery.status !== "DELIVERED" && order.status !== "CANCELLED" ? (
                  <>
                    <button type="button" onClick={openAssign} className="btn btn-outline btn-sm" disabled={Boolean(busy)}><Bike className="h-3.5 w-3.5" /> {delivery.courierName ? "Ganti Kurir" : "Tugaskan Kurir"}</button>
                    {(order.status === "READY" || delivery.status === "ASSIGNED" || delivery.status === "PENDING") && delivery.status !== "IN_TRANSIT" ? (
                      <button type="button" onClick={() => void deliveryAction("IN_TRANSIT")} className="btn btn-maroon btn-sm" disabled={Boolean(busy)}><Truck className="h-3.5 w-3.5" /> {busy === "delivery:IN_TRANSIT" ? "Memproses..." : "Berangkatkan"}</button>
                    ) : null}
                    {(order.status === "OUT_FOR_DELIVERY" || delivery.status === "IN_TRANSIT" || order.status === "READY") ? (
                      <button type="button" onClick={() => { setDeliverForm({ receiverName: delivery.recipientName, note: "" }); setDeliverOpen(true); }} className="btn btn-maroon btn-sm" disabled={Boolean(busy)}><CheckCircle2 className="h-3.5 w-3.5" /> Tandai Terkirim</button>
                    ) : null}
                    <button type="button" onClick={() => { setProofOpen(true); setProofReceiver(delivery.receiverName || delivery.recipientName); }} className="btn btn-outline btn-sm" disabled={Boolean(busy)}><Upload className="h-3.5 w-3.5" /> Upload Bukti</button>
                  </>
                ) : null}
              </div>
              {delivery.notes ? <p className="mt-3 rounded-xl bg-cream px-3.5 py-2.5 text-xs text-ink-soft"><strong className="text-ink">Catatan pengiriman:</strong> {delivery.notes}</p> : null}
            </section>
          ) : null}

          {/* Pelanggan & catatan */}
          <section className="card p-5">
            <h2 className="flex items-center gap-2 font-display text-lg font-black text-ink"><UserRound className="h-5 w-5 text-maroon" /> Pelanggan &amp; Catatan</h2>
            <div className="mt-4 grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
              <p className="text-ink-soft">Nama: <strong className="text-ink">{order.customerName}</strong></p>
              <p className="inline-flex items-center gap-1.5 text-ink-soft"><Phone className="h-3.5 w-3.5" /> <strong className="text-ink">{order.customerPhone}</strong></p>
              {order.customerEmail ? <p className="text-ink-soft">Email: <strong className="text-ink">{order.customerEmail}</strong></p> : null}
              {order.fulfillment === "DELIVERY" ? (
                <p className="text-ink-soft sm:col-span-2 flex items-start gap-1.5"><MapPin className="mt-0.5 h-4 w-4 shrink-0 text-orange" /><span>{order.address}{order.village ? `, ${order.village}` : ""}, Kec. {order.kecamatan}{order.landmark ? ` · ${order.landmark}` : ""}</span></p>
              ) : null}
              <p className="text-ink-soft">Waktu: <strong className="text-ink">{order.scheduleType === "SCHEDULED" && order.scheduledAt ? `Dijadwalkan ${formatDateTimeWIB(order.scheduledAt)}` : "Secepatnya (ASAP)"}</strong></p>
              {order.lat && order.lng ? <p className="text-ink-soft">Koordinat: <strong className="text-ink">{Number(order.lat).toFixed(6)}, {Number(order.lng).toFixed(6)}</strong></p> : null}
            </div>
            {order.notes ? <p className="mt-3 rounded-xl bg-cream px-3.5 py-2.5 text-sm text-ink-soft"><strong className="text-ink">Catatan pelanggan:</strong> {order.notes}</p> : null}
            <div className="mt-4">
              <label className="label" htmlFor="kitchen-notes">Catatan dapur</label>
              <div className="flex flex-col gap-2 sm:flex-row">
                <input id="kitchen-notes" value={kitchenNotes} onChange={(e) => setKitchenNotes(e.target.value)} maxLength={300} className="field flex-1" placeholder="Contoh: sambal dipisah, masak tanpa bawang..." />
                <button type="button" onClick={saveKitchenNotes} disabled={busy === "kitchen-notes"} className="btn btn-dark btn-sm"><Save className="h-3.5 w-3.5" /> Simpan</button>
              </div>
              <p className="mt-1 text-[11px] text-ink-soft">Catatan dapur tampil di Kitchen Display dan tiket dapur.</p>
            </div>
          </section>
        </div>

        {/* Sidebar */}
        <aside className="space-y-4">
          <section className="card p-5">
            <h2 className="flex items-center gap-2 font-display text-lg font-black text-ink"><Clock className="h-5 w-5 text-maroon" /> Riwayat Status</h2>
            <ol className="mt-4 space-y-4">
              {[...order.statusHistory].reverse().map((h, idx) => (
                <li key={h.id} className="relative flex gap-3">
                  <span className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full border-2 text-[10px] font-bold ${idx === 0 ? "border-maroon bg-maroon text-white" : "border-line bg-white text-ink-soft"}`}>{order.statusHistory.length - idx}</span>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-ink">{ORDER_STATUS_META[h.toStatus].label}</p>
                    <p className="text-[11px] text-ink-soft">{formatDateTimeWIB(h.createdAt)}{h.changedByName ? ` · ${h.changedByName}` : " · Sistem"}</p>
                    {h.note ? <p className="mt-0.5 text-xs text-ink-soft">{h.note}</p> : null}
                  </div>
                </li>
              ))}
            </ol>
          </section>

          <section className="card p-5">
            <h2 className="flex items-center gap-2 font-display text-lg font-black text-ink"><ChefHat className="h-5 w-5 text-maroon" /> Tiket Dapur</h2>
            {order.kitchenTicket ? (
              <div className="mt-3 space-y-1.5 text-sm text-ink-soft">
                <p>Status tiket: <strong className="text-ink">{order.kitchenTicket.status}</strong></p>
                {order.kitchenTicket.notes ? <p>Catatan: <strong className="text-ink">{order.kitchenTicket.notes}</strong></p> : null}
              </div>
            ) : <p className="mt-3 text-sm text-ink-soft">Tidak ada tiket dapur untuk pesanan ini.</p>}
          </section>

          <div className="rounded-2xl border border-line bg-cream/60 p-4 text-xs leading-relaxed text-ink-soft">
            <CreditCard className="mb-1.5 h-4 w-4 text-maroon" />
            Admin saat ini: <strong className="text-ink">{userName}</strong> ({role}). Semua perubahan status dan verifikasi pembayaran tercatat di riwayat status dan audit log.
          </div>
        </aside>
      </div>

      {/* Modal: batalkan */}
      <Modal open={cancelOpen} onClose={() => setCancelOpen(false)} title="Batalkan Pesanan?" size="md"
        footer={<><button type="button" className="btn btn-outline btn-sm" onClick={() => setCancelOpen(false)}>Kembali</button><button type="button" className="btn btn-danger btn-sm" onClick={submitCancel} disabled={busy === "cancel"}>{busy === "cancel" ? "Membatalkan..." : "Ya, Batalkan Pesanan"}</button></>}
      >
        <p className="text-sm text-ink-soft">Pesanan <strong className="text-ink">{order.orderNumber}</strong> akan dibatalkan. Stok yang sudah dikurangi akan dikembalikan, voucher dilepas, dan pembayaran lunas ditandai refund.</p>
        <label className="label mt-4" htmlFor="cancel-reason">Alasan pembatalan</label>
        <textarea id="cancel-reason" value={cancelReason} onChange={(e) => setCancelReason(e.target.value)} className="field min-h-[80px]" placeholder="Contoh: pelanggan meminta batal via WhatsApp / stok habis" maxLength={300} />
      </Modal>

      {/* Modal: konfirmasi transisi */}
      <Modal open={Boolean(confirmTarget)} onClose={() => setConfirmTarget(null)} title={confirmTarget ? `${isBackwardTransition(order.status, confirmTarget) ? "Kembalikan" : "Ubah"} status ke ${ORDER_STATUS_META[confirmTarget].label}?` : ""} size="sm"
        footer={<><button type="button" className="btn btn-outline btn-sm" onClick={() => setConfirmTarget(null)}>Batal</button><button type="button" className="btn btn-maroon btn-sm" onClick={() => confirmTarget && void runStatus(confirmTarget)} disabled={Boolean(busy)}>{busy ? "Memproses..." : "Ya, Lanjutkan"}</button></>}
      >
        <p className="text-sm text-ink-soft">
          {confirmTarget === "DELIVERED" ? "Pesanan akan ditandai selesai. Status ini final dan menjadi dasar pengakuan omzet di laporan keuangan." : "Perubahan status ini tercatat dalam riwayat pesanan. Pastikan Anda yakin sebelum melanjutkan."}
        </p>
      </Modal>

      {/* Modal: pembayaran */}
      <Modal open={Boolean(payModal)} onClose={() => setPayModal(null)} title={payModal?.type === "verify" ? "Verifikasi Pembayaran" : payModal?.type === "reject" ? "Tolak Bukti Pembayaran" : "Refund Pembayaran"} size="md"
        footer={<><button type="button" className="btn btn-outline btn-sm" onClick={() => setPayModal(null)}>Batal</button><button type="button" className={`btn btn-sm ${payModal?.type === "verify" ? "btn-maroon" : "btn-danger"}`} onClick={submitPayment} disabled={Boolean(busy)}>{busy === "payment" ? "Memproses..." : payModal?.type === "verify" ? "Verifikasi Lunas" : payModal?.type === "reject" ? "Tolak" : "Refund"}</button></>}
      >
        {pay ? (
          <div className="space-y-4">
            <div className="rounded-xl bg-cream px-3.5 py-2.5 text-sm text-ink-soft">
              {PAYMENT_METHOD_SHORT[pay.method]} · <strong className="text-ink">{formatRupiah(pay.amount)}</strong> · {order.orderNumber}
            </div>
            {payModal?.type === "verify" ? (
              <>
                {pay.method !== "COD" && pay.method !== "CASH" ? (
                  <p className="text-xs leading-relaxed text-ink-soft">Pastikan dana sudah benar-benar masuk ke rekening/QRIS resmi. Verifikasi ini akan menandai pesanan lunas dan mengirim notifikasi WhatsApp ke pelanggan.</p>
                ) : (
                  <div>
                    <label className="label">Uang diterima (Rp) — opsional</label>
                    <input type="number" value={payForm.receivedAmount} onChange={(e) => setPayForm((f) => ({ ...f, receivedAmount: e.target.value }))} className="field" min={0} />
                  </div>
                )}
                <div>
                  <label className="label">Referensi transaksi (opsional)</label>
                  <input value={payForm.reference} onChange={(e) => setPayForm((f) => ({ ...f, reference: e.target.value }))} className="field" placeholder="No. referensi bank / ID QRIS" />
                </div>
                <div>
                  <label className="label">Catatan (opsional)</label>
                  <input value={payForm.notes} onChange={(e) => setPayForm((f) => ({ ...f, notes: e.target.value }))} className="field" placeholder="Contoh: dana masuk 14:32, diterima kasir Rina" />
                </div>
              </>
            ) : (
              <div>
                <label className="label">Alasan</label>
                <textarea value={payForm.reason} onChange={(e) => setPayForm((f) => ({ ...f, reason: e.target.value }))} className="field min-h-[80px]" placeholder={payModal?.type === "reject" ? "Contoh: nominal transfer tidak sesuai" : "Contoh: pesanan dibatalkan, dana dikembalikan"} maxLength={300} />
              </div>
            )}
          </div>
        ) : null}
      </Modal>

      {/* Modal: assign kurir */}
      <Modal open={assignOpen} onClose={() => setAssignOpen(false)} title="Tugaskan Petugas Pengiriman" size="md"
        footer={<><button type="button" className="btn btn-outline btn-sm" onClick={() => setAssignOpen(false)}>Batal</button><button type="button" className="btn btn-maroon btn-sm" onClick={submitAssign} disabled={busy === "assign"}>{busy === "assign" ? "Menyimpan..." : "Tugaskan"}</button></>}
      >
        <div className="space-y-4">
          <div>
            <label className="label">Pilih petugas</label>
            <select value={assignForm.courierId} onChange={(e) => setAssignForm((f) => ({ ...f, courierId: e.target.value }))} className="field">
              <option value="">— Tanpa akun staf (tulis nama manual di catatan) —</option>
              {staff.map((s) => <option key={s.id} value={s.id}>{s.name} ({s.role})</option>)}
            </select>
          </div>
          <div>
            <label className="label">Catatan pengiriman (opsional)</label>
            <input value={assignForm.notes} onChange={(e) => setAssignForm((f) => ({ ...f, notes: e.target.value }))} className="field" placeholder="Contoh: titip ke satpam bila penerima tidak di tempat" />
          </div>
        </div>
      </Modal>

      {/* Modal: tandai terkirim */}
      <Modal open={deliverOpen} onClose={() => setDeliverOpen(false)} title="Tandai Pengiriman Terkirim" size="md"
        footer={<><button type="button" className="btn btn-outline btn-sm" onClick={() => setDeliverOpen(false)}>Batal</button><button type="button" className="btn btn-maroon btn-sm" onClick={() => void deliveryAction("DELIVERED")} disabled={busy === "delivery:DELIVERED"}>{busy === "delivery:DELIVERED" ? "Memproses..." : "Ya, Pesanan Diterima"}</button></>}
      >
        <p className="text-sm text-ink-soft">Pesanan akan ditandai selesai (DELIVERED). Untuk pesanan COD, jangan lupa mencatat pembayaran setelah uang diterima.</p>
        <div className="mt-4 space-y-3">
          <div>
            <label className="label">Nama penerima</label>
            <input value={deliverForm.receiverName} onChange={(e) => setDeliverForm((f) => ({ ...f, receiverName: e.target.value }))} className="field" />
          </div>
          <div>
            <label className="label">Catatan (opsional)</label>
            <input value={deliverForm.note} onChange={(e) => setDeliverForm((f) => ({ ...f, note: e.target.value }))} className="field" placeholder="Diterima langsung oleh pelanggan" />
          </div>
        </div>
      </Modal>

      {/* Modal: bukti pengiriman */}
      <Modal open={proofOpen} onClose={() => setProofOpen(false)} title="Unggah Bukti Pengiriman" size="md"
        footer={<><button type="button" className="btn btn-outline btn-sm" onClick={() => setProofOpen(false)}>Batal</button><button type="button" className="btn btn-maroon btn-sm" onClick={submitProof} disabled={busy === "proof"}>{busy === "proof" ? "Mengunggah..." : "Unggah"}</button></>}
      >
        <div className="space-y-3">
          <div>
            <label className="label">Foto bukti (JPG/PNG/WEBP, maks 5 MB)</label>
            <input type="file" accept="image/jpeg,image/png,image/webp,image/gif" onChange={(e) => setProofFile(e.target.files?.[0] || null)} className="field file:mr-3 file:rounded-full file:border-0 file:bg-maroon file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-white" />
          </div>
          <div>
            <label className="label">Nama penerima</label>
            <input value={proofReceiver} onChange={(e) => setProofReceiver(e.target.value)} className="field" />
          </div>
          <div>
            <label className="label">Catatan (opsional)</label>
            <input value={proofNote} onChange={(e) => setProofNote(e.target.value)} className="field" placeholder="Contoh: diterima istri pelanggan" />
          </div>
        </div>
      </Modal>
    </div>
  );
}
