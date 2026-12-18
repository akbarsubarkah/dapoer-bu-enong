"use client";

import { useState } from "react";
import { Plus } from "lucide-react";
import { useCart } from "./CartContext";
import { Modal } from "@/components/ui/Modal";
import { toast } from "@/components/ui/toast";
import { formatRupiah } from "@/lib/format";
import { cn } from "@/lib/cn";

type VariantOpt = { id: string; name: string; price: number };

export function AddToCartButton({
  product, variant = "compact", label = "Tambah",
}: {
  product: {
    id: string; slug: string; name: string; imageUrl: string | null;
    effectivePrice: number; inStock: boolean;
    defaultVariant?: VariantOpt | null;
    variants?: VariantOpt[];
  };
  variant?: "compact" | "full"; label?: string;
}) {
  const { addItem } = useCart();
  const [justAdded, setJustAdded] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const variants = product.variants && product.variants.length > 0 ? product.variants : product.defaultVariant ? [product.defaultVariant] : [];
  const hasMultiple = variants.length > 1;
  const singleVariant = variants[0] ?? null;
  const price = singleVariant?.price ?? product.effectivePrice;

  if (!product.inStock) {
    return <span className="badge border-stone-200 bg-stone-100 text-stone-500">Habis</span>;
  }

  const commitAdd = (chosen: VariantOpt | null) => {
    const unitPrice = chosen?.price ?? product.effectivePrice;
    addItem({
      productId: product.id, slug: product.slug, name: product.name, image: product.imageUrl,
      unitPrice, variantId: chosen?.id ?? null, variantName: chosen?.name ?? null, quantity: 1,
    });
    setJustAdded(true);
    window.setTimeout(() => setJustAdded(false), 1200);
    toast(`${product.name}${chosen ? ` (${chosen.name})` : ""} ditambahkan ke keranjang`, "success");
  };

  const handleAdd = () => {
    if (hasMultiple) {
      setSelectedId(null);
      setPickerOpen(true);
      return;
    }
    commitAdd(singleVariant);
  };

  const confirmVariant = () => {
    const chosen = variants.find((v) => v.id === selectedId) || null;
    if (!chosen) {
      toast("Pilih varian terlebih dahulu.", "error");
      return;
    }
    commitAdd(chosen);
    setPickerOpen(false);
  };

  return (
    <>
      {variant === "full" ? (
        <button type="button" onClick={handleAdd} className="btn btn-maroon btn-lg w-full sm:w-auto">
          <Plus className="h-4 w-4" /> {justAdded ? "Ditambahkan!" : `${label} · ${formatRupiah(price)}`}
        </button>
      ) : (
        <button
          type="button" onClick={handleAdd}
          className="btn btn-maroon btn-sm w-full !rounded-lg !px-2.5 !py-1.5 sm:w-auto"
          aria-label={`Tambah ${product.name} ke keranjang`}
        >
          <Plus className="h-3.5 w-3.5" /> {justAdded ? "✓" : "Tambah"}
        </button>
      )}

      {hasMultiple ? (
        <Modal
          open={pickerOpen}
          onClose={() => setPickerOpen(false)}
          title={`Pilih Varian — ${product.name}`}
          size="sm"
          footer={
            <>
              <button type="button" className="btn btn-outline btn-sm" onClick={() => setPickerOpen(false)}>Batal</button>
              <button type="button" className="btn btn-maroon btn-sm" onClick={confirmVariant} disabled={!selectedId}>
                <Plus className="h-3.5 w-3.5" /> Tambah ke Keranjang
              </button>
            </>
          }
        >
          <p className="mb-3 text-xs text-ink-soft">Silakan pilih salah satu varian sebelum menambahkan ke keranjang:</p>
          <div className="grid gap-2">
            {variants.map((v) => (
              <button
                key={v.id}
                type="button"
                onClick={() => setSelectedId(v.id)}
                className={cn(
                  "flex items-center justify-between rounded-xl border px-3.5 py-2.5 text-left text-sm transition",
                  selectedId === v.id ? "border-maroon bg-maroon/5 text-maroon shadow-sm" : "border-line bg-white text-ink hover:border-orange/50"
                )}
              >
                <span className="font-semibold">{v.name}</span>
                <span className="font-bold text-maroon">{formatRupiah(v.price)}</span>
              </button>
            ))}
          </div>
        </Modal>
      ) : null}
    </>
  );
}
