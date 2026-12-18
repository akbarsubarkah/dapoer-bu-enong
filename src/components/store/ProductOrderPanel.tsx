"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { MessageCircle, Minus, Plus, ShoppingBag, Zap } from "lucide-react";
import { useCart } from "./CartContext";
import { toast } from "@/components/ui/toast";
import { formatRupiah, waLink } from "@/lib/format";
import { cn } from "@/lib/cn";

type Variant = { id: string; name: string; priceDelta: number; price: number; isDefault: boolean };

export function ProductOrderPanel({
  product,
  whatsappNumber,
}: {
  product: {
    id: string; slug: string; name: string; imageUrl: string | null; unit: string;
    effectivePrice: number; variants: Variant[]; inStock: boolean; stockQty: number; trackStock: boolean;
  };
  whatsappNumber?: string;
}) {
  const router = useRouter();
  const { addItem } = useCart();
  const hasMultipleVariants = product.variants.length > 1;
  const defaultVariant = product.variants.find((v) => v.isDefault) || product.variants[0] || null;
  const [variantId, setVariantId] = useState<string | null>(hasMultipleVariants ? null : (defaultVariant?.id ?? null));
  const [variantError, setVariantError] = useState(false);
  const [qty, setQty] = useState(1);
  const [notes, setNotes] = useState("");

  const variant = useMemo(() => product.variants.find((v) => v.id === variantId) || null, [product.variants, variantId]);
  const unitPrice = variant?.price ?? product.effectivePrice;
  const total = unitPrice * qty;

  const ensureVariant = () => {
    if (hasMultipleVariants && !variant) {
      setVariantError(true);
      toast("Pilih varian terlebih dahulu.", "error");
      return false;
    }
    return true;
  };

  const buildItem = () => ({
    productId: product.id, slug: product.slug, name: product.name, image: product.imageUrl,
    unitPrice, variantId: variant?.id ?? null, variantName: variant?.name ?? null, notes: notes.trim() || undefined, quantity: qty,
  });

  const add = () => {
    if (!product.inStock || !ensureVariant()) return;
    addItem(buildItem());
    toast(`${qty}× ${product.name} ditambahkan ke keranjang`, "success");
  };

  const buyNow = () => {
    if (!product.inStock || !ensureVariant()) return;
    addItem(buildItem());
    router.push("/checkout");
  };

  return (
    <div className="space-y-4">
      {product.variants.length > 0 ? (
        <div>
          <p className="label">Pilih varian {hasMultipleVariants ? <span className="text-maroon">*</span> : null}</p>
          <div className="flex flex-wrap gap-2">
            {product.variants.map((v) => (
              <button
                key={v.id} type="button" onClick={() => { setVariantId(v.id); setVariantError(false); }}
                className={cn(
                  "rounded-xl border px-3.5 py-2 text-left text-sm transition",
                  variantId === v.id ? "border-maroon bg-maroon/5 text-maroon shadow-sm" : variantError ? "border-rose-300 bg-rose-50/40 text-ink hover:border-maroon" : "border-line bg-white text-ink hover:border-orange/50"
                )}
              >
                <span className="block font-semibold">{v.name}</span>
                <span className="text-[11px] text-ink-soft">{formatRupiah(v.price)}</span>
              </button>
            ))}
          </div>
          {variantError ? <p className="mt-1.5 text-xs font-medium text-rose-600">Silakan pilih salah satu varian terlebih dahulu.</p> : null}
        </div>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-[auto_1fr]">
        <div>
          <p className="label">Jumlah</p>
          <div className="inline-flex items-center rounded-full border border-line bg-white p-1">
            <button type="button" onClick={() => setQty((q) => Math.max(1, q - 1))} className="flex h-9 w-9 items-center justify-center rounded-full text-maroon transition hover:bg-cream" aria-label="Kurangi jumlah">
              <Minus className="h-3.5 w-3.5" />
            </button>
            <span className="w-10 text-center font-display text-lg font-black text-ink">{qty}</span>
            <button type="button" onClick={() => setQty((q) => Math.min(50, q + 1))} className="flex h-9 w-9 items-center justify-center rounded-full text-maroon transition hover:bg-cream" aria-label="Tambah jumlah">
              <Plus className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
        <div>
          <label className="label" htmlFor="order-notes">Catatan pesanan <span className="font-normal text-ink-soft/70">(opsional)</span></label>
          <input
            id="order-notes" value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={200}
            placeholder="Contoh: sambal dipisah, tanpa bawang..." className="field"
          />
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-cream px-4 py-3">
        <div>
          <p className="text-[11px] uppercase tracking-wide text-ink-soft">Total</p>
          <p className="font-display text-2xl font-black text-maroon">{formatRupiah(total)}</p>
        </div>
        <p className="text-xs text-ink-soft">{qty} × {formatRupiah(unitPrice)} / {product.unit}</p>
      </div>

      <div className="flex flex-col gap-2 sm:flex-row">
        <button type="button" onClick={add} disabled={!product.inStock} className="btn btn-maroon btn-lg flex-1">
          <ShoppingBag className="h-4 w-4" /> {product.inStock ? "Tambah ke Keranjang" : "Stok Habis"}
        </button>
        <div className="flex flex-1 items-center gap-2">
          <button type="button" onClick={buyNow} disabled={!product.inStock} className="btn btn-orange btn-lg flex-1">
            <Zap className="h-4 w-4" /> Beli Sekarang
          </button>
          {whatsappNumber ? (
            <a
              href={waLink(whatsappNumber, `Halo Dapoer Bu Enong, saya mau bertanya/memesan ${product.name}.`)}
              target="_blank"
              rel="noopener noreferrer"
              aria-label="Chat WA"
              title="Tanya via WhatsApp"
              className="inline-flex h-12 shrink-0 items-center justify-center gap-1.5 rounded-full bg-[#25D366] px-4 text-sm font-bold text-white shadow-md transition hover:scale-105 hover:bg-[#1fb457]"
            >
              <MessageCircle className="h-4 w-4" />
              <span>WA</span>
            </a>
          ) : null}
        </div>
      </div>
    </div>
  );
}
