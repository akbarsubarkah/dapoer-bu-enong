"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  Banknote, Check, CheckCircle2, ChefHat, Clock, Copy, FileText, MapPin, MessageCircle, PackageCheck, Phone, QrCode, RefreshCw, Star, Store, Truck, Upload, XCircle,
} from "lucide-react";
import type { DeliveryStatus, OrderStatus, PaymentMethod, PaymentStatus } from "@prisma/client";
import { apiFetch, errorMessage, formatApiDate } from "@/lib/client";
import { formatDateTimeWIB, formatRupiah, waLink } from "@/lib/format";
import { TRACKING_STEPS } from "@/lib/constants";
import { statusProgressIndex } from "@/lib/order-status";
import { Badge } from "@/components/ui/primitives";
import { Modal } from "@/components/ui/Modal";
import { toast } from "@/components/ui/toast";
import { cn } from "@/lib/cn";

type TrackOrder = {
  id: string; orderNumber: string; status: OrderStatus; paymentStatus: PaymentStatus; source: string; fulfillment: string;
  customerName: string; customerPhone: string; address: string | null; kecamatan: string | null; village: string | null; landmark: string | null;
  subtotal: number; discount: number; deliveryFee: number; total: number; voucherCode: string | null; notes: string | null;
  scheduleType: string; scheduledAt: string | null; createdAt: string; deliveredAt: string | null; cancelledAt: string | null; cancelReason: string | null;
  items: { id: string; productId: string | null; productName: string; variantName: string | null; quantity: number; unitPrice: number; subtotal: number; notes: string | null }[];
  statusHistory: { id: string; fromStatus: string | null; toStatus: OrderStatus; note: string | null; changedByName: string | null; createdAt: string }[];
  delivery: { status: DeliveryStatus; courierName: string | null; recipientName: string; phone: string; address: string; kecamatan: string; village: string | null; landmark: string | null; lat: number | null; lng: number | null; zoneName: string | null; fee: number; notes: string | null; departedAt: string | null; arrivedAt: string | null; proofs: { id: string; imageUrl: string; note: string | null; createdAt: string }[] } | null;
  payment: { id: string; method: PaymentMethod; status: PaymentStatus; amount: number; receivedAmount: number | null; reference: string | null; notes: string | null; paidAt: string | null; verifiedAt: string | null; verifiedByName: string | null; proofs: { id: string; imageUrl: string; note: string | null; createdAt: string }[] } | null;
};

const PAYMENT_LABEL: Record<PaymentMethod, string> = { COD: "COD (Bayar di Tempat)", BANK_TRANSFER: "Transfer Bank", QRIS: "QRIS", CASH: "Tunai" };

export function TrackingView({
  initialOrder, token, instructions, isNew, businessName,
}: {
  initialOrder: TrackOrder; token: string; isNew: boolean; businessName: string;
  instructions: {
    bankAccounts: { bankName: string; accountNumber: string; accountHolder: string }[];
    qrisInfo: { enabled: boolean; merchantName: string; imageUrl: string; notes: string };
    whatsappNumber: string;
  };
}) {
  const [order, setOrder] = useState<TrackOrder>(initialOrder);
  const [lastUpdate, setLastUpdate] = useState<Date>(new Date());
  const [refreshing, setRefreshing] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [proofFile, setProofFile] = useState<File | null>(null);
  const [proofNote, setProofNote] = useState("");
  const [reviewProduct, setReviewProduct] = useState<{ id: string; name: string } | null>(null);
  const [reviewRating, setReviewRating] = useState(5);
  const [reviewComment, setReviewComment] = useState("");
  const [reviewedIds, setReviewedIds] = useState<string[]>([]);
  const [submittingReview, setSubmittingReview] = useState(false);
  const prevStatus = useRef(order.status);

  const refresh = useCallback(async (silent = true) => {
    if (!silent) setRefreshing(true);
    try {
      const qs = token ? `?token=${encodeURIComponent(token)}` : "";
      const res = await apiFetch<{ order: TrackOrder }>(`/api/v1/public/orders/${order.orderNumber}/tracking${qs}`);
      setOrder(res.order);
      setLastUpdate(new Date());
      if (prevStatus.current !== res.order.status) {
        prevStatus.current = res.order.status;
        toast(`Status pesanan diperbarui: ${TRACKING_STEPS.find((s) => s.status === res.order.status)?.label || res.order.status}`, "info");
      }
    } catch (e) {
      if (!silent) toast(errorMessage(e), "error");
    } finally {
      if (!silent) setRefreshing(false);
    }
  }, [order.orderNumber, token]);

  useEffect(() => {
    const t = setInterval(() => { void refresh(true); }, 12000);
    return () => clearInterval(t);
  }, [refresh]);

  const steps = useMemo(
    () => TRACKING_STEPS.filter((s) => order.fulfillment === "DELIVERY" || s.status !== "OUT_FOR_DELIVERY"),
    [order.fulfillment]
  );
  const currentIdx = statusProgressIndex(order.status);
  const isCancelled = order.status === "CANCELLED";
  const payment = order.payment;

  const copy = async (text: string, label: string) => {
    try { await navigator.clipboard.writeText(text); toast(`${label} disalin`, "success"); }
    catch { toast("Tidak dapat menyalin otomatis. Salin manual dari teks.", "error"); }
  };

  const uploadProof = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!proofFile) { toast("Pilih foto bukti pembayaran terlebih dahulu.", "error"); return; }
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append("file", proofFile);
      if (proofNote.trim()) fd.append("note", proofNote.trim());
      if (token) fd.append("token", token);
      await apiFetch(`/api/v1/public/orders/${order.orderNumber}/payment-proof${token ? `?token=${encodeURIComponent(token)}` : ""}`, { method: "POST", body: fd });
      toast("Bukti pembayaran terkirim. Admin akan memverifikasi.", "success");
      setProofFile(null);
      setProofNote("");
      const fileInput = document.getElementById("proof-file") as HTMLInputElement | null;
      if (fileInput) fileInput.value = "";
      await refresh(true);
    } catch (err) {
      toast(errorMessage(err), "error");
    } finally {
      setUploading(false);
    }
  };

  const submitReview = async () => {
    if (!reviewProduct) return;
    setSubmittingReview(true);
    try {
      await apiFetch("/api/v1/public/reviews", {
        method: "POST",
        json: { orderId: order.id, productId: reviewProduct.id, token: token || undefined, rating: reviewRating, comment: reviewComment.trim(), customerName: order.customerName },
      });
      setReviewedIds((prev) => [...prev, reviewProduct.id]);
      toast("Terima kasih! Ulasan Anda sudah terkirim.", "success");
      setReviewProduct(null);
      setReviewComment("");
      setReviewRating(5);
    } catch (err) {
      toast(errorMessage(err), "error");
    } finally {
      setSubmittingReview(false);
    }
  };

  const canUploadProof = payment && (payment.method === "BANK_TRANSFER" || payment.method === "QRIS")
    && !["PAID", "REFUNDED"].includes(payment.status) && !isCancelled;
  const mapQuery = order.delivery ? (order.delivery.lat && order.delivery.lng ? `${order.delivery.lat},${order.delivery.lng}` : `${order.delivery.address}, ${order.delivery.kecamatan}, Pandeglang`) : "";
  const waText = `Halo admin ${businessName}, saya mau menanyakan pesanan ${order.orderNumber} atas nama ${order.customerName}.`;

  return (
    <div className="wrap py-8">
      {isNew ? (
        <div className="mb-5 flex items-start gap-3 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3.5 text-sm text-emerald-900">
          <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0" />
          <div>
            <p className="font-bold">Pesanan berhasil dibuat! Simpan link halaman ini untuk melacak pesanan Anda.</p>
            <p className="mt-0.5 text-xs leading-relaxed text-emerald-800">
              Nomor pesanan <strong>{order.orderNumber}</strong>. {order.payment?.method === "COD" ? "Siapkan pembayaran tunai saat pesanan diantar." : "Selesaikan pembayaran lalu unggah bukti di halaman ini agar pesanan segera diproses."}
            </p>
          </div>
        </div>
      ) : null}

      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="eyebrow text-orange">Pelacakan Pesanan</p>
          <h1 className="mt-1 font-display text-3xl font-black text-ink sm:text-4xl">{order.orderNumber}</h1>
          <p className="mt-1.5 text-sm text-ink-soft">Dipesan {formatDateTimeWIB(order.createdAt)} · {order.customerName}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone={order.status === "DELIVERED" ? "green" : order.status === "CANCELLED" ? "red" : isCancelled ? "red" : "maroon"}>
            {isCancelled ? "Dibatalkan" : TRACKING_STEPS.find((s) => s.status === order.status)?.label || order.status}
          </Badge>
          {payment ? (
            <Badge tone={payment.status === "PAID" ? "green" : payment.status === "WAITING_VERIFICATION" ? "amber" : payment.status === "FAILED" ? "red" : payment.status === "REFUNDED" ? "violet" : "gray"}>
              {payment.status === "PAID" ? "Lunas" : payment.status === "WAITING_VERIFICATION" ? "Menunggu verifikasi" : payment.status === "FAILED" ? "Pembayaran ditolak" : payment.status === "REFUNDED" ? "Dikembalikan" : "Belum dibayar"}
            </Badge>
          ) : null}
          <Link href={`/track/${order.orderNumber}/nota${token ? `?token=${encodeURIComponent(token)}` : ""}`} className="btn btn-maroon btn-sm">
            <FileText className="h-3.5 w-3.5" /> Nota Digital
          </Link>
          <button type="button" onClick={() => void refresh(false)} className="btn btn-outline btn-sm" disabled={refreshing}>
            <RefreshCw className={cn("h-3.5 w-3.5", refreshing && "animate-spin")} /> Perbarui
          </button>
        </div>
      </div>

      {/* Progres */}
      <div className="card mt-5 p-5 sm:p-6">
        {isCancelled ? (
          <div className="flex items-start gap-3 rounded-2xl bg-rose-50 px-4 py-3 text-sm text-rose-800">
            <XCircle className="mt-0.5 h-5 w-5 shrink-0" />
            <div>
              <p className="font-bold">Pesanan dibatalkan</p>
              <p className="mt-0.5 text-xs">Alasan: {order.cancelReason || "tidak disebutkan"}. Bila Anda sudah membayar, admin akan memproses pengembalian dana.</p>
            </div>
          </div>
        ) : (
          <div className="thin-scroll flex items-start gap-0 overflow-x-auto pb-1">
            {steps.map((step, idx) => {
              const stepIdx = statusProgressIndex(step.status);
              const done = currentIdx >= 0 && stepIdx <= currentIdx;
              const active = step.status === order.status;
              return (
                <div key={step.status} className="flex min-w-[86px] flex-1 flex-col items-center">
                  <div className="flex w-full items-center">
                    <span className={cn("h-0.5 flex-1", idx === 0 ? "bg-transparent" : done ? "bg-maroon" : "bg-line")} />
                    <span className={cn(
                      "flex h-8 w-8 shrink-0 items-center justify-center rounded-full border-2 text-[11px] font-bold transition",
                      done ? "border-maroon bg-maroon text-white" : active ? "border-orange bg-orange/10 text-orange-dark" : "border-line bg-white text-ink-soft"
                    )}>
                      {done ? <Check className="h-4 w-4" /> : idx + 1}
                    </span>
                    <span className={cn("h-0.5 flex-1", idx === steps.length - 1 ? "bg-transparent" : done ? "bg-maroon" : "bg-line")} />
                  </div>
                  <span className={cn("mt-2 text-center text-[11px] font-semibold leading-tight", active ? "text-maroon" : done ? "text-ink" : "text-ink-soft/70")}>{step.label}</span>
                </div>
              );
            })}
          </div>
        )}
        <p className="mt-4 text-center text-[11px] text-ink-soft">
          Terakhir diperbarui {formatDateTimeWIB(lastUpdate.toISOString())} · Halaman ini memperbarui status otomatis setiap 12 detik.
        </p>
      </div>

      <div className="mt-5 grid gap-5 lg:grid-cols-[1fr_360px]">
        <div className="space-y-5">
          {/* Item */}
          <section className="card p-5 sm:p-6">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display text-lg font-black text-ink">Rincian Pesanan</h2>
              <span className="text-xs text-ink-soft">{order.items.reduce((a, i) => a + i.quantity, 0)} item</span>
            </div>
            <ul className="mt-4 divide-y divide-line">
              {order.items.map((i) => (
                <li key={i.id} className="flex items-start gap-3 py-3 first:pt-0 last:pb-0">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-cream font-display text-sm font-black text-maroon">{i.quantity}×</span>
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold text-ink">{i.productName}{i.variantName ? <span className="font-normal text-ink-soft"> · {i.variantName}</span> : null}</p>
                    <p className="text-xs text-ink-soft">{formatRupiah(i.unitPrice)} / porsi</p>
                    {i.notes ? <p className="mt-0.5 text-xs text-orange-dark">Catatan: {i.notes}</p> : null}
                    {order.status === "DELIVERED" && i.productId ? (
                      reviewedIds.includes(i.productId) ? (
                        <span className="mt-1.5 inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700"><Check className="h-3 w-3" /> Ulasan terkirim</span>
                      ) : (
                        <button type="button" onClick={() => { setReviewProduct({ id: i.productId as string, name: i.productName }); setReviewRating(5); setReviewComment(""); }} className="mt-1.5 inline-flex items-center gap-1 text-[11px] font-semibold text-orange-dark hover:underline">
                          <Star className="h-3 w-3" /> Beri ulasan
                        </button>
                      )
                    ) : null}
                  </div>
                  <span className="shrink-0 text-sm font-semibold text-ink">{formatRupiah(i.subtotal)}</span>
                </li>
              ))}
            </ul>
            <dl className="mt-3 space-y-1.5 border-t border-line pt-3 text-sm">
              <div className="flex justify-between text-ink-soft"><dt>Subtotal</dt><dd>{formatRupiah(order.subtotal)}</dd></div>
              {order.discount > 0 ? <div className="flex justify-between text-ink-soft"><dt>Diskon {order.voucherCode ? `(${order.voucherCode})` : ""}</dt><dd className="text-emerald-700">- {formatRupiah(order.discount)}</dd></div> : null}
              {order.fulfillment === "DELIVERY" ? <div className="flex justify-between text-ink-soft"><dt>Ongkos kirim</dt><dd>{order.deliveryFee === 0 ? "Gratis" : formatRupiah(order.deliveryFee)}</dd></div> : null}
              <div className="flex items-end justify-between border-t border-line pt-2"><dt className="font-semibold text-ink">Total</dt><dd className="font-display text-xl font-black text-maroon">{formatRupiah(order.total)}</dd></div>
            </dl>
            {order.notes ? <p className="mt-3 rounded-xl bg-cream px-3 py-2 text-xs text-ink-soft"><strong className="text-ink">Catatan Anda:</strong> {order.notes}</p> : null}
          </section>

          {/* Pembayaran */}
          <section className="card p-5 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="flex items-center gap-2 font-display text-lg font-black text-ink">
                {payment?.method === "QRIS" ? <QrCode className="h-5 w-5 text-maroon" /> : <Banknote className="h-5 w-5 text-maroon" />}
                Pembayaran
              </h2>
              {payment ? (
                <Badge tone={payment.status === "PAID" ? "green" : payment.status === "WAITING_VERIFICATION" ? "amber" : payment.status === "FAILED" ? "red" : payment.status === "REFUNDED" ? "violet" : "gray"}>
                  {payment.status === "PAID" ? "Lunas" : payment.status === "WAITING_VERIFICATION" ? "Menunggu verifikasi admin" : payment.status === "FAILED" ? "Bukti ditolak" : payment.status === "REFUNDED" ? "Dikembalikan" : "Belum dibayar"}
                </Badge>
              ) : null}
            </div>

            {payment ? (
              <>
                <div className="mt-4 grid gap-2 text-sm sm:grid-cols-2">
                  <p className="text-ink-soft">Metode: <strong className="text-ink">{PAYMENT_LABEL[payment.method]}</strong></p>
                  <p className="text-ink-soft">Jumlah: <strong className="text-ink">{formatRupiah(payment.amount)}</strong></p>
                  {payment.paidAt ? <p className="text-ink-soft">Dibayar: <strong className="text-ink">{formatDateTimeWIB(payment.paidAt)}</strong></p> : null}
                  {payment.verifiedByName ? <p className="text-ink-soft">Diverifikasi oleh: <strong className="text-ink">{payment.verifiedByName}</strong></p> : null}
                </div>

                {payment.status === "PAID" ? (
                  <div className="mt-4 flex items-start gap-2.5 rounded-xl bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" /> Pembayaran sudah terverifikasi. Terima kasih!
                  </div>
                ) : null}
                {payment.status === "WAITING_VERIFICATION" ? (
                  <div className="mt-4 rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-800">
                    Bukti pembayaran sudah kami terima dan sedang menunggu verifikasi admin. Pesanan tetap diproses sesuai antrean.
                  </div>
                ) : null}
                {payment.status === "FAILED" && payment.notes ? (
                  <div className="mt-4 rounded-xl bg-rose-50 px-4 py-3 text-sm text-rose-800">
                    Bukti pembayaran ditolak. {payment.notes.replace(/^.*Ditolak:\s*/i, "")}. Silakan unggah ulang bukti pembayaran yang benar.
                  </div>
                ) : null}
                {payment.status === "REFUNDED" ? (
                  <div className="mt-4 rounded-xl bg-violet-50 px-4 py-3 text-sm text-violet-800">Pembayaran telah dikembalikan (refund). {payment.notes || ""}</div>
                ) : null}

                {payment.method === "COD" && payment.status !== "PAID" && !isCancelled ? (
                  <div className="mt-4 rounded-xl bg-cream px-4 py-3 text-sm text-ink-soft">
                    <strong className="text-ink">Pembayaran di tempat (COD).</strong> Siapkan uang tunai <strong className="text-ink">{formatRupiah(payment.amount)}</strong> saat pesanan diantar. Pembayaran dicatat oleh kurir/admin setelah uang diterima.
                  </div>
                ) : null}

                {payment.method === "BANK_TRANSFER" && !["PAID", "REFUNDED"].includes(payment.status) ? (
                  <div className="mt-4 rounded-2xl border border-line bg-cream/60 p-4">
                    <p className="text-sm font-bold text-ink">Transfer ke rekening resmi</p>
                    {instructions.bankAccounts.length > 0 ? (
                      <ul className="mt-2 space-y-2">
                        {instructions.bankAccounts.map((b, i) => (
                          <li key={i} className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-white px-3 py-2.5 text-sm">
                            <span><strong className="text-ink">{b.bankName}</strong> <span className="font-mono font-semibold">{b.accountNumber}</span><br /><span className="text-xs text-ink-soft">a.n. {b.accountHolder}</span></span>
                            <button type="button" onClick={() => void copy(b.accountNumber, "Nomor rekening")} className="btn btn-outline btn-sm"><Copy className="h-3 w-3" /> Salin</button>
                          </li>
                        ))}
                      </ul>
                    ) : <p className="mt-1 text-xs text-ink-soft">Hubungi admin via WhatsApp untuk informasi rekening.</p>}
                    <p className="mt-2.5 text-xs text-ink-soft">Transfer tepat sebesar <strong className="text-ink">{formatRupiah(payment.amount)}</strong>, lalu unggah foto bukti transfer di bawah ini.</p>
                  </div>
                ) : null}

                {payment.method === "QRIS" && !["PAID", "REFUNDED"].includes(payment.status) ? (
                  <div className="mt-4 rounded-2xl border border-line bg-cream/60 p-4">
                    <p className="text-sm font-bold text-ink">Scan QRIS</p>
                    {instructions.qrisInfo.imageUrl && instructions.qrisInfo.enabled ? (
                       
                      <img src={instructions.qrisInfo.imageUrl} alt="QRIS resmi" className="mt-2 w-44 rounded-xl border border-line bg-white p-2" />
                    ) : (
                      <p className="mt-1.5 text-xs text-ink-soft">{instructions.qrisInfo.notes || "QRIS resmi akan ditampilkan di sini setelah dikonfigurasi admin."}</p>
                    )}
                    <p className="mt-2 text-xs text-ink-soft">Bayar sebesar <strong className="text-ink">{formatRupiah(payment.amount)}</strong>, lalu unggah bukti pembayaran di bawah ini.</p>
                  </div>
                ) : null}

                {canUploadProof ? (
                  <form onSubmit={uploadProof} className="mt-4 rounded-2xl border border-dashed border-orange/40 bg-orange/5 p-4">
                    <p className="text-sm font-bold text-ink">Unggah bukti pembayaran</p>
                    <p className="mt-0.5 text-xs text-ink-soft">Foto/screenshot bukti transfer atau QRIS (JPG, PNG, WEBP, maks. 5 MB). Admin akan memeriksa dan memverifikasi.</p>
                    <div className="mt-3 grid gap-3 sm:grid-cols-[1fr_1fr]">
                      <input id="proof-file" type="file" accept="image/jpeg,image/png,image/webp,image/gif" onChange={(e) => setProofFile(e.target.files?.[0] || null)} className="field file:mr-3 file:rounded-full file:border-0 file:bg-maroon file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-white" />
                      <input value={proofNote} onChange={(e) => setProofNote(e.target.value)} className="field" placeholder="Catatan (opsional): nama pengirim, waktu transfer..." maxLength={200} />
                    </div>
                    <button type="submit" disabled={uploading} className="btn btn-maroon btn-sm mt-3">
                      <Upload className="h-3.5 w-3.5" /> {uploading ? "Mengunggah..." : payment.status === "FAILED" ? "Unggah Ulang Bukti" : "Kirim Bukti Pembayaran"}
                    </button>
                  </form>
                ) : null}

                {payment.proofs.length > 0 ? (
                  <div className="mt-4">
                    <p className="label">Bukti pembayaran terkirim</p>
                    <div className="flex flex-wrap gap-2">
                      {payment.proofs.map((pr) => (
                        <a key={pr.id} href={pr.imageUrl} target="_blank" rel="noopener noreferrer" className="group relative h-20 w-20 overflow-hidden rounded-xl border border-line bg-cream">
                          { }
                          <img src={pr.imageUrl} alt="Bukti pembayaran" className="h-full w-full object-cover transition group-hover:scale-105" />
                        </a>
                      ))}
                    </div>
                  </div>
                ) : null}
              </>
            ) : (
              <p className="mt-3 text-sm text-ink-soft">Informasi pembayaran belum tersedia.</p>
            )}
          </section>

          {/* Pengiriman */}
          {order.delivery ? (
            <section className="card p-5 sm:p-6">
              <h2 className="flex items-center gap-2 font-display text-lg font-black text-ink"><Truck className="h-5 w-5 text-maroon" /> Pengiriman</h2>
              <div className="mt-4 grid gap-2 text-sm sm:grid-cols-2">
                <p className="text-ink-soft">Penerima: <strong className="text-ink">{order.delivery.recipientName}</strong></p>
                <p className="inline-flex items-center gap-1.5 text-ink-soft"><Phone className="h-3.5 w-3.5" /> <strong className="text-ink">{order.delivery.phone}</strong></p>
                <p className="text-ink-soft sm:col-span-2 flex items-start gap-1.5"><MapPin className="mt-0.5 h-4 w-4 shrink-0 text-orange" /><span>{order.delivery.address}{order.delivery.village ? `, ${order.delivery.village}` : ""}, Kec. {order.delivery.kecamatan}{order.delivery.landmark ? ` · ${order.delivery.landmark}` : ""}</span></p>
                <p className="text-ink-soft">Zona: <strong className="text-ink">{order.delivery.zoneName || "-"}</strong></p>
                <p className="text-ink-soft">Kurir: <strong className="text-ink">{order.delivery.courierName || "Belum ditugaskan"}</strong></p>
                {order.scheduleType === "SCHEDULED" && order.scheduledAt ? (
                  <p className="text-ink-soft sm:col-span-2 flex items-center gap-1.5"><Clock className="h-3.5 w-3.5 text-orange" /> Dijadwalkan: <strong className="text-ink">{formatDateTimeWIB(order.scheduledAt)}</strong></p>
                ) : null}
              </div>
              {order.delivery.lat && order.delivery.lng ? (
                <div className="mt-3 flex flex-wrap gap-2">
                  <a href={`https://www.google.com/maps/search/?api=1&query=${mapQuery}`} target="_blank" rel="noopener noreferrer" className="btn btn-outline btn-sm">Buka di Google Maps</a>
                  <a href={`https://www.openstreetmap.org/?mlat=${order.delivery.lat}&mlon=${order.delivery.lng}#map=16/${order.delivery.lat}/${order.delivery.lng}`} target="_blank" rel="noopener noreferrer" className="btn btn-outline btn-sm">OpenStreetMap</a>
                </div>
              ) : null}
              {order.delivery.proofs.length > 0 ? (
                <div className="mt-4">
                  <p className="label">Foto bukti pengiriman</p>
                  <div className="flex flex-wrap gap-2">
                    {order.delivery.proofs.map((pr) => (
                      <a key={pr.id} href={pr.imageUrl} target="_blank" rel="noopener noreferrer" className="h-20 w-20 overflow-hidden rounded-xl border border-line bg-cream">
                        { }
                        <img src={pr.imageUrl} alt="Bukti pengiriman" className="h-full w-full object-cover" />
                      </a>
                    ))}
                  </div>
                </div>
              ) : null}
            </section>
          ) : null}
        </div>

        {/* Sidebar */}
        <aside className="space-y-4">
          <section className="card p-5">
            <h2 className="font-display text-lg font-black text-ink">Riwayat Status</h2>
            <ol className="mt-4 space-y-4">
              {[...order.statusHistory].reverse().map((h, idx) => (
                <li key={h.id} className="relative flex gap-3">
                  <span className={cn("mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full border-2", idx === 0 ? "border-maroon bg-maroon text-white" : "border-line bg-white text-ink-soft")}>
                    {idx === 0 ? <Check className="h-3 w-3" /> : <span className="h-1.5 w-1.5 rounded-full bg-current" />}
                  </span>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-ink">{TRACKING_STEPS.find((s) => s.status === h.toStatus)?.label || (h.toStatus === "CANCELLED" ? "Dibatalkan" : h.toStatus)}</p>
                    <p className="text-[11px] text-ink-soft">{formatDateTimeWIB(h.createdAt)}{h.changedByName ? ` · ${h.changedByName}` : ""}</p>
                    {h.note ? <p className="mt-0.5 text-xs text-ink-soft">{h.note}</p> : null}
                  </div>
                </li>
              ))}
            </ol>
          </section>

          <section className="rounded-2xl bg-gradient-to-br from-maroon to-[#5f181f] p-5 text-white">
            <p className="font-display text-lg font-black">Butuh bantuan?</p>
            <p className="mt-1 text-sm text-white/75">Hubungi admin {businessName} via WhatsApp dengan menyebutkan nomor pesanan {order.orderNumber}.</p>
            <a href={waLink(instructions.whatsappNumber, waText)} target="_blank" rel="noopener noreferrer" className="btn mt-4 w-full bg-[#25D366] text-white hover:bg-[#1fb457]">
              <MessageCircle className="h-4 w-4" /> Chat Admin
            </a>
            <Link href="/menu" className="btn mt-2 w-full border border-white/25 bg-white/10 text-white hover:bg-white/15">Pesan Menu Lain</Link>
          </section>

          <div className="rounded-2xl border border-line bg-cream/60 px-4 py-3 text-xs leading-relaxed text-ink-soft">
            <Store className="mb-1 h-4 w-4 text-maroon" />
            Simpan link halaman ini (berisi token akses) untuk memantau pesanan kembali. Jangan bagikan token kepada orang lain.
          </div>
        </aside>
      </div>

      <Modal
        open={Boolean(reviewProduct)} onClose={() => setReviewProduct(null)}
        title={`Beri Ulasan — ${reviewProduct?.name || ""}`} description="Bagikan pengalaman Anda agar pelanggan lain terbantu."
        footer={
          <>
            <button type="button" className="btn btn-outline btn-sm" onClick={() => setReviewProduct(null)}>Batal</button>
            <button type="button" className="btn btn-maroon btn-sm" onClick={submitReview} disabled={submittingReview}>{submittingReview ? "Mengirim..." : "Kirim Ulasan"}</button>
          </>
        }
      >
        <div className="space-y-4">
          <div>
            <p className="label">Rating</p>
            <div className="flex items-center gap-1.5">
              {[1, 2, 3, 4, 5].map((n) => (
                <button key={n} type="button" onClick={() => setReviewRating(n)} aria-label={`${n} bintang`} className="rounded-lg p-1">
                  <Star className={cn("h-7 w-7 transition", n <= reviewRating ? "fill-amber-400 text-amber-400" : "text-line")} />
                </button>
              ))}
              <span className="ml-2 text-sm font-semibold text-ink">{reviewRating}/5</span>
            </div>
          </div>
          <div>
            <label className="label" htmlFor="review-comment">Komentar (opsional)</label>
            <textarea id="review-comment" value={reviewComment} onChange={(e) => setReviewComment(e.target.value)} maxLength={500} className="field min-h-[90px]" placeholder="Ceritakan rasa, porsi, dan pengalamannya..." />
          </div>
        </div>
      </Modal>
    </div>
  );
}
