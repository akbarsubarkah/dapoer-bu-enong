"use client";

import Link from "next/link";
import { ArrowRight, Minus, Plus, ShoppingBag, Trash2 } from "lucide-react";
import { useCart } from "./CartContext";
import { formatRupiah } from "@/lib/format";

export function CartView() {
  const { ready, items, subtotal, updateQty, removeItem } = useCart();

  if (!ready) {
    return (
      <div className="wrap py-8">
        <div className="skeleton h-9 w-56" />
        <div className="mt-6 grid gap-5 lg:grid-cols-[1fr_360px]">
          <div className="space-y-3">{[0, 1, 2].map((i) => <div key={i} className="skeleton h-24" />)}</div>
          <div className="skeleton h-64" />
        </div>
      </div>
    );
  }

  if (items.length === 0) {
    return (
      <div className="wrap py-16">
        <div className="mx-auto max-w-md rounded-[2rem] border border-dashed border-line bg-white px-6 py-12 text-center">
          <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-cream text-maroon"><ShoppingBag className="h-7 w-7" /></div>
          <h1 className="mt-4 font-display text-2xl font-black text-ink">Keranjang masih kosong</h1>
          <p className="mt-2 text-sm text-ink-soft">Yuk pilih makanan favorit Anda — ayam goreng hangat dan nasi uduk gurih menanti di menu kami.</p>
          <Link href="/menu" className="btn btn-maroon mt-5">Jelajahi Menu <ArrowRight className="h-4 w-4" /></Link>
        </div>
      </div>
    );
  }

  const estimate = subtotal;

  return (
    <div className="wrap py-8">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="eyebrow text-orange">Keranjang</p>
          <h1 className="mt-1 font-display text-3xl font-black text-ink sm:text-4xl">Keranjang Belanja</h1>
        </div>
        <Link href="/menu" className="btn btn-outline btn-sm">Lanjut Belanja</Link>
      </div>

      <div className="mt-6 grid gap-5 lg:grid-cols-[1fr_360px]">
        <div className="space-y-3">
          {items.map((item) => (
            <div key={item.key} className="card flex gap-3.5 p-3.5">
              <div className="h-20 w-20 shrink-0 overflow-hidden rounded-xl bg-cream">
                {item.image ? (
                   
                  <img src={item.image} alt={item.name} className="h-full w-full object-cover" />
                ) : <div className="flex h-full w-full items-center justify-center text-2xl">🍲</div>}
              </div>
              <div className="flex min-w-0 flex-1 flex-col">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <Link href={`/menu/${item.slug}`} className="line-clamp-1 font-bold text-ink hover:text-maroon">{item.name}</Link>
                    {item.variantName ? <p className="text-xs text-ink-soft">Varian: {item.variantName}</p> : null}
                    {item.notes ? <p className="mt-0.5 line-clamp-1 text-xs text-orange-dark">Catatan: {item.notes}</p> : null}
                    <p className="mt-1 text-sm font-semibold text-maroon">{formatRupiah(item.unitPrice)}</p>
                  </div>
                  <button type="button" onClick={() => removeItem(item.key)} className="rounded-full p-1.5 text-ink-soft transition hover:bg-rose-50 hover:text-rose-600" aria-label={`Hapus ${item.name}`}>
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
                <div className="mt-auto flex items-center justify-between pt-2">
                  <div className="inline-flex items-center rounded-full border border-line bg-white p-0.5">
                    <button type="button" onClick={() => updateQty(item.key, item.quantity - 1)} disabled={item.quantity <= 1} className="flex h-7 w-7 items-center justify-center rounded-full text-maroon transition hover:bg-cream disabled:opacity-40" aria-label="Kurangi">
                      <Minus className="h-3 w-3" />
                    </button>
                    <span className="w-8 text-center text-sm font-bold">{item.quantity}</span>
                    <button type="button" onClick={() => updateQty(item.key, item.quantity + 1)} className="flex h-7 w-7 items-center justify-center rounded-full text-maroon transition hover:bg-cream" aria-label="Tambah">
                      <Plus className="h-3 w-3" />
                    </button>
                  </div>
                  <p className="font-display text-base font-black text-ink">{formatRupiah(item.unitPrice * item.quantity)}</p>
                </div>
              </div>
            </div>
          ))}
        </div>

        <aside className="h-fit space-y-4 lg:sticky lg:top-28">
          <div className="card p-5">
            <h2 className="font-display text-lg font-black text-ink">Ringkasan Pesanan</h2>
            <dl className="mt-4 space-y-2 border-t border-line pt-4 text-sm">
              <div className="flex justify-between text-ink-soft"><dt>Subtotal ({items.reduce((a, i) => a + i.quantity, 0)} item)</dt><dd className="font-semibold text-ink">{formatRupiah(subtotal)}</dd></div>
              <div className="flex items-end justify-between border-t border-line pt-3">
                <dt className="font-semibold text-ink">Estimasi Total</dt>
                <dd className="font-display text-2xl font-black text-maroon">{formatRupiah(estimate)}</dd>
              </div>
            </dl>

            <Link href="/checkout" className="btn btn-maroon btn-lg mt-5 w-full">Lanjut ke Checkout <ArrowRight className="h-4 w-4" /></Link>
            <p className="mt-2.5 text-center text-[11px] leading-relaxed text-ink-soft">Anda bisa checkout sebagai tamu tanpa membuat akun.</p>
          </div>
          <div className="rounded-2xl border border-dashed border-orange/40 bg-orange/5 px-4 py-3 text-xs leading-relaxed text-ink-soft">
            <strong className="text-orange-dark">Punya catatan khusus?</strong> Tulis catatan per item saat menambahkannya ke keranjang, atau tambahkan catatan pesanan di halaman checkout.
          </div>
        </aside>
      </div>
    </div>
  );
}
