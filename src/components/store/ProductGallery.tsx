"use client";

import { useState } from "react";

export function ProductGallery({ images, name }: { images: { id: string; url: string; alt?: string | null }[]; name: string }) {
  const list = images.length > 0 ? images : [];
  const [active, setActive] = useState(0);
  const current = list[Math.min(active, Math.max(0, list.length - 1))];

  if (!current) {
    return (
      <div className="flex aspect-square w-full items-center justify-center rounded-[1.75rem] border border-line bg-cream text-6xl">🍲</div>
    );
  }

  return (
    <div className="space-y-3">
      <div className="relative aspect-square w-full overflow-hidden rounded-[1.75rem] border border-line bg-cream shadow-sm">
        { }
        <img src={current.url} alt={current.alt || name} className="h-full w-full object-cover" />
      </div>
      {list.length > 1 ? (
        <div className="flex gap-2 overflow-x-auto pb-1">
          {list.map((img, idx) => (
            <button
              key={img.id} type="button" onClick={() => setActive(idx)}
              className={`relative h-18 w-18 shrink-0 overflow-hidden rounded-xl border-2 transition ${idx === active ? "border-orange" : "border-line opacity-70 hover:opacity-100"}`}
              style={{ height: "4.5rem", width: "4.5rem" }}
              aria-label={`Foto ${idx + 1}`}
            >
              { }
              <img src={img.url} alt={img.alt || name} className="h-full w-full object-cover" />
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
