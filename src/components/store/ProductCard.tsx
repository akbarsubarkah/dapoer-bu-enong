import Link from "next/link";
import { Flame, Star } from "lucide-react";
import type { CatalogProduct } from "@/lib/catalog";
import { formatRupiah } from "@/lib/format";
import { AddToCartButton } from "./AddToCartButton";

export function ProductCard({ product, eager = false }: { product: CatalogProduct; eager?: boolean }) {
  const defaultVariant = product.variants.find((v) => v.isDefault) || product.variants[0] || null;
  const price = defaultVariant?.price ?? product.effectivePrice;
  const strike = product.isPromo ? product.priceSell : null;
  return (
    <article className="group flex flex-col overflow-hidden rounded-2xl border border-line bg-white shadow-sm transition hover:-translate-y-0.5 hover:shadow-lg hover:shadow-maroon/5">
      <Link href={`/menu/${product.slug}`} className="relative block aspect-[4/3] overflow-hidden bg-cream">
        {product.imageUrl ? (
           
          <img src={product.imageUrl} alt={product.name} loading={eager ? "eager" : "lazy"} className="h-full w-full object-cover transition duration-500 group-hover:scale-105" />
        ) : (
          <div className="flex h-full w-full items-center justify-center text-4xl">🍲</div>
        )}
        {!product.inStock ? (
          <span className="absolute inset-0 flex items-center justify-center bg-black/45 text-sm font-bold text-white">Stok Habis</span>
        ) : null}
      </Link>
      <div className="flex flex-1 flex-col p-3 sm:p-3.5">
        <Link href={`/menu/${product.slug}`} className="line-clamp-1 text-sm font-bold text-ink transition group-hover:text-maroon sm:text-base">{product.name}</Link>
        <p className="mt-0.5 line-clamp-2 text-[11.5px] leading-relaxed text-ink-soft sm:text-xs">{product.description}</p>
        <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-ink-soft">
          <span className="inline-flex items-center gap-0.5 font-semibold text-amber-600"><Star className="h-3 w-3 fill-amber-400 text-amber-400" /> {product.ratingAvg > 0 ? product.ratingAvg.toFixed(1) : "Baru"}</span>
          {product.soldCount > 0 ? <span className="inline-flex items-center gap-0.5"><Flame className="h-3 w-3 text-orange" /> {product.soldCount} terjual</span> : null}
        </div>
        <div className="mt-auto flex flex-col gap-2 pt-3 sm:flex-row sm:items-end sm:justify-between">
          <div className="min-w-0">
            <div className="flex flex-wrap items-baseline gap-x-1.5">
              <span className="whitespace-nowrap font-display text-base font-black text-maroon sm:text-lg">{formatRupiah(price)}</span>
              {strike ? <span className="whitespace-nowrap text-[11px] text-ink-soft line-through">{formatRupiah(strike)}</span> : null}
            </div>
            <span className="block text-[10px] text-ink-soft">per {product.unit}</span>
          </div>
          <AddToCartButton product={{ id: product.id, slug: product.slug, name: product.name, imageUrl: product.imageUrl, effectivePrice: product.effectivePrice, inStock: product.inStock, defaultVariant: defaultVariant ? { id: defaultVariant.id, name: defaultVariant.name, price: defaultVariant.price } : null, variants: product.variants.map((v) => ({ id: v.id, name: v.name, price: v.price })) }} />
        </div>
      </div>
    </article>
  );
}
