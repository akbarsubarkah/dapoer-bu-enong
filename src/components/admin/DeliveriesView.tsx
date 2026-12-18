"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  Bike, CheckCircle2, ExternalLink, ImagePlus, MapPin, Phone, RefreshCw, Search, Truck, Upload, XCircle,
} from "lucide-react";
import type { DeliveryStatus, OrderStatus, PaymentMethod, PaymentStatus } from "@prisma/client";
import { apiFetch, apiRequest, errorMessage, formatApiDate } from "@/lib/client";
import { formatRupiah, waLink } from "@/lib/format";
import { DELIVERY_STATUS_META, ORDER_STATUS_META, PAYMENT_STATUS_META } from "@/lib/constants";
import { Badge, EmptyState } from "@/components/ui/primitives";
import { Modal } from "@/components/ui/Modal";
import { toast } from "@/components/ui/toast";
import { ErrorPanel, Pagination, TableSkeleton } from "./shared";
import { useRealtime } from "@/hooks/useRealtime";
import { cn } from "@/lib/cn";

type DeliveryRow = {
  id: string; status: DeliveryStatus; courierId: string | null; courierName: string | null;
  recipientName: string; phone: string; address: string; kecamatan: string; village: string | null; landmark: string | null;
  lat: number | null; lng: number | null; zoneName: string | null; fee: number; notes: string | null; receiverName: string | null;
  assignedAt: string | null; departedAt: string | null; arrivedAt: string | null; createdAt: string;
  proofs: { id: string; imageUrl: string; note: string | null; createdAt: string }[];
  courier: { id: string; name: string; role: string; phone: string | null } | null;
  order: {
    id: string; orderNumber: string; status: OrderStatus; paymentStatus: PaymentStatus; source: string;
    customerName: string; customerPhone: string; total: number; notes: string | null;
    payment: { id: string; method: PaymentMethod; status: PaymentStatus } | null;
  };
};
type Staff = { id: string; name: string; role: string; phone: string | null };

export function DeliveriesView() {
  const [rows, setRows] = useState<DeliveryRow[]>([]);
  const [meta, setMeta] = useState({ total: 0, page: 1, totalPages: 1 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const [search, setSearch] = useState("");
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  const [tick, setTick] = useState(0);
  const debounce = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [staff, setStaff] = useState<Staff[]>([]);

  const [assign, setAssign] = useState<{ open: boolean; row: DeliveryRow | null; courierId: string; notes: string }>({ open: false, row: null, courierId: "", notes: "" });
  const [deliver, setDeliver] = useState<{ open: boolean; row: DeliveryRow | null; receiverName: string; note: string }>({ open: false, row: null, receiverName: "", note: "" });
  const [fail, setFail] = useState<{ open: boolean; row: DeliveryRow | null; note: string }>({ open: false, row: null, note: "" });
  const [proof, setProof] = useState<{ open: boolean; row: DeliveryRow | null; file: File | null; receiverName: string; note: string }>({ open: false, row: null, file: null, receiverName: "", note: "" });
  const [codTarget, setCodTarget] = useState<DeliveryRow | null>(null);
  const [busy, setBusy] = useState("");

  useEffect(() => {
    if (debounce.current) clearTimeout(debounce.current);
    debounce.current = setTimeout(() => { setQ(search); setPage(1); }, 350);
    return () => { if (debounce.current) clearTimeout(debounce.current); };
  }, [search]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams({ page: String(page), limit: "12" });
      if (status) qs.set("status", status);
      if (q.trim()) qs.set("search", q.trim());
      const res = await apiRequest<DeliveryRow[]>(`/api/v1/deliveries?${qs.toString()}`);
      setRows(res.data);
      setMeta(res.meta as never);
      setError("");
    } catch (e) { setError(errorMessage(e)); } finally { setLoading(false); }
  }, [status, q, page]);

  useEffect(() => { void load(); }, [load, tick]);
  useEffect(() => { apiFetch<Staff[]>("/api/v1/delivery-staff").then(setStaff).catch(() => undefined); }, []);

  useRealtime((evt) => {
    if (["delivery.updated", "order.updated", "order.created", "payment.updated"].includes(evt.type)) setTick((t) => t + 1);
  });

  const refresh = () => setTick((t) => t + 1);

  const openAssign = (row: DeliveryRow) => setAssign({ open: true, row, courierId: row.courierId || "", notes: "" });

  const submitAssign = async () => {
    if (!assign.row) return;
    setBusy("assign");
    try {
      await apiFetch(`/api/v1/deliveries/${assign.row.id}/assign`, { method: "POST", json: { courierId: assign.courierId || null, notes: assign.notes.trim() || undefined } });
      toast("Petugas pengiriman ditugaskan.", "success");
      setAssign((s) => ({ ...s, open: false }));
      refresh();
    } catch (e) { toast(errorMessage(e), "error"); } finally { setBusy(""); }
  };

  const changeStatus = async (row: DeliveryRow, target: "IN_TRANSIT" | "DELIVERED" | "FAILED", extra?: Record<string, unknown>) => {
    setBusy(target);
    try {
      await apiFetch(`/api/v1/deliveries/${row.id}/status`, { method: "PATCH", json: { status: target, ...(extra || {}) } });
      toast(target === "IN_TRANSIT" ? "Pengiriman diberangkatkan." : target === "DELIVERED" ? "Pengiriman selesai." : "Pengiriman ditandai gagal.", "success");
      setDeliver((s) => ({ ...s, open: false }));
      setFail((s) => ({ ...s, open: false }));
      refresh();
    } catch (e) { toast(errorMessage(e), "error"); } finally { setBusy(""); }
  };

  const submitProof = async () => {
    if (!proof.row) return;
    if (!proof.file) { toast("Pilih foto bukti pengiriman.", "error"); return; }
    setBusy("proof");
    try {
      const fd = new FormData();
      fd.append("file", proof.file);
      if (proof.receiverName.trim()) fd.append("receiverName", proof.receiverName.trim());
      if (proof.note.trim()) fd.append("note", proof.note.trim());
      await apiFetch(`/api/v1/deliveries/${proof.row.id}/proof`, { method: "POST", body: fd });
      toast("Bukti pengiriman diunggah.", "success");
      setProof({ open: false, row: null, file: null, receiverName: "", note: "" });
      refresh();
    } catch (e) { toast(errorMessage(e), "error"); } finally { setBusy(""); }
  };

  const confirmCod = async () => {
    if (!codTarget?.order.payment) return;
    setBusy("cod");
    try {
      await apiFetch(`/api/v1/payments/${codTarget.order.payment.id}/verify`, { method: "POST", json: { notes: "Pembayaran COD diterima saat pengiriman" } });
      toast("Pembayaran COD dicatat lunas.", "success");
      setCodTarget(null);
      refresh();
    } catch (e) { toast(errorMessage(e), "error"); } finally { setBusy(""); }
  };

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-black text-ink">Pengiriman</h1>
          <p className="mt-0.5 text-sm text-ink-soft">Tugaskan kurir, pantau pengiriman, catat bukti penerimaan, dan terima pembayaran COD.</p>
        </div>
        <button type="button" onClick={refresh} className="btn btn-outline btn-sm"><RefreshCw className="h-3.5 w-3.5" /> Refresh</button>
      </div>

      <div className="card mt-5 p-4">
        <div className="grid gap-2.5 sm:grid-cols-[1fr_220px]">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink-soft" />
            <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Cari no. pesanan, penerima, alamat..." className="field !py-2 !pl-9 text-[13px]" />
          </div>
          <select value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }} className="field !py-2 text-[13px]">
            <option value="">Semua Status Pengiriman</option>
            {(Object.keys(DELIVERY_STATUS_META) as DeliveryStatus[]).map((s) => <option key={s} value={s}>{DELIVERY_STATUS_META[s].label}</option>)}
          </select>
        </div>
      </div>

      <div className="mt-4">
        {loading ? <TableSkeleton rows={4} /> : error ? <ErrorPanel message={error} onRetry={() => void load()} /> : rows.length === 0 ? (
          <EmptyState icon={<Truck className="h-8 w-8" />} title="Tidak ada pengiriman" description="Pengiriman dibuat otomatis untuk setiap pesanan online bertipe diantar." />
        ) : (
          <>
            <div className="grid gap-4 xl:grid-cols-2">
              {rows.map((d) => {
                const dm = DELIVERY_STATUS_META[d.status];
                const om = ORDER_STATUS_META[d.order.status];
                const query = d.lat && d.lng ? `${d.lat},${d.lng}` : `${d.address}, ${d.kecamatan}, Pandeglang`;
                const canAct = d.status !== "DELIVERED" && d.order.status !== "CANCELLED";
                return (
                  <article key={d.id} className="card flex flex-col p-4 sm:p-5">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <Link href={`/admin/orders/${d.order.id}`} className="font-mono text-sm font-bold text-maroon hover:underline">{d.order.orderNumber}</Link>
                          <Badge tone={om.tone}>{om.short}</Badge>
                          <Badge tone={d.order.source === "POS" ? "amber" : "blue"}>{d.order.source === "POS" ? "POS" : "Online"}</Badge>
                        </div>
                        <p className="mt-1 text-[11px] text-ink-soft">Dibuat {formatApiDate(d.createdAt)} · {formatRupiah(d.order.total)}</p>
                      </div>
                      <Badge tone={dm.tone}>{dm.label}</Badge>
                    </div>

                    <div className="mt-3 grid gap-2 text-sm sm:grid-cols-2">
                      <div className="rounded-xl bg-cream/60 px-3 py-2.5">
                        <p className="flex items-center gap-1.5 text-[10.5px] font-bold uppercase tracking-wide text-ink-soft"><Phone className="h-3 w-3" /> Penerima</p>
                        <p className="mt-0.5 font-bold text-ink">{d.recipientName}</p>
                        <a href={waLink(d.phone, `Halo ${d.recipientName}, kurir Dapoer Bu Enong menuju lokasi Anda untuk pesanan ${d.order.orderNumber}.`)} target="_blank" rel="noopener noreferrer" className="text-xs text-maroon hover:underline">{d.phone}</a>
                      </div>
                      <div className="rounded-xl bg-cream/60 px-3 py-2.5">
                        <p className="flex items-center gap-1.5 text-[10.5px] font-bold uppercase tracking-wide text-ink-soft"><Bike className="h-3 w-3" /> Kurir &amp; Zona</p>
                        <p className="mt-0.5 font-bold text-ink">{d.courierName || "Belum ditugaskan"}</p>
                        <p className="text-xs text-ink-soft">{d.zoneName || d.kecamatan} · ongkir {formatRupiah(d.fee)}</p>
                      </div>
                    </div>

                    <p className="mt-2.5 flex items-start gap-1.5 text-sm text-ink-soft">
                      <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-orange" />
                      <span>{d.address}{d.village ? `, ${d.village}` : ""}, Kec. {d.kecamatan}{d.landmark ? ` · ${d.landmark}` : ""}</span>
                    </p>
                    <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
                      <a href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`} target="_blank" rel="noopener noreferrer" className="btn btn-outline btn-sm">Google Maps <ExternalLink className="h-3 w-3" /></a>
                      {d.lat && d.lng ? <a href={`https://www.openstreetmap.org/?mlat=${d.lat}&mlon=${d.lng}#map=16/${d.lat}/${d.lng}`} target="_blank" rel="noopener noreferrer" className="btn btn-outline btn-sm">OpenStreetMap</a> : null}
                      <Link href={`/admin/orders/${d.order.id}`} className="btn btn-ghost btn-sm">Detail Pesanan →</Link>
                    </div>

                    {d.order.notes ? <p className="mt-2 rounded-xl bg-sky-50 px-3 py-2 text-xs text-sky-800"><strong>Catatan pelanggan:</strong> {d.order.notes}</p> : null}
                    {d.notes ? <p className="mt-1.5 rounded-xl bg-cream px-3 py-2 text-xs text-ink-soft"><strong className="text-ink">Catatan pengiriman:</strong> {d.notes}</p> : null}
                    {d.receiverName || d.departedAt || d.arrivedAt ? (
                      <p className="mt-2 text-[11px] text-ink-soft">
                        {d.receiverName ? `Diterima: ${d.receiverName}` : ""}{d.departedAt ? ` · Berangkat ${formatApiDate(d.departedAt)}` : ""}{d.arrivedAt ? ` · Tiba ${formatApiDate(d.arrivedAt)}` : ""}
                      </p>
                    ) : null}

                    {d.proofs.length > 0 ? (
                      <div className="mt-2.5 flex flex-wrap gap-2">
                        {d.proofs.map((pr) => (
                          <a key={pr.id} href={pr.imageUrl} target="_blank" rel="noopener noreferrer" className="h-16 w-16 overflow-hidden rounded-xl border border-line bg-cream" title={pr.note || "Bukti pengiriman"}>
                            { }
                            <img src={pr.imageUrl} alt="Bukti pengiriman" className="h-full w-full object-cover" />
                          </a>
                        ))}
                      </div>
                    ) : null}

                    <div className="mt-3.5 flex flex-wrap gap-2 border-t border-line pt-3.5">
                      {canAct ? (
                        <>
                          <button type="button" onClick={() => openAssign(d)} className="btn btn-outline btn-sm"><Bike className="h-3.5 w-3.5" /> {d.courierName ? "Ganti Kurir" : "Tugaskan Kurir"}</button>
                          {(d.order.status === "READY" || d.status === "ASSIGNED" || d.status === "PENDING") && d.status !== "IN_TRANSIT" ? (
                            <button type="button" onClick={() => void changeStatus(d, "IN_TRANSIT")} disabled={Boolean(busy)} className="btn btn-maroon btn-sm"><Truck className="h-3.5 w-3.5" /> {busy === "IN_TRANSIT" ? "Memproses..." : "Berangkatkan"}</button>
                          ) : null}
                          {(d.status === "IN_TRANSIT" || d.order.status === "READY") ? (
                            <button type="button" onClick={() => setDeliver({ open: true, row: d, receiverName: d.receiverName || d.recipientName, note: "" })} className="btn btn-maroon btn-sm"><CheckCircle2 className="h-3.5 w-3.5" /> Tandai Terkirim</button>
                          ) : null}
                          <button type="button" onClick={() => setProof({ open: true, row: d, file: null, receiverName: d.receiverName || d.recipientName, note: "" })} className="btn btn-outline btn-sm"><Upload className="h-3.5 w-3.5" /> Bukti Foto</button>
                          <button type="button" onClick={() => setFail({ open: true, row: d, note: "" })} className="btn btn-ghost btn-sm !text-rose-600"><XCircle className="h-3.5 w-3.5" /> Gagal</button>
                        </>
                      ) : d.status === "DELIVERED" && d.order.payment && d.order.payment.method === "COD" && d.order.payment.status !== "PAID" ? (
                        <button type="button" onClick={() => setCodTarget(d)} className="btn btn-orange btn-sm"><CheckCircle2 className="h-3.5 w-3.5" /> Terima Pembayaran COD ({formatRupiah(d.order.total)})</button>
                      ) : d.status === "DELIVERED" ? (
                        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700"><CheckCircle2 className="h-3.5 w-3.5" /> Terkirim{d.receiverName ? ` — diterima ${d.receiverName}` : ""}</span>
                      ) : (
                        <span className="text-xs text-ink-soft">Pesanan dibatalkan.</span>
                      )}
                      {d.order.payment ? <Badge tone={PAYMENT_STATUS_META[d.order.payment.status].tone}>{d.order.payment.method === "COD" ? "COD" : d.order.payment.method === "BANK_TRANSFER" ? "Transfer" : d.order.payment.method === "QRIS" ? "QRIS" : "Tunai"} · {PAYMENT_STATUS_META[d.order.payment.status].label}</Badge> : null}
                    </div>
                  </article>
                );
              })}
            </div>
            <Pagination page={meta.page} totalPages={meta.totalPages} total={meta.total} onChange={setPage} />
          </>
        )}
      </div>

      {/* Assign */}
      <Modal open={assign.open} onClose={() => setAssign((s) => ({ ...s, open: false }))} title={`Tugaskan Kurir — ${assign.row?.order.orderNumber || ""}`} size="md"
        footer={<><button type="button" className="btn btn-outline btn-sm" onClick={() => setAssign((s) => ({ ...s, open: false }))}>Batal</button><button type="button" className="btn btn-maroon btn-sm" onClick={submitAssign} disabled={busy === "assign"}>{busy === "assign" ? "Menyimpan..." : "Tugaskan"}</button></>}
      >
        <div className="space-y-4">
          <div>
            <label className="label">Pilih petugas</label>
            <select value={assign.courierId} onChange={(e) => setAssign((s) => ({ ...s, courierId: e.target.value }))} className="field">
              <option value="">— Tanpa akun staf —</option>
              {staff.map((s) => <option key={s.id} value={s.id}>{s.name} ({s.role})</option>)}
            </select>
            {staff.length === 0 ? <p className="mt-1 text-[11px] text-ink-soft">Belum ada akun petugas terdaftar. Anda dapat menuliskan nama kurir secara manual di bawah.</p> : null}
          </div>
          <div>
            <label className="label">Catatan pengiriman (opsional)</label>
            <input value={assign.notes} onChange={(e) => setAssign((s) => ({ ...s, notes: e.target.value }))} className="field" placeholder="Contoh: titip satpam bila tidak ada di rumah" />
          </div>
        </div>
      </Modal>

      {/* Tandai terkirim */}
      <Modal open={deliver.open} onClose={() => setDeliver((s) => ({ ...s, open: false }))} title={`Tandai Terkirim — ${deliver.row?.order.orderNumber || ""}`} size="md"
        footer={<><button type="button" className="btn btn-outline btn-sm" onClick={() => setDeliver((s) => ({ ...s, open: false }))}>Batal</button><button type="button" className="btn btn-maroon btn-sm" onClick={() => deliver.row && void changeStatus(deliver.row, "DELIVERED", { receiverName: deliver.receiverName.trim() || undefined, note: deliver.note.trim() || undefined })} disabled={busy === "DELIVERED"}>{busy === "DELIVERED" ? "Memproses..." : "Ya, Terkirim"}</button></>}
      >
        <p className="text-sm text-ink-soft">Pesanan akan ditandai selesai (DELIVERED) dan menjadi dasar pengakuan omzet di laporan keuangan.</p>
        <div className="mt-4 space-y-3">
          <div>
            <label className="label">Nama penerima</label>
            <input value={deliver.receiverName} onChange={(e) => setDeliver((s) => ({ ...s, receiverName: e.target.value }))} className="field" />
          </div>
          <div>
            <label className="label">Catatan (opsional)</label>
            <input value={deliver.note} onChange={(e) => setDeliver((s) => ({ ...s, note: e.target.value }))} className="field" placeholder="Diterima langsung oleh pelanggan" />
          </div>
        </div>
      </Modal>

      {/* Gagal */}
      <Modal open={fail.open} onClose={() => setFail((s) => ({ ...s, open: false }))} title={`Tandai Gagal — ${fail.row?.order.orderNumber || ""}`} size="md"
        footer={<><button type="button" className="btn btn-outline btn-sm" onClick={() => setFail((s) => ({ ...s, open: false }))}>Batal</button><button type="button" className="btn btn-danger btn-sm" onClick={() => fail.row && void changeStatus(fail.row, "FAILED", { note: fail.note.trim() || "Pengiriman gagal" })} disabled={busy === "FAILED"}>Tandai Gagal</button></>}
      >
        <label className="label">Alasan kegagalan</label>
        <textarea value={fail.note} onChange={(e) => setFail((s) => ({ ...s, note: e.target.value }))} className="field min-h-[80px]" placeholder="Contoh: penerima tidak di tempat, alamat tidak ditemukan" maxLength={300} />
      </Modal>

      {/* Bukti */}
      <Modal open={proof.open} onClose={() => setProof((s) => ({ ...s, open: false }))} title={`Upload Bukti — ${proof.row?.order.orderNumber || ""}`} size="md"
        footer={<><button type="button" className="btn btn-outline btn-sm" onClick={() => setProof((s) => ({ ...s, open: false }))}>Batal</button><button type="button" className="btn btn-maroon btn-sm" onClick={submitProof} disabled={busy === "proof"}>{busy === "proof" ? "Mengunggah..." : "Unggah Bukti"}</button></>}
      >
        <div className="space-y-3">
          <div>
            <label className="label">Foto bukti (JPG/PNG/WEBP, maks 5 MB)</label>
            <div className="flex items-center gap-2">
              <label className="btn btn-outline btn-sm cursor-pointer"><ImagePlus className="h-3.5 w-3.5" /> Pilih Foto<input type="file" accept="image/jpeg,image/png,image/webp,image/gif" className="hidden" onChange={(e) => setProof((s) => ({ ...s, file: e.target.files?.[0] || null }))} /></label>
              <span className="text-xs text-ink-soft">{proof.file ? proof.file.name : "Belum ada file dipilih"}</span>
            </div>
          </div>
          <div>
            <label className="label">Nama penerima</label>
            <input value={proof.receiverName} onChange={(e) => setProof((s) => ({ ...s, receiverName: e.target.value }))} className="field" />
          </div>
          <div>
            <label className="label">Catatan (opsional)</label>
            <input value={proof.note} onChange={(e) => setProof((s) => ({ ...s, note: e.target.value }))} className="field" placeholder="Contoh: diterima istri pelanggan" />
          </div>
        </div>
      </Modal>

      {/* COD */}
      <Modal open={Boolean(codTarget)} onClose={() => setCodTarget(null)} title="Terima Pembayaran COD" size="sm"
        footer={<><button type="button" className="btn btn-outline btn-sm" onClick={() => setCodTarget(null)}>Batal</button><button type="button" className="btn btn-orange btn-sm" onClick={confirmCod} disabled={busy === "cod"}>{busy === "cod" ? "Memproses..." : "Ya, Uang Diterima"}</button></>}
      >
        <p className="text-sm text-ink-soft">Konfirmasi bahwa uang tunai sebesar <strong className="text-ink">{formatRupiah(codTarget?.order.total || 0)}</strong> untuk pesanan <strong className="text-ink">{codTarget?.order.orderNumber}</strong> telah diterima. Status pembayaran akan menjadi LUNAS dan tercatat di laporan kas.</p>
      </Modal>
    </div>
  );
}
