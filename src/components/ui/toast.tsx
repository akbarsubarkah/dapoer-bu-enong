"use client";

import { useEffect, useState } from "react";
import { CheckCircle2, Info, XCircle } from "lucide-react";

type ToastType = "success" | "error" | "info";
type ToastItem = { id: number; message: string; type: ToastType };

export function toast(message: string, type: ToastType = "info") {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent("dbe-toast", { detail: { message, type } }));
}

export function Toaster() {
  const [items, setItems] = useState<ToastItem[]>([]);

  useEffect(() => {
    const handler = (e: Event) => {
      const detail = (e as CustomEvent<{ message: string; type: ToastType }>).detail;
      const id = Date.now() + Math.random();
      setItems((prev) => [...prev.slice(-3), { id, message: detail.message, type: detail.type || "info" }]);
      window.setTimeout(() => setItems((prev) => prev.filter((i) => i.id !== id)), 4500);
    };
    window.addEventListener("dbe-toast", handler);
    return () => window.removeEventListener("dbe-toast", handler);
  }, []);

  if (items.length === 0) return null;

  return (
    <div className="no-print pointer-events-none fixed bottom-5 right-4 z-[120] flex w-[min(92vw,360px)] flex-col gap-2">
      {items.map((item) => (
        <div
          key={item.id}
          className={`animate-pop-in pointer-events-auto flex items-start gap-2.5 rounded-2xl border px-4 py-3 text-sm shadow-xl backdrop-blur ${
            item.type === "success"
              ? "border-emerald-200 bg-emerald-50/95 text-emerald-900"
              : item.type === "error"
                ? "border-rose-200 bg-rose-50/95 text-rose-900"
                : "border-line bg-white/95 text-ink"
          }`}
          role="status"
        >
          {item.type === "success" ? <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" /> : item.type === "error" ? <XCircle className="mt-0.5 h-4 w-4 shrink-0" /> : <Info className="mt-0.5 h-4 w-4 shrink-0" />}
          <span className="leading-snug">{item.message}</span>
        </div>
      ))}
    </div>
  );
}
