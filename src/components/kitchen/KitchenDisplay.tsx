"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Bell, ChefHat, Clock, LayoutDashboard, LogOut, RefreshCw, RotateCcw, Timer, Volume2, VolumeX, Wifi, WifiOff,
} from "lucide-react";
import type { UserRole } from "@prisma/client";
import { apiFetch, errorMessage } from "@/lib/client";
import { formatTimeWIB, formatDateWIB } from "@/lib/format";
import { Logo } from "@/components/ui/Logo";
import { useRealtime } from "@/hooks/useRealtime";
import { toast } from "@/components/ui/toast";
import { cn } from "@/lib/cn";

type KitchenOrder = {
  id: string; orderNumber: string; source: "ONLINE" | "POS"; fulfillment: "DELIVERY" | "PICKUP";
  status: "PENDING" | "CONFIRMED" | "PREPARING" | "READY"; paymentStatus: string; paymentMethod: string | null;
  customerName: string; notes: string | null; kitchenNotes: string | null;
  createdAt: string; confirmedAt: string | null; preparingAt: string | null; readyAt: string | null;
  targetMinutes: number; ticketStatus: string | null;
  items: { id: string; productName: string; variantName: string | null; quantity: number; notes: string | null }[];
};

const SOUND_KEY = "dbe_kds_sound";

export function KitchenDisplay({ role, userName }: { role: UserRole; userName: string }) {
  const router = useRouter();
  const [orders, setOrders] = useState<KitchenOrder[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [online, setOnline] = useState(true);
  const [source, setSource] = useState<"ALL" | "ONLINE" | "POS">("ALL");
  const [soundOn, setSoundOn] = useState(false);
  const [now, setNow] = useState(0);
  const [busyId, setBusyId] = useState("");
  const [revertTarget, setRevertTarget] = useState<{ order: KitchenOrder; target: "CONFIRMED" | "PREPARING" } | null>(null);
  const knownIds = useRef<Set<string>>(new Set());
  const initialized = useRef(false);
  const audioCtx = useRef<AudioContext | null>(null);
  const soundRef = useRef(false);
  soundRef.current = soundOn;

  useEffect(() => {
    try { setSoundOn(window.localStorage.getItem(SOUND_KEY) === "1"); } catch { /* ignore */ }
  }, []);

  const playBeep = useCallback(() => {
    if (!soundRef.current) return;
    try {
      const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!audioCtx.current) audioCtx.current = new Ctx();
      const ctx = audioCtx.current;
      if (ctx.state === "suspended") void ctx.resume();
      const playTone = (freq: number, start: number, duration: number) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "sine";
        osc.frequency.value = freq;
        gain.gain.setValueAtTime(0.0001, ctx.currentTime + start);
        gain.gain.exponentialRampToValueAtTime(0.3, ctx.currentTime + start + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + start + duration);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(ctx.currentTime + start);
        osc.stop(ctx.currentTime + start + duration + 0.03);
      };
      playTone(880, 0, 0.18);
      playTone(1174.66, 0.22, 0.22);
      playTone(880, 0.5, 0.18);
    } catch { /* audio tidak tersedia */ }
  }, []);

  const toggleSound = async () => {
    const next = !soundOn;
    setSoundOn(next);
    try { window.localStorage.setItem(SOUND_KEY, next ? "1" : "0"); } catch { /* ignore */ }
    soundRef.current = next;
    if (next) {
      try {
        const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (!audioCtx.current) audioCtx.current = new Ctx();
        if (audioCtx.current.state === "suspended") await audioCtx.current.resume();
        playBeep();
        toast("Suara notifikasi pesanan aktif", "success");
      } catch { toast("Browser memblokir audio. Klik sekali lagi setelah berinteraksi dengan halaman.", "error"); }
    } else toast("Suara notifikasi dimatikan", "info");
  };

  const fetchOrders = useCallback(async (silent = false) => {
    try {
      const qs = source === "ALL" ? "" : `?source=${source}`;
      const list = await apiFetch<KitchenOrder[]>(`/api/v1/kitchen/orders${qs}`);
      if (initialized.current) {
        const fresh = list.filter((o) => !knownIds.current.has(o.id));
        if (fresh.length > 0 && silent) {
          playBeep();
          toast(`Pesanan baru masuk: ${fresh.map((f) => f.orderNumber.split("-").pop()).join(", ")}`, "info");
        }
      }
      knownIds.current = new Set(list.map((o) => o.id));
      initialized.current = true;
      setOrders(list);
      setError("");
      setOnline(true);
    } catch (e) {
      setOnline(false);
      if (!silent) setError(errorMessage(e));
    } finally {
      setLoading(false);
    }
  }, [source, playBeep]);

  useEffect(() => { void fetchOrders(false); }, [fetchOrders]);

  useEffect(() => {
    setNow(Date.now());
    const tick = setInterval(() => setNow(Date.now()), 1000);
    const poll = setInterval(() => { void fetchOrders(true); }, 12000);
    return () => { clearInterval(tick); clearInterval(poll); };
  }, [fetchOrders]);

  useRealtime((evt) => {
    if (["order.created", "order.updated", "kitchen.refresh", "payment.updated"].includes(evt.type)) void fetchOrders(true);
  });

  const changeStatus = async (order: KitchenOrder, target: "PREPARING" | "READY" | "DELIVERED" | "CONFIRMED") => {
    setBusyId(order.id);
    try {
      await apiFetch(`/api/v1/kitchen/orders/${order.id}/status`, { method: "PATCH", json: { status: target } });
      await fetchOrders(true);
    } catch (e) { toast(errorMessage(e), "error"); } finally { setBusyId(""); setRevertTarget(null); }
  };

  const logout = async () => {
    try { await apiFetch("/api/v1/auth/logout", { method: "POST" }); } catch { /* ignore */ }
    router.push("/admin/login");
    router.refresh();
  };

  const columns = useMemo(() => {
    return {
      new: orders.filter((o) => o.status === "PENDING" || o.status === "CONFIRMED"),
      preparing: orders.filter((o) => o.status === "PREPARING"),
      ready: orders.filter((o) => o.status === "READY"),
    };
  }, [orders]);

  const lateCount = orders.filter((o) => {
    const start = new Date(o.preparingAt || o.confirmedAt || o.createdAt).getTime();
    return o.status === "PREPARING" && (now - start) / 60000 > o.targetMinutes;
  }).length;

  const renderCard = (o: KitchenOrder) => {
    const startMs = new Date(o.preparingAt || o.confirmedAt || o.createdAt).getTime();
    const elapsedSec = Math.max(0, Math.floor((now - startMs) / 1000));
    const elapsedMin = elapsedSec / 60;
    const late = o.status === "PREPARING" && elapsedMin > o.targetMinutes;
    const hh = String(Math.floor(elapsedSec / 3600)).padStart(2, "0");
    const mm = String(Math.floor((elapsedSec % 3600) / 60)).padStart(2, "0");
    const ss = String(elapsedSec % 60).padStart(2, "0");
    return (
      <article key={o.id} className={cn("rounded-2xl border-2 bg-[#1d1719] p-4 shadow-lg transition", late ? "border-rose-500 shadow-rose-950/40" : o.status === "READY" ? "border-emerald-500/70" : o.status === "PREPARING" ? "border-orange/70" : "border-white/12")}>
        <div className="flex items-start justify-between gap-2">
          <div>
            <p className="font-mono text-lg font-black tracking-wide text-white">{o.orderNumber}</p>
            <p className="mt-0.5 text-[11px] text-white/50">Masuk {formatTimeWIB(o.createdAt)} · {o.customerName}</p>
          </div>
          <div className="flex flex-col items-end gap-1">
            <span className={cn("rounded-lg px-2 py-0.5 font-mono text-sm font-bold", late ? "animate-pulse-soft bg-rose-500 text-white" : o.status === "PREPARING" ? "bg-orange/20 text-orange" : "bg-white/10 text-white/80")}>
              {hh}:{mm}:{ss}
            </span>
            {late ? <span className="text-[10px] font-bold uppercase tracking-wide text-rose-400">Terlambat {Math.floor(elapsedMin - o.targetMinutes)} mnt</span> : <span className="text-[10px] text-white/40">Target {o.targetMinutes} mnt</span>}
          </div>
        </div>

        <div className="mt-2.5 flex flex-wrap gap-1.5">
          <span className={cn("rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide", o.source === "POS" ? "bg-gold/25 text-amber-200" : "bg-sky-500/20 text-sky-200")}>{o.source === "POS" ? "POS" : "Online"}</span>
          <span className="rounded-full bg-white/10 px-2 py-0.5 text-[10px] font-semibold text-white/70">{o.fulfillment === "DELIVERY" ? "Diantar" : "Ambil di tempat"}</span>
          {o.paymentMethod ? <span className="rounded-full bg-white/10 px-2 py-0.5 text-[10px] font-semibold text-white/70">{o.paymentMethod === "COD" ? "COD" : o.paymentMethod === "CASH" ? "Tunai" : o.paymentMethod === "BANK_TRANSFER" ? "Transfer" : "QRIS"}{o.paymentStatus === "PAID" ? " · Lunas" : ""}</span> : null}
        </div>

        <ul className="mt-3.5 space-y-2 border-t border-white/10 pt-3">
          {o.items.map((i) => (
            <li key={i.id} className="flex items-start gap-2.5">
              <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-orange text-sm font-black text-white">{i.quantity}</span>
              <div className="min-w-0">
                <p className="text-[15px] font-bold leading-snug text-white">{i.productName}{i.variantName ? <span className="font-normal text-white/60"> · {i.variantName}</span> : null}</p>
                {i.notes ? <p className="mt-0.5 text-xs font-semibold text-amber-300">Catatan item: {i.notes}</p> : null}
              </div>
            </li>
          ))}
        </ul>

        {o.notes ? <p className="mt-3 rounded-xl bg-sky-500/10 px-3 py-2 text-xs leading-relaxed text-sky-200"><strong>Catatan pelanggan:</strong> {o.notes}</p> : null}
        {o.kitchenNotes ? <p className="mt-2 rounded-xl bg-amber-400/10 px-3 py-2 text-xs leading-relaxed text-amber-200"><strong>Catatan dapur:</strong> {o.kitchenNotes}</p> : null}

        <div className="mt-4 space-y-2">
          {o.status === "PENDING" ? (
            <button type="button" onClick={() => changeStatus(o, "PREPARING")} disabled={busyId === o.id} className="flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-orange text-sm font-bold text-white transition hover:bg-orange-dark disabled:opacity-50">
              <ChefHat className="h-4 w-4" /> {busyId === o.id ? "Memproses..." : "Terima & Siapkan"}
            </button>
          ) : null}
          {o.status === "CONFIRMED" ? (
            <button type="button" onClick={() => changeStatus(o, "PREPARING")} disabled={busyId === o.id} className="flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-orange text-sm font-bold text-white transition hover:bg-orange-dark disabled:opacity-50">
              <ChefHat className="h-4 w-4" /> {busyId === o.id ? "Memproses..." : "Mulai Siapkan"}
            </button>
          ) : null}
          {o.status === "PREPARING" ? (
            <button type="button" onClick={() => changeStatus(o, "READY")} disabled={busyId === o.id} className="flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-emerald-500 text-sm font-bold text-white transition hover:bg-emerald-600 disabled:opacity-50">
              <Bell className="h-4 w-4" /> {busyId === o.id ? "Memproses..." : "Siap Diantar / Diambil"}
            </button>
          ) : null}
          {o.status === "READY" ? (
            o.fulfillment === "DELIVERY" ? (
              <div className="rounded-xl border border-dashed border-emerald-500/40 bg-emerald-500/10 px-3 py-2.5 text-center text-xs font-semibold text-emerald-300">Siap diambil kurir — atur pengiriman di dashboard admin</div>
            ) : (
              <button type="button" onClick={() => changeStatus(o, "DELIVERED")} disabled={busyId === o.id} className="flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-emerald-500 text-sm font-bold text-white transition hover:bg-emerald-600 disabled:opacity-50">
                <Bell className="h-4 w-4" /> {busyId === o.id ? "Memproses..." : "Serahkan ke Pelanggan"}
              </button>
            )
          ) : null}

          {role === "ADMIN" && o.status === "PREPARING" ? (
            <button type="button" onClick={() => setRevertTarget({ order: o, target: "CONFIRMED" })} className="flex h-9 w-full items-center justify-center gap-1.5 rounded-xl border border-white/15 text-xs font-semibold text-white/60 transition hover:bg-white/5 hover:text-white">
              <RotateCcw className="h-3.5 w-3.5" /> Kembalikan ke Dikonfirmasi (Admin)
            </button>
          ) : null}
          {role === "ADMIN" && o.status === "READY" ? (
            <button type="button" onClick={() => setRevertTarget({ order: o, target: "PREPARING" })} className="flex h-9 w-full items-center justify-center gap-1.5 rounded-xl border border-white/15 text-xs font-semibold text-white/60 transition hover:bg-white/5 hover:text-white">
              <RotateCcw className="h-3.5 w-3.5" /> Kembalikan ke Diproses (Admin)
            </button>
          ) : null}
        </div>
      </article>
    );
  };

  const colDefs: { key: "new" | "preparing" | "ready"; title: string; hint: string; accent: string; count: number }[] = [
    { key: "new", title: "Pesanan Baru", hint: "Pending & terkonfirmasi", accent: "bg-amber-400", count: columns.new.length },
    { key: "preparing", title: "Sedang Disiapkan", hint: "Dimasak di dapur", accent: "bg-orange", count: columns.preparing.length },
    { key: "ready", title: "Siap Diambil / Dikirim", hint: "Menunggu diserahkan", accent: "bg-emerald-400", count: columns.ready.length },
  ];

  return (
    <div className="flex min-h-screen flex-col bg-[#120e10] text-white">
      <header className="sticky top-0 z-30 border-b border-white/10 bg-[#171214]/95 backdrop-blur">
        <div className="mx-auto flex w-full max-w-[1500px] flex-wrap items-center gap-3 px-4 py-3 sm:px-6">
          <Link href="/admin" className="flex items-center gap-3">
            <Logo size={38} light />
            <span className="hidden sm:block">
              <span className="block font-display text-base font-black leading-tight text-white">Kitchen Display System</span>
              <span className="block text-[10px] uppercase tracking-[0.18em] text-white/40">Dapoer Bu Enong</span>
            </span>
          </Link>
          <div className="ml-auto flex flex-wrap items-center gap-2">
            <div className="hidden items-center gap-2 rounded-xl bg-white/5 px-3 py-1.5 sm:flex">
              <Clock className="h-4 w-4 text-orange" />
              <span className="font-mono text-lg font-bold tabular-nums text-white">{now ? new Intl.DateTimeFormat("id-ID", { timeZone: "Asia/Jakarta", hour: "2-digit", minute: "2-digit", second: "2-digit" }).format(new Date(now)) : "--.--.--"}</span>
              <span className="hidden text-[11px] text-white/45 md:inline">{now ? formatDateWIB(new Date(now), true) : ""} WIB</span>
            </div>
            <span className={cn("inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold", online ? "bg-emerald-500/15 text-emerald-300" : "bg-rose-500/15 text-rose-300")}>
              {online ? <Wifi className="h-3 w-3" /> : <WifiOff className="h-3 w-3" />} {online ? "Realtime" : "Terputus"}
            </span>
            <select value={source} onChange={(e) => setSource(e.target.value as "ALL" | "ONLINE" | "POS")} className="rounded-full border border-white/15 bg-transparent px-3 py-1.5 text-xs font-semibold text-white outline-none" aria-label="Filter sumber pesanan">
              <option value="ALL" className="text-black">Semua Pesanan</option>
              <option value="ONLINE" className="text-black">Online</option>
              <option value="POS" className="text-black">POS</option>
            </select>
            <button type="button" onClick={toggleSound} className={cn("inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition", soundOn ? "border-orange/60 bg-orange/15 text-orange" : "border-white/15 text-white/60 hover:text-white")}>
              {soundOn ? <Volume2 className="h-3.5 w-3.5" /> : <VolumeX className="h-3.5 w-3.5" />} {soundOn ? "Suara Aktif" : "Suara Mati"}
            </button>
            <button type="button" onClick={() => void fetchOrders(true)} className="rounded-full border border-white/15 p-2 text-white/70 transition hover:bg-white/5 hover:text-white" aria-label="Refresh"><RefreshCw className="h-4 w-4" /></button>
            <Link href="/admin" className="hidden items-center gap-1.5 rounded-full border border-white/15 px-3 py-1.5 text-xs font-semibold text-white/70 transition hover:bg-white/5 hover:text-white md:inline-flex"><LayoutDashboard className="h-3.5 w-3.5" /> Dashboard</Link>
            <button type="button" onClick={logout} className="rounded-full border border-white/15 p-2 text-white/70 transition hover:bg-rose-500/15 hover:text-rose-300" title={`Keluar (${userName})`} aria-label="Keluar"><LogOut className="h-4 w-4" /></button>
          </div>
        </div>
        <div className="mx-auto flex w-full max-w-[1500px] flex-wrap items-center gap-3 px-4 pb-3 text-xs sm:px-6">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-400/15 px-2.5 py-1 font-semibold text-amber-200"><span className="h-1.5 w-1.5 rounded-full bg-amber-300" /> Baru {columns.new.length}</span>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-orange/15 px-2.5 py-1 font-semibold text-orange-200"><span className="h-1.5 w-1.5 rounded-full bg-orange" /> Disiapkan {columns.preparing.length}</span>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/15 px-2.5 py-1 font-semibold text-emerald-200"><span className="h-1.5 w-1.5 rounded-full bg-emerald-400" /> Siap {columns.ready.length}</span>
          {lateCount > 0 ? <span className="inline-flex items-center gap-1.5 rounded-full bg-rose-500/20 px-2.5 py-1 font-bold text-rose-200"><Timer className="h-3.5 w-3.5" /> {lateCount} terlambat</span> : null}
          <span className="ml-auto hidden text-[11px] text-white/35 sm:inline">Update otomatis via realtime (SSE) + polling 12 detik</span>
        </div>
      </header>

      {error ? <div className="mx-auto mt-4 w-full max-w-[1500px] px-4"><div className="rounded-2xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-200">{error} <button type="button" onClick={() => void fetchOrders(false)} className="ml-2 underline">Coba lagi</button></div></div> : null}

      {loading ? (
        <div className="mx-auto grid w-full max-w-[1500px] flex-1 gap-4 px-4 py-5 sm:px-6 md:grid-cols-3">
          {[0, 1, 2].map((i) => <div key={i} className="h-64 animate-pulse rounded-2xl bg-white/5" />)}
        </div>
      ) : (
        <div className="mx-auto grid w-full max-w-[1500px] flex-1 gap-4 px-4 py-5 sm:px-6 lg:grid-cols-3">
          {colDefs.map((col) => (
            <section key={col.key} className="flex min-h-[240px] flex-col rounded-2xl border border-white/8 bg-white/[0.025] p-3">
              <div className="flex items-center justify-between gap-2 px-1 pb-3">
                <div className="flex items-center gap-2">
                  <span className={cn("h-2.5 w-2.5 rounded-full", col.accent)} />
                  <div>
                    <h2 className="font-display text-base font-black text-white">{col.title}</h2>
                    <p className="text-[10.5px] text-white/35">{col.hint}</p>
                  </div>
                </div>
                <span className="flex h-7 min-w-7 items-center justify-center rounded-full bg-white/10 px-2 font-display text-sm font-black text-white">{col.count}</span>
              </div>
              <div className="thin-scroll flex flex-1 flex-col gap-3 overflow-y-auto pr-0.5" style={{ maxHeight: "calc(100vh - 215px)" }}>
                {columns[col.key].length === 0 ? (
                  <div className="flex flex-1 items-center justify-center rounded-xl border border-dashed border-white/10 px-4 py-10 text-center text-xs text-white/30">
                    {col.key === "new" ? "Belum ada pesanan baru" : col.key === "preparing" ? "Tidak ada yang sedang dimasak" : "Belum ada yang siap diambil/dikirim"}
                  </div>
                ) : columns[col.key].map(renderCard)}
              </div>
            </section>
          ))}
        </div>
      )}

      {/* Modal konfirmasi revert (admin) */}
      {revertTarget ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4" onClick={(e) => { if (e.target === e.currentTarget) setRevertTarget(null); }}>
          <div className="w-full max-w-sm rounded-2xl border border-white/15 bg-[#1d1719] p-5 text-white shadow-2xl">
            <h3 className="font-display text-lg font-black">Kembalikan status pesanan?</h3>
            <p className="mt-2 text-sm text-white/60">Pesanan <strong className="font-mono text-white">{revertTarget.order.orderNumber}</strong> akan dikembalikan ke status <strong className="text-white">{revertTarget.target === "CONFIRMED" ? "Dikonfirmasi" : "Sedang Disiapkan"}</strong>. Tindakan ini hanya untuk Admin dan tercatat di riwayat.</p>
            <div className="mt-4 flex justify-end gap-2">
              <button type="button" onClick={() => setRevertTarget(null)} className="rounded-xl border border-white/15 px-4 py-2 text-sm font-semibold text-white/70 hover:bg-white/5">Batal</button>
              <button type="button" onClick={() => void changeStatus(revertTarget.order, revertTarget.target)} disabled={busyId === revertTarget.order.id} className="rounded-xl bg-orange px-4 py-2 text-sm font-bold text-white hover:bg-orange-dark disabled:opacity-50">Ya, Kembalikan</button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
