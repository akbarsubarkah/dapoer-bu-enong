"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Banknote, CheckCircle2, History, Minus, Plus, Printer, QrCode, RefreshCw, Search, ShoppingCart, Tag, Trash2, X,
} from "lucide-react";
import { apiFetch, apiRequest, errorMessage, formatApiDate, newIdempotencyKey, ymdTodayWIB } from "@/lib/client";
import { formatRupiah, round2 } from "@/lib/format";
import { Badge, EmptyState } from "@/components/ui/primitives";
import { Modal } from "@/components/ui/Modal";
import { toast } from "@/components/ui/toast";
import { useRealtime } from "@/hooks/useRealtime";
import { cn } from "@/lib/cn";

type PosVariant = { id: string; name: string; priceDelta: number; isDefault: boolean };
type PosProduct = {
  id: string; name: string; sku: string; categoryId: string; categoryName: string; imageUrl: string | null;
  effectivePrice: number; priceSell: number; stockQty: number; trackStock: boolean; isAvailable: boolean; unit: string;
  variants: PosVariant[];
};
type Cat = { id: string; name: string };
type CartLine = { key: string; productId: string; variantId: string | null; name: string; variantName: string | null; unitPrice: number; qty: number; limit: number; imageUrl: string | null };
type Receipt = {
  orderId: string; orderNumber: string; createdAt: string; cashierName: string; businessName: string; businessAddress: string; businessPhone: string;
  customerName: string; customerPhone: string; source: string; status: string; paymentStatus: string;
  items: { productName: string; variantName: string | null; quantity: number; unitPrice: number; discount: number; notes: string | null; subtotal: number }[];
  subtotal: number; discount: number; deliveryFee: number; total: number; voucherCode: string | null; notes: string | null;
  payment: { method: string; status: string; amount: number; receivedAmount: number | null; changeAmount: number | null; paidAt: string | null; cashierName: string } | null;
};
type VoucherInfo = { code: string; name: string; discount: number };

const METHOD_LABEL: Record<string, string> = { CASH: "Tunai", QRIS: "QRIS", BANK_TRANSFER: "Transfer", COD: "COD" };

export function PosView({ products, categories, cashierName }: { products: PosProduct[]; categories: Cat[]; cashierName: string }) {
  const router = useRouter();
  const [tab, setTab] = useState<"pos" | "history">("pos");
  const [catalog, setCatalog] = useState<PosProduct[]>(products);
  useEffect(() => { setCatalog(products); }, [products]);

  const [search, setSearch] = useState("");
  const [catId, setCatId] = useState("");
  const [cart, setCart] = useState<CartLine[]>([]);
  const [variantPick, setVariantPick] = useState<PosProduct | null>(null);

  const [customerName, setCustomerName] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [manualDiscount, setManualDiscount] = useState("");
  const [voucherInput, setVoucherInput] = useState("");
  const [voucher, setVoucher] = useState<VoucherInfo | null>(null);
  const [voucherError, setVoucherError] = useState("");
  const [checkingVoucher, setCheckingVoucher] = useState(false);
  const [method, setMethod] = useState<"CASH" | "QRIS" | "BANK_TRANSFER">("CASH");
  const [received, setReceived] = useState("");
  const [notes, setNotes] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const idemRef = useRef(newIdempotencyKey());

  const [receipt, setReceipt] = useState<Receipt | null>(null);
  const [receiptOpen, setReceiptOpen] = useState(false);

  // Riwayat
  const [histDate, setHistDate] = useState(ymdTodayWIB());
  const [histRows, setHistRows] = useState<{ id: string; orderNumber: string; customerName: string; total: number; createdAt: string; status: string; payment: { method: string; status: string } | null; items: { quantity: number; productName: string }[] }[]>([]);
  const [histMeta, setHistMeta] = useState({ total: 0, page: 1, totalPages: 1 });
  const [histPage, setHistPage] = useState(1);
  const [histLoading, setHistLoading] = useState(false);
  const [histTick, setHistTick] = useState(0);

  const subtotal = useMemo(() => round2(cart.reduce((a, l) => a + l.unitPrice * l.qty, 0)), [cart]);
  const voucherDiscount = voucher?.discount || 0;
  const manualDisc = Math.min(subtotal, Math.max(0, Number(manualDiscount) || 0));
  const totalDiscount = Math.min(subtotal, round2(voucherDiscount + manualDisc));
  const total = round2(Math.max(0, subtotal - totalDiscount));
  const receivedNum = Number(received) || 0;
  const change = round2(receivedNum - total);
  const cashValid = method !== "CASH" || receivedNum >= total;

  const filtered = useMemo(() => catalog.filter((p) => {
    if (catId && p.categoryId !== catId) return false;
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      if (!p.name.toLowerCase().includes(q) && !p.sku.toLowerCase().includes(q)) return false;
    }
    return true;
  }), [catalog, catId, search]);

  const addLine = (p: PosProduct, variant: PosVariant | null) => {
    const price = round2(p.effectivePrice + (variant?.priceDelta || 0));
    const key = `${p.id}|${variant?.id || "-"}`;
    const limit = p.trackStock ? Math.floor(p.stockQty) : 999;
    if (limit <= 0) { toast(`${p.name} stoknya habis.`, "error"); return; }
    setCart((prev) => {
      const existing = prev.find((l) => l.key === key);
      if (existing) {
        if (existing.qty + 1 > limit) { toast(`Stok ${p.name} hanya ${limit} ${p.unit}.`, "error"); return prev; }
        return prev.map((l) => (l.key === key ? { ...l, qty: l.qty + 1, unitPrice: price, limit } : l));
      }
      return [...prev, { key, productId: p.id, variantId: variant?.id || null, name: p.name, variantName: variant?.name || null, unitPrice: price, qty: 1, limit, imageUrl: p.imageUrl }];
    });
  };

  const handleProductClick = (p: PosProduct) => {
    if (!p.isAvailable || (p.trackStock && p.stockQty <= 0)) { toast(`${p.name} sedang tidak tersedia.`, "error"); return; }
    if (p.variants.length > 1) { setVariantPick(p); return; }
    addLine(p, p.variants[0] || null);
  };

  const updateQty = (key: string, delta: number) => {
    setCart((prev) => prev.map((l) => {
      if (l.key !== key) return l;
      const next = l.qty + delta;
      if (next <= 0) return l;
      if (next > l.limit) { toast(`Stok maksimal ${l.limit} untuk ${l.name}.`, "error"); return l; }
      return { ...l, qty: next };
    }));
  };

  const applyVoucher = async () => {
    const code = voucherInput.trim().toUpperCase();
    if (!code) { setVoucher(null); setVoucherError(""); return; }
    if (cart.length === 0) { toast("Tambahkan item ke keranjang terlebih dahulu.", "error"); return; }
    setCheckingVoucher(true);
    try {
      const res = await apiFetch<VoucherInfo>("/api/v1/public/vouchers/validate", { method: "POST", json: { code, subtotal } });
      setVoucher(res);
      setVoucherError("");
      toast(`Voucher ${res.code} diterapkan: hemat ${formatRupiah(res.discount)}`, "success");
    } catch (e) {
      setVoucher(null);
      setVoucherError(errorMessage(e));
    } finally { setCheckingVoucher(false); }
  };

  const resetCart = () => {
    setCart([]); setCustomerName(""); setCustomerPhone(""); setManualDiscount(""); setVoucherInput(""); setVoucher(null); setVoucherError("");
    setReceived(""); setNotes(""); setIdemNew();
  };
  const setIdemNew = () => { idemRef.current = newIdempotencyKey(); };

  const submitSale = async () => {
    if (cart.length === 0) { toast("Keranjang masih kosong.", "error"); return; }
    if (method === "CASH" && received.trim() === "") { toast("Masukkan nominal uang diterima.", "error"); return; }
    if (!cashValid) { toast("Uang diterima kurang dari total belanja.", "error"); return; }
    setSubmitting(true);
    try {
      const payload = {
        items: cart.map((l) => ({ productId: l.productId, variantId: l.variantId, quantity: l.qty })),
        paymentMethod: method, receivedAmount: method === "CASH" ? receivedNum : undefined,
        discount: manualDisc, voucherCode: voucher?.code || null, notes: notes.trim(),
        customerName: customerName.trim(), customerPhone: customerPhone.trim(),
      };
      const res = await apiFetch<Receipt>("/api/v1/pos/transactions", { method: "POST", headers: { "Idempotency-Key": idemRef.current }, json: payload });
      setReceipt(res);
      setReceiptOpen(true);
      setTab("pos");
      resetCart();
      setHistTick((t) => t + 1);
      router.refresh();
      toast("Transaksi berhasil. Pesanan masuk ke Kitchen Display.", "success");
    } catch (e) { toast(errorMessage(e), "error"); } finally { setSubmitting(false); }
  };

  const printReceipt = () => { window.print(); };

  const loadHistory = useCallback(async () => {
    setHistLoading(true);
    try {
      const res = await apiRequest<typeof histRows>(`/api/v1/pos/transactions?date=${histDate}&page=${histPage}&limit=10`);
      setHistRows(res.data);
      setHistMeta(res.meta as never);
    } catch (e) { toast(errorMessage(e), "error"); } finally { setHistLoading(false); }
  }, [histDate, histPage]);

  useEffect(() => { if (tab === "history") void loadHistory(); }, [tab, loadHistory, histTick]);

  useRealtime((evt) => {
    if (evt.type === "order.created" || evt.type === "order.updated" || evt.type === "stock.updated") {
      setHistTick((t) => t + 1);
    }
  });

  const reprint = async (orderId: string) => {
    try {
      const r = await apiFetch<Receipt>(`/api/v1/pos/transactions/${orderId}/receipt`);
      setReceipt(r);
      setReceiptOpen(true);
    } catch (e) { toast(errorMessage(e), "error"); }
  };

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-black text-ink">POS / Kasir</h1>
          <p className="mt-0.5 text-sm text-ink-soft">Transaksi penjualan langsung di toko. Stok, pesanan, pembayaran, dan laporan terintegrasi otomatis.</p>
        </div>
        <div className="flex items-center gap-2">
          <div className="flex rounded-full border border-line bg-white p-1">
            <button type="button" onClick={() => setTab("pos")} className={cn("btn btn-sm !rounded-full", tab === "pos" ? "btn-maroon" : "btn-ghost")}><ShoppingCart className="h-3.5 w-3.5" /> Kasir</button>
            <button type="button" onClick={() => setTab("history")} className={cn("btn btn-sm !rounded-full", tab === "history" ? "btn-maroon" : "btn-ghost")}><History className="h-3.5 w-3.5" /> Riwayat</button>
          </div>
          <span className="badge border-line bg-white text-ink-soft">Kasir: {cashierName}</span>
        </div>
      </div>

      {tab === "pos" ? (
        <div className="mt-5 grid gap-4 xl:grid-cols-[minmax(0,1fr)_390px]">
          {/* Katalog */}
          <section className="card min-w-0 p-4">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-soft" />
              <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Cari produk atau scan SKU..." className="field !rounded-full !pl-10" autoFocus />
            </div>
            <div className="thin-scroll mt-3 flex gap-2 overflow-x-auto pb-1">
              <button type="button" onClick={() => setCatId("")} className={cn("btn btn-sm shrink-0", !catId ? "btn-maroon" : "btn-outline")}>Semua</button>
              {categories.map((c) => (
                <button key={c.id} type="button" onClick={() => setCatId(c.id)} className={cn("btn btn-sm shrink-0", catId === c.id ? "btn-maroon" : "btn-outline")}>{c.name}</button>
              ))}
            </div>

            {filtered.length === 0 ? (
              <div className="mt-5"><EmptyState title="Produk tidak ditemukan" description="Coba kata kunci lain atau pilih kategori berbeda." /></div>
            ) : (
              <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 2xl:grid-cols-4">
                {filtered.map((p) => {
                  const out = !p.isAvailable || (p.trackStock && p.stockQty <= 0);
                  return (
                    <button
                      key={p.id} type="button" onClick={() => handleProductClick(p)} disabled={out}
                      className={cn(
                        "group overflow-hidden rounded-2xl border border-line bg-white text-left shadow-sm transition",
                        out ? "cursor-not-allowed opacity-50" : "hover:-translate-y-0.5 hover:border-orange/60 hover:shadow-md active:scale-[0.98]"
                      )}
                    >
                      <div className="relative aspect-[4/3] overflow-hidden bg-cream">
                        {p.imageUrl ? (
                           
                          <img src={p.imageUrl} alt={p.name} className="h-full w-full object-cover transition duration-300 group-hover:scale-105" loading="lazy" />
                        ) : <div className="flex h-full w-full items-center justify-center text-3xl">🍲</div>}
                        {p.trackStock ? (
                          <span className={cn("absolute left-2 top-2 rounded-full px-2 py-0.5 text-[10px] font-bold shadow", p.stockQty <= 0 ? "bg-rose-600 text-white" : "bg-white/90 text-ink")}>
                            {p.stockQty <= 0 ? "Habis" : `Stok ${p.stockQty}`}
                          </span>
                        ) : null}
                        {p.variants.length > 1 ? <span className="absolute right-2 top-2 rounded-full bg-maroon/90 px-2 py-0.5 text-[10px] font-bold text-white">{p.variants.length} varian</span> : null}
                      </div>
                      <div className="p-3">
                        <p className="line-clamp-1 text-sm font-bold text-ink">{p.name}</p>
                        <p className="mt-0.5 font-display text-base font-black text-maroon">{formatRupiah(p.effectivePrice)}</p>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </section>

          {/* Keranjang */}
          <aside className="min-w-0 xl:sticky xl:top-20 xl:h-fit">
            <div className="card flex flex-col overflow-hidden">
              <div className="flex items-center justify-between border-b border-line bg-cream/60 px-4 py-3">
                <h2 className="flex items-center gap-2 font-display text-lg font-black text-ink"><ShoppingCart className="h-5 w-5 text-maroon" /> Pesanan Baru</h2>
                {cart.length > 0 ? <button type="button" onClick={resetCart} className="inline-flex items-center gap-1 text-xs font-semibold text-rose-600 hover:underline"><X className="h-3 w-3" /> Kosongkan</button> : null}
              </div>

              <div className="p-4">
                <div className="grid grid-cols-2 gap-2">
                  <input value={customerName} onChange={(e) => setCustomerName(e.target.value)} placeholder="Nama pelanggan (opsional)" className="field !py-2 text-[12.5px]" />
                  <input value={customerPhone} onChange={(e) => setCustomerPhone(e.target.value)} placeholder="No. WA (opsional)" className="field !py-2 text-[12.5px]" inputMode="tel" />
                </div>

                <div className="thin-scroll mt-3 max-h-[230px] space-y-2 overflow-y-auto pr-0.5">
                  {cart.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-line bg-cream/40 px-3 py-6 text-center text-xs text-ink-soft">Keranjang kosong — klik produk untuk menambahkan.</div>
                  ) : cart.map((l) => (
                    <div key={l.key} className="flex items-center gap-2.5 rounded-xl border border-line bg-white px-2.5 py-2">
                      <div className="h-10 w-10 shrink-0 overflow-hidden rounded-lg bg-cream">
                        {l.imageUrl ? (
                           
                          <img src={l.imageUrl} alt={l.name} className="h-full w-full object-cover" />
                        ) : <div className="flex h-full w-full items-center justify-center">🍲</div>}
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="line-clamp-1 text-[12.5px] font-bold text-ink">{l.name}</p>
                        {l.variantName ? <p className="text-[10.5px] text-ink-soft">{l.variantName}</p> : null}
                        <p className="text-[11px] font-semibold text-maroon">{formatRupiah(l.unitPrice)}</p>
                      </div>
                      <div className="flex items-center gap-0.5">
                        <button type="button" onClick={() => updateQty(l.key, -1)} className="flex h-6 w-6 items-center justify-center rounded-full border border-line text-maroon hover:bg-cream" aria-label="Kurangi"><Minus className="h-3 w-3" /></button>
                        <span className="w-6 text-center text-xs font-bold">{l.qty}</span>
                        <button type="button" onClick={() => updateQty(l.key, 1)} className="flex h-6 w-6 items-center justify-center rounded-full border border-line text-maroon hover:bg-cream" aria-label="Tambah"><Plus className="h-3 w-3" /></button>
                      </div>
                      <button type="button" onClick={() => setCart((prev) => prev.filter((x) => x.key !== l.key))} className="rounded-full p-1 text-ink-soft hover:bg-rose-50 hover:text-rose-600" aria-label="Hapus item"><Trash2 className="h-3.5 w-3.5" /></button>
                    </div>
                  ))}
                </div>

                {/* Diskon & voucher */}
                <div className="mt-3 grid grid-cols-2 gap-2">
                  <div>
                    <label className="label !mb-1 text-[10.5px]">Diskon manual (Rp)</label>
                    <input type="number" min="0" value={manualDiscount} onChange={(e) => setManualDiscount(e.target.value)} placeholder="0" className="field !py-1.5 text-[12.5px]" />
                  </div>
                  <div>
                    <label className="label !mb-1 text-[10.5px]">Voucher</label>
                    <div className="flex gap-1">
                      <input value={voucherInput} onChange={(e) => setVoucherInput(e.target.value.toUpperCase())} placeholder="Kode" className="field !py-1.5 text-[12.5px] uppercase" />
                      <button type="button" onClick={applyVoucher} disabled={checkingVoucher} className="btn btn-dark btn-sm !rounded-xl !px-2.5">Pakai</button>
                    </div>
                  </div>
                </div>
                {voucherError ? <p className="mt-1 text-[11px] text-rose-600">{voucherError}</p> : null}
                {voucher ? (
                  <div className="mt-1.5 flex items-center justify-between rounded-lg bg-emerald-50 px-2.5 py-1.5 text-[11px] text-emerald-800">
                    <span><Tag className="mr-1 inline h-3 w-3" /> {voucher.code} · −{formatRupiah(voucher.discount)}</span>
                    <button type="button" onClick={() => { setVoucher(null); setVoucherInput(""); }} className="rounded-full p-0.5 hover:bg-emerald-100" aria-label="Hapus voucher"><X className="h-3 w-3" /></button>
                  </div>
                ) : null}

                {/* Metode pembayaran */}
                <div className="mt-3">
                  <label className="label !mb-1 text-[10.5px]">Metode pembayaran</label>
                  <div className="grid grid-cols-3 gap-1.5">
                    {([
                      { id: "CASH" as const, label: "Tunai", icon: Banknote },
                      { id: "QRIS" as const, label: "QRIS", icon: QrCode },
                      { id: "BANK_TRANSFER" as const, label: "Transfer", icon: Banknote },
                    ]).map((m) => (
                      <button key={m.id} type="button" onClick={() => setMethod(m.id)} className={cn("flex items-center justify-center gap-1.5 rounded-xl border py-2 text-xs font-semibold transition", method === m.id ? "border-maroon bg-maroon text-white" : "border-line bg-white text-ink hover:bg-cream")}>
                        <m.icon className="h-3.5 w-3.5" /> {m.label}
                      </button>
                    ))}
                  </div>
                </div>

                {method === "CASH" ? (
                  <div className="mt-3 rounded-xl bg-cream/70 p-3">
                    <label className="label !mb-1 text-[10.5px]">Uang diterima (Rp)</label>
                    <input type="number" min="0" value={received} onChange={(e) => setReceived(e.target.value)} placeholder={String(total || 0)} className="field !py-2 font-semibold" />
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      <button type="button" onClick={() => setReceived(String(total))} className="rounded-full border border-line bg-white px-2.5 py-1 text-[10.5px] font-semibold text-ink hover:bg-cream">Uang Pas</button>
                      {[50000, 100000].map((v) => (
                        <button key={v} type="button" onClick={() => setReceived(String(v))} className="rounded-full border border-line bg-white px-2.5 py-1 text-[10.5px] font-semibold text-ink hover:bg-cream">{formatRupiah(v)}</button>
                      ))}
                    </div>
                    <div className="mt-2 flex items-center justify-between text-xs">
                      <span className="text-ink-soft">Kembalian</span>
                      <span className={cn("font-display text-base font-black", change < 0 ? "text-rose-600" : "text-emerald-700")}>{received ? formatRupiah(Math.max(0, change)) : "—"}</span>
                    </div>
                  </div>
                ) : null}

                <input value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Catatan pesanan (opsional)" className="field mt-3 !py-2 text-[12.5px]" />

                <dl className="mt-3 space-y-1.5 border-t border-line pt-3 text-[13px]">
                  <div className="flex justify-between text-ink-soft"><dt>Subtotal ({cart.reduce((a, l) => a + l.qty, 0)} item)</dt><dd className="font-semibold text-ink">{formatRupiah(subtotal)}</dd></div>
                  <div className="flex justify-between text-ink-soft"><dt>Diskon</dt><dd className="font-semibold text-emerald-700">− {formatRupiah(totalDiscount)}</dd></div>
                  <div className="flex items-end justify-between border-t border-line pt-2"><dt className="font-bold text-ink">Total</dt><dd className="font-display text-2xl font-black text-maroon">{formatRupiah(total)}</dd></div>
                </dl>

                <button type="button" onClick={submitSale} disabled={submitting || cart.length === 0 || !cashValid} className="btn btn-maroon btn-lg mt-3 w-full">
                  {submitting ? "Memproses..." : `Bayar Sekarang${cart.length > 0 ? ` · ${formatRupiah(total)}` : ""}`}
                </button>
                <p className="mt-2 text-center text-[10.5px] leading-relaxed text-ink-soft">Pembayaran diterima di kasir. Pesanan otomatis masuk antrean Kitchen Display dan stok langsung berkurang.</p>
              </div>
            </div>
          </aside>
        </div>
      ) : (
        /* Riwayat transaksi */
        <div className="mt-5">
          <div className="card p-4">
            <div className="flex flex-wrap items-center gap-2.5">
              <label className="text-xs font-semibold text-ink-soft">Tanggal transaksi</label>
              <input type="date" value={histDate} onChange={(e) => { setHistDate(e.target.value); setHistPage(1); }} className="field !w-auto !py-1.5 text-[13px]" />
              <button type="button" onClick={() => setHistTick((t) => t + 1)} className="btn btn-outline btn-sm"><RefreshCw className="h-3.5 w-3.5" /> Refresh</button>
              <span className="ml-auto text-xs text-ink-soft">{histMeta.total} transaksi POS</span>
            </div>
          </div>
          <div className="mt-4">
            {histLoading ? <div className="space-y-2.5">{[0, 1, 2, 3].map((i) => <div key={i} className="skeleton h-16" />)}</div> : histRows.length === 0 ? (
              <EmptyState title="Belum ada transaksi POS" description="Transaksi yang Anda catat di kasir akan muncul di sini." action={<button type="button" onClick={() => setTab("pos")} className="btn btn-maroon btn-sm">Buka Kasir</button>} />
            ) : (
              <>
                <div className="card overflow-x-auto">
                  <table className="w-full text-left text-[13px]">
                    <thead className="border-b border-line bg-cream/50 text-[11px] uppercase tracking-wide text-ink-soft">
                      <tr>
                        <th className="px-4 py-3 font-semibold">Pesanan</th>
                        <th className="px-4 py-3 font-semibold">Waktu</th>
                        <th className="px-4 py-3 font-semibold">Pelanggan</th>
                        <th className="px-4 py-3 font-semibold">Item</th>
                        <th className="px-4 py-3 font-semibold">Bayar</th>
                        <th className="px-4 py-3 text-right font-semibold">Total</th>
                        <th className="px-4 py-3 text-right font-semibold">Aksi</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line">
                      {histRows.map((o) => (
                        <tr key={o.id} className="hover:bg-cream/25">
                          <td className="px-4 py-3"><Link href={`/admin/orders/${o.id}`} className="font-mono text-xs font-bold text-maroon hover:underline">{o.orderNumber}</Link></td>
                          <td className="whitespace-nowrap px-4 py-3 text-ink-soft">{formatApiDate(o.createdAt)}</td>
                          <td className="px-4 py-3 text-ink">{o.customerName}</td>
                          <td className="max-w-[220px] truncate px-4 py-3 text-xs text-ink-soft">{o.items.map((i) => `${i.quantity}× ${i.productName}`).join(", ")}</td>
                          <td className="px-4 py-3"><Badge tone="green">{o.payment ? METHOD_LABEL[o.payment.method] : "-"} · Lunas</Badge></td>
                          <td className="whitespace-nowrap px-4 py-3 text-right font-display font-black text-ink">{formatRupiah(o.total)}</td>
                          <td className="px-4 py-3 text-right"><button type="button" onClick={() => reprint(o.id)} className="btn btn-outline btn-sm"><Printer className="h-3.5 w-3.5" /> Struk</button></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {histMeta.totalPages > 1 ? (
                  <div className="mt-3 flex items-center justify-between text-xs text-ink-soft">
                    <span>Halaman {histMeta.page} dari {histMeta.totalPages}</span>
                    <div className="flex gap-2">
                      <button type="button" onClick={() => setHistPage((p) => Math.max(1, p - 1))} disabled={histPage <= 1} className="btn btn-outline btn-sm">Sebelumnya</button>
                      <button type="button" onClick={() => setHistPage((p) => Math.min(histMeta.totalPages, p + 1))} disabled={histPage >= histMeta.totalPages} className="btn btn-outline btn-sm">Berikutnya</button>
                    </div>
                  </div>
                ) : null}
              </>
            )}
          </div>
        </div>
      )}

      {/* Pilih varian */}
      <Modal open={Boolean(variantPick)} onClose={() => setVariantPick(null)} title={`Pilih Varian — ${variantPick?.name || ""}`} size="sm">
        <div className="space-y-2">
          {(variantPick?.variants || []).map((v) => (
            <button
              key={v.id} type="button"
              onClick={() => { if (variantPick) addLine(variantPick, v); setVariantPick(null); }}
              className="flex w-full items-center justify-between rounded-xl border border-line bg-white px-4 py-3 text-left text-sm font-semibold text-ink transition hover:border-orange hover:bg-cream"
            >
              <span>{v.name}{v.isDefault ? " (utama)" : ""}</span>
              <span className="font-display font-black text-maroon">{formatRupiah(round2((variantPick?.effectivePrice || 0) + v.priceDelta))}</span>
            </button>
          ))}
        </div>
      </Modal>

      {/* Struk */}
      <Modal
        open={receiptOpen} onClose={() => setReceiptOpen(false)} title={receipt?.status === "DELIVERED" ? "Struk Transaksi" : "Pembayaran Berhasil"} size="sm"
        footer={
          <>
            <button type="button" onClick={() => setReceiptOpen(false)} className="btn btn-outline btn-sm">Tutup</button>
            <button type="button" onClick={printReceipt} className="btn btn-maroon btn-sm"><Printer className="h-3.5 w-3.5" /> Cetak Struk</button>
          </>
        }
      >
        {receipt ? (
          <div>
            <div className="no-print mb-3 flex items-start gap-2 rounded-xl bg-emerald-50 px-3 py-2.5 text-xs text-emerald-800">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
              <span>Pesanan <strong className="font-mono">{receipt.orderNumber}</strong> tersimpan, stok sudah dikurangi, dan tiket masuk Kitchen Display. Tandai selesai setelah diserahkan ke pelanggan.</span>
            </div>
            <div id="print-area" className="print-80mm mx-auto w-full max-w-[300px] rounded-xl border border-dashed border-line bg-white px-4 py-4 font-mono text-[11px] leading-relaxed text-black">
              <div className="text-center">
                <p className="text-[13px] font-black uppercase">{receipt.businessName}</p>
                <p className="text-[9.5px]">{receipt.businessAddress}</p>
                <p className="text-[9.5px]">WA {receipt.businessPhone}</p>
                <p className="mt-1.5 border-t border-dashed border-black/50 pt-1.5 font-bold">STRUK PEMBAYARAN</p>
              </div>
              <div className="mt-1.5 text-[10px]">
                <div className="flex justify-between"><span>No</span><span>{receipt.orderNumber}</span></div>
                <div className="flex justify-between"><span>Waktu</span><span>{formatApiDate(receipt.createdAt)}</span></div>
                <div className="flex justify-between"><span>Kasir</span><span>{receipt.cashierName}</span></div>
                {receipt.customerName && receipt.customerName !== "Pelanggan POS" ? <div className="flex justify-between"><span>Pelanggan</span><span>{receipt.customerName}</span></div> : null}
              </div>
              <div className="mt-2 border-t border-dashed border-black/50 pt-1.5">
                {receipt.items.map((i, idx) => (
                  <div key={idx} className="mb-1">
                    <p className="font-semibold">{i.quantity} x {i.productName}{i.variantName ? ` (${i.variantName})` : ""}</p>
                    <div className="flex justify-between text-[10px]"><span>{formatRupiah(i.unitPrice)}</span><span>{formatRupiah(i.subtotal)}</span></div>
                    {i.notes ? <p className="text-[9px] italic">* {i.notes}</p> : null}
                  </div>
                ))}
              </div>
              <div className="mt-1.5 space-y-0.5 border-t border-dashed border-black/50 pt-1.5 text-[10px]">
                <div className="flex justify-between"><span>Subtotal</span><span>{formatRupiah(receipt.subtotal)}</span></div>
                {receipt.discount > 0 ? <div className="flex justify-between"><span>Diskon{receipt.voucherCode ? ` (${receipt.voucherCode})` : ""}</span><span>-{formatRupiah(receipt.discount)}</span></div> : null}
                <div className="flex justify-between border-t border-black/40 pt-1 text-[12px] font-black"><span>TOTAL</span><span>{formatRupiah(receipt.total)}</span></div>
                {receipt.payment?.method === "CASH" ? (
                  <>
                    <div className="flex justify-between"><span>Tunai</span><span>{formatRupiah(receipt.payment.receivedAmount || 0)}</span></div>
                    <div className="flex justify-between"><span>Kembali</span><span>{formatRupiah(receipt.payment.changeAmount || 0)}</span></div>
                  </>
                ) : (
                  <div className="flex justify-between"><span>Metode</span><span>{METHOD_LABEL[receipt.payment?.method || ""] || receipt.payment?.method}</span></div>
                )}
                <div className="flex justify-between"><span>Status</span><span>LUNAS</span></div>
              </div>
              {receipt.notes ? <p className="mt-2 border-t border-dashed border-black/50 pt-1.5 text-[9.5px]">Catatan: {receipt.notes}</p> : null}
              <div className="mt-2 border-t border-dashed border-black/50 pt-1.5 text-center text-[9.5px]">
                <p>Terima kasih sudah berbelanja!</p>
                <p>Pesanan disiapkan di dapur kami.</p>
              </div>
            </div>
          </div>
        ) : null}
      </Modal>
    </div>
  );
}
