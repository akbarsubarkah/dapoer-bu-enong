"use client";

import Link from "next/link";
import { MapPin, Search, ShoppingBag } from "lucide-react";
import { Logo } from "@/components/ui/Logo";
import { useCart } from "./CartContext";

export function StoreHeader({
  settings,
}: {
  settings: { address: string; isOpenNow: boolean; hoursOpen: string; hoursClose: string };
  categories: { id: string; name: string; slug: string }[];
}) {
  const { count, ready } = useCart();

  return (
    <header className="no-print sticky top-0 z-40 border-b border-line/70 bg-paper/95 backdrop-blur">
      <div className="wrap flex items-center gap-3 py-3">
        <Link href="/" aria-label="Dapoer Bu Enong — Beranda" className="shrink-0">
          <Logo size={42} />
        </Link>
        <form action="/menu" className="relative ml-2 hidden max-w-md flex-1 md:block">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-soft" />
          <input name="search" className="field !rounded-full !bg-cream/70 !pl-10" placeholder="Cari makanan atau cemilan..." aria-label="Cari menu" />
        </form>
        <div className="ml-auto flex items-center gap-1.5">
          <Link href="/menu" className="rounded-full border border-line bg-white p-2.5 text-ink-soft transition hover:bg-cream hover:text-maroon md:hidden" aria-label="Cari menu">
            <Search className="h-4.5 w-4.5" />
          </Link>
          <Link href="/track" className="btn btn-ghost btn-sm" title="Lacak pesanan">
            <Search className="hidden h-4 w-4 sm:block" /> Lacak
          </Link>
          <Link href="/cart" className="relative ml-1 rounded-full border border-line bg-white p-2.5 text-maroon transition hover:bg-cream" aria-label="Keranjang belanja">
            <ShoppingBag className="h-4.5 w-4.5" />
            {ready && count > 0 ? (
              <span className="absolute -right-1 -top-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-orange px-1 text-[10px] font-bold text-white">
                {count > 99 ? "99+" : count}
              </span>
            ) : null}
          </Link>
        </div>
      </div>
      {!settings.isOpenNow ? (
        <div className="border-t border-rose-200 bg-rose-50 px-4 py-1.5 text-center text-xs font-semibold text-rose-700">
          Toko sedang tutup sementara · Jam buka {settings.hoursOpen}–{settings.hoursClose} WIB
        </div>
      ) : null}
      <div className="hidden border-t border-line/60 bg-cream/60 md:block">
        <div className="wrap thin-scroll flex items-center gap-4 overflow-x-auto py-2 text-[12.5px]">
          <span className="flex items-center gap-1.5 whitespace-nowrap text-ink-soft">
            <MapPin className="h-3.5 w-3.5 text-orange" /> {settings.address}
          </span>
          <nav className="ml-auto flex items-center gap-5 whitespace-nowrap font-semibold text-ink">
            <Link href="/" className="link-underline">Beranda</Link>
            <Link href="/menu" className="link-underline">Menu</Link>
            <Link href="/#tentang" className="link-underline">Tentang Kami</Link>
            <Link href="/menu" className="btn btn-maroon btn-sm hidden sm:inline-flex">Pesan Sekarang</Link>
          </nav>
        </div>
      </div>
    </header>
  );
}
