"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  BarChart3, Bell, Boxes, ClipboardList, ExternalLink, LayoutDashboard, LogOut, Menu,
  Package, Settings, ShoppingBasket, Tags, Users, Wallet, X,
} from "lucide-react";
import { Logo } from "@/components/ui/Logo";
import { ROLE_LABEL } from "@/lib/constants";
import { apiFetch } from "@/lib/client";
import { toast } from "@/components/ui/toast";
import { useRealtime } from "@/hooks/useRealtime";
import { cn } from "@/lib/cn";
import type { UserRole } from "@prisma/client";

type NavItem = { href: string; label: string; icon: typeof LayoutDashboard; exact?: boolean };
const NAV_GROUPS: { title: string; items: NavItem[] }[] = [
  { title: "Utama", items: [
    { href: "/admin", label: "Dashboard", icon: LayoutDashboard, exact: true },
    { href: "/admin/orders", label: "Pesanan & Pengiriman", icon: ClipboardList },
  ] },
  { title: "Katalog", items: [
    { href: "/admin/products", label: "Produk", icon: Package },
    { href: "/admin/categories", label: "Kategori", icon: Tags },
  ] },
  { title: "Operasional", items: [
    { href: "/admin/inventory", label: "Persediaan", icon: Boxes },
    { href: "/admin/purchases", label: "Pembelian", icon: ShoppingBasket },
  ] },
  { title: "Bisnis", items: [
    { href: "/admin/customers", label: "Pelanggan", icon: Users },
    { href: "/admin/finance", label: "Keuangan", icon: Wallet },
    { href: "/admin/reports", label: "Laporan", icon: BarChart3 },
    { href: "/admin/notifications", label: "Notifikasi", icon: Bell },
    { href: "/admin/settings", label: "Pengaturan", icon: Settings },
  ] },
];

type NotifItem = { id: string; type: string; title: string; message: string; link: string | null };

function playOrderChime() {
  try {
    const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    const now = ctx.currentTime;
    [587.33, 880].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, now + i * 0.14);
      gain.gain.setValueAtTime(0.001, now + i * 0.14);
      gain.gain.exponentialRampToValueAtTime(0.18, now + i * 0.14 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.14 + 0.28);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + i * 0.14);
      osc.stop(now + i * 0.14 + 0.3);
    });
  } catch { /* abaikan jika audio diblokir browser */ }
}

export function AdminShell({
  user, children,
}: {
  user: { name: string; email: string; role: UserRole }; children: ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [unread, setUnread] = useState(0);
  const [latestAlert, setLatestAlert] = useState<NotifItem | null>(null);
  const [notifPerm, setNotifPerm] = useState<NotificationPermission | "unsupported">("unsupported");
  const [storeMode, setStoreMode] = useState<"AUTO" | "OPEN" | "CLOSED">("AUTO");
  const [togglingStore, setTogglingStore] = useState(false);
  const seenIdsRef = useRef<Set<string> | null>(null);

  useEffect(() => {
    if (typeof window !== "undefined" && "Notification" in window) {
      setNotifPerm(Notification.permission);
    }
    apiFetch<{ storeStatusMode?: "AUTO" | "OPEN" | "CLOSED" }>("/api/v1/settings")
      .then((d) => {
        if (d.storeStatusMode === "OPEN" || d.storeStatusMode === "CLOSED" || d.storeStatusMode === "AUTO") {
          setStoreMode(d.storeStatusMode);
        }
      })
      .catch(() => {});
  }, []);

  const toggleStoreOpen = async () => {
    if (togglingStore) return;
    const nextMode: "OPEN" | "CLOSED" = storeMode === "CLOSED" ? "OPEN" : "CLOSED";
    setTogglingStore(true);
    try {
      await apiFetch("/api/v1/settings", { method: "PATCH", json: { storeStatusMode: nextMode } });
      setStoreMode(nextMode);
      toast(nextMode === "OPEN" ? "Toko sekarang BUKA dan menerima pesanan." : "Toko sekarang TUTUP sementara.", nextMode === "OPEN" ? "success" : "info");
      router.refresh();
    } catch {
      toast("Gagal mengubah status toko.", "error");
    } finally {
      setTogglingStore(false);
    }
  };

  const requestNotifPermission = async () => {
    playOrderChime();
    if (typeof window === "undefined" || !("Notification" in window)) return;
    try {
      const p = await Notification.requestPermission();
      setNotifPerm(p);
      if (p === "granted") toast("Notifikasi browser & suara diaktifkan.", "success");
    } catch { /* abaikan */ }
  };

  const loadUnread = useCallback(async () => {
    try {
      const res = await apiFetch<NotifItem[]>("/api/v1/notifications?unread=1");
      const list = Array.isArray(res) ? res.filter((n) => n.type === "ORDER_NEW") : [];
      setUnread(list.length);

      if (seenIdsRef.current === null) {
        seenIdsRef.current = new Set(list.map((n) => n.id));
        return;
      }

      const fresh = list.filter((n) => !seenIdsRef.current!.has(n.id));
      for (const n of list) seenIdsRef.current.add(n.id);

      if (fresh.length > 0) {
        const newest = fresh[0];
        setLatestAlert(newest);
        playOrderChime();
        toast(`${newest.title}: ${newest.message}`, "info");
        if (typeof window !== "undefined" && "Notification" in window && Notification.permission === "granted") {
          const notif = new Notification(newest.title, { body: newest.message });
          notif.onclick = () => {
            window.focus();
            if (newest.link) router.push(newest.link);
          };
        }
      }
    } catch { /* diamkan */ }
  }, [router]);

  useEffect(() => { void loadUnread(); setOpen(false); }, [pathname, loadUnread]);
  useEffect(() => {
    const t = setInterval(() => void loadUnread(), 10000);
    return () => clearInterval(t);
  }, [loadUnread]);
  useRealtime((evt) => {
    if (evt.type === "order.created") void loadUnread();
  });

  const logout = async () => {
    try { await apiFetch("/api/v1/auth/logout", { method: "POST" }); } catch { /* ignore */ }
    router.push("/admin/login");
    router.refresh();
  };

  const todayLabel = new Intl.DateTimeFormat("id-ID", { timeZone: "Asia/Jakarta", weekday: "long", day: "numeric", month: "long", year: "numeric" }).format(new Date());
  const isActive = (item: NavItem) => item.exact ? pathname === item.href : pathname === item.href || pathname.startsWith(item.href + "/");
  const currentLabel = NAV_GROUPS.flatMap((g) => g.items).find((i) => isActive(i))?.label || "Dashboard";

  const sidebar = (
    <div className="flex h-full flex-col bg-charcoal text-white">
      <div className="flex items-center justify-between px-5 pb-4 pt-5">
        <Link href="/admin" onClick={() => setOpen(false)}><Logo size={38} light /></Link>
        <button type="button" onClick={() => setOpen(false)} className="rounded-full p-1.5 text-white/60 hover:bg-white/10 lg:hidden" aria-label="Tutup menu"><X className="h-4 w-4" /></button>
      </div>
      <p className="px-5 pb-2 text-[10px] font-semibold uppercase tracking-[0.2em] text-white/35">Admin Panel</p>
      <nav className="thin-scroll flex-1 overflow-y-auto px-3 pb-4">
        {NAV_GROUPS.map((group) => (
          <div key={group.title} className="mb-4">
            <p className="px-3 pb-1.5 text-[10px] font-bold uppercase tracking-[0.16em] text-white/30">{group.title}</p>
            <ul className="space-y-0.5">
              {group.items.map((item) => {
                const active = isActive(item);
                return (
                  <li key={item.href}>
                    <Link
                      href={item.href} onClick={() => setOpen(false)}
                      className={cn(
                        "flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-[13.5px] font-medium transition",
                        active ? "bg-maroon text-white shadow-lg shadow-black/20" : "text-white/65 hover:bg-white/[0.06] hover:text-white"
                      )}
                    >
                      <item.icon className={cn("h-4 w-4 shrink-0", active ? "text-orange" : "")} /> {item.label}
                      {item.href === "/admin/notifications" && unread > 0 ? (
                        <span className="ml-auto rounded-full bg-orange px-1.5 py-0.5 text-[10px] font-bold text-white">{unread}</span>
                      ) : null}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>
      <div className="border-t border-white/10 px-4 py-4">
        <Link href="/" target="_blank" className="flex items-center gap-2 rounded-xl px-2 py-2 text-xs text-white/55 transition hover:bg-white/5 hover:text-white">
          <ExternalLink className="h-3.5 w-3.5" /> Lihat Toko Online
        </Link>
        <p className="mt-2 px-2 text-[10px] text-white/25">Dapoer Bu Enong · Admin v1.0</p>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#faf5ee]">
      {/* Sidebar desktop */}
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-64 lg:block">{sidebar}</aside>
      {/* Sidebar mobile */}
      {open ? (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div className="absolute inset-0 bg-black/50" onClick={() => setOpen(false)} />
          <aside className="absolute inset-y-0 left-0 w-72 max-w-[85vw] shadow-2xl">{sidebar}</aside>
        </div>
      ) : null}

      <div className="min-w-0 lg:pl-64">
        <header className="no-print sticky top-0 z-30 border-b border-line bg-paper/95 backdrop-blur">
          <div className="flex items-center gap-3 px-4 py-3 sm:px-6">
            <button type="button" onClick={() => setOpen(true)} className="rounded-xl border border-line bg-white p-2 text-ink lg:hidden" aria-label="Buka menu"><Menu className="h-4 w-4" /></button>
            <div className="min-w-0">
              <p className="truncate font-display text-lg font-black leading-tight text-ink">{currentLabel}</p>
              <p className="hidden text-[11px] text-ink-soft sm:block">{todayLabel}</p>
            </div>
            <div className="ml-auto flex items-center gap-2">
              <button
                type="button"
                onClick={() => void toggleStoreOpen()}
                disabled={togglingStore}
                title="Klik untuk membuka atau menutup toko"
                className={cn(
                  "btn btn-sm !py-1.5 text-[11px] border",
                  storeMode === "CLOSED"
                    ? "border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100"
                    : storeMode === "OPEN"
                      ? "border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
                      : "border-line bg-white text-ink hover:bg-cream"
                )}
              >
                <span className={cn("h-2 w-2 rounded-full", storeMode === "CLOSED" ? "bg-rose-500" : storeMode === "OPEN" ? "bg-emerald-500" : "bg-amber-500")} />
                <span>{storeMode === "CLOSED" ? "Toko Tutup" : storeMode === "OPEN" ? "Toko Buka" : "Status: Otomatis"}</span>
              </button>
              {notifPerm === "default" ? (
                <button type="button" onClick={() => void requestNotifPermission()} className="btn btn-outline btn-sm !py-1.5 text-[11px]">
                  <Bell className="h-3.5 w-3.5 text-orange" /> <span className="hidden sm:inline">Aktifkan Notif</span>
                </button>
              ) : null}
              <Link href="/admin/notifications" className="relative rounded-full border border-line bg-white p-2 text-ink-soft transition hover:bg-cream hover:text-maroon" aria-label="Notifikasi">
                <Bell className="h-4 w-4" />
                {unread > 0 ? <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-orange px-1 text-[9px] font-bold text-white">{unread > 99 ? "99+" : unread}</span> : null}
              </Link>
              <div className="hidden items-center gap-2.5 rounded-full border border-line bg-white py-1 pl-1 pr-3 sm:flex">
                <span className="flex h-8 w-8 items-center justify-center rounded-full bg-maroon text-xs font-bold text-white">{user.name.slice(0, 1).toUpperCase()}</span>
                <span className="leading-tight">
                  <span className="block max-w-[130px] truncate text-xs font-bold text-ink">{user.name}</span>
                  <span className="block text-[10px] text-ink-soft">{ROLE_LABEL[user.role]}</span>
                </span>
              </div>
              <button type="button" onClick={logout} className="rounded-full border border-line bg-white p-2 text-ink-soft transition hover:bg-rose-50 hover:text-rose-600" title="Keluar" aria-label="Keluar">
                <LogOut className="h-4 w-4" />
              </button>
            </div>
          </div>
        </header>
        <main className="min-w-0 p-3.5 sm:p-6 lg:p-7">
          {latestAlert ? (
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-orange/40 bg-orange/10 px-4 py-3 text-sm shadow-sm">
              <div className="flex items-start gap-2.5">
                <Bell className="mt-0.5 h-4 w-4 shrink-0 text-orange-dark" />
                <div>
                  <p className="font-bold text-ink">{latestAlert.title}</p>
                  <p className="text-xs text-ink-soft">{latestAlert.message}</p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                {latestAlert.link ? (
                  <Link href={latestAlert.link} onClick={() => setLatestAlert(null)} className="btn btn-maroon btn-sm">
                    Lihat Pesanan
                  </Link>
                ) : null}
                <button type="button" onClick={() => setLatestAlert(null)} className="rounded-full p-1 text-ink-soft hover:bg-white/70" aria-label="Tutup notifikasi">
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>
          ) : null}
          {children}
        </main>
      </div>
    </div>
  );
}
