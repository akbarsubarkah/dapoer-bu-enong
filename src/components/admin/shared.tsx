"use client";

import { ChevronLeft, ChevronRight, RefreshCw, TriangleAlert } from "lucide-react";

export function Pagination({ page, totalPages, total, onChange }: { page: number; totalPages: number; total?: number; onChange: (page: number) => void }) {
  if (totalPages <= 1) return null;
  const pages: number[] = [];
  const start = Math.max(1, page - 2);
  const end = Math.min(totalPages, page + 2);
  for (let p = start; p <= end; p++) pages.push(p);
  return (
    <div className="mt-4 flex flex-wrap items-center justify-between gap-3 text-xs text-ink-soft">
      <span>{total !== undefined ? `Total ${total} data · ` : ""}Halaman {page} dari {totalPages}</span>
      <div className="flex items-center gap-1">
        <button type="button" onClick={() => onChange(Math.max(1, page - 1))} disabled={page <= 1} className="flex h-8 w-8 items-center justify-center rounded-full border border-line bg-white text-ink transition hover:bg-cream disabled:opacity-40" aria-label="Sebelumnya"><ChevronLeft className="h-4 w-4" /></button>
        {pages.map((p) => (
          <button key={p} type="button" onClick={() => onChange(p)} className={`h-8 min-w-8 rounded-full px-2 text-xs font-semibold transition ${p === page ? "bg-maroon text-white" : "border border-line bg-white text-ink hover:bg-cream"}`}>{p}</button>
        ))}
        <button type="button" onClick={() => onChange(Math.min(totalPages, page + 1))} disabled={page >= totalPages} className="flex h-8 w-8 items-center justify-center rounded-full border border-line bg-white text-ink transition hover:bg-cream disabled:opacity-40" aria-label="Berikutnya"><ChevronRight className="h-4 w-4" /></button>
      </div>
    </div>
  );
}

export function TableSkeleton({ rows = 5 }: { rows?: number }) {
  return (
    <div className="space-y-2.5">
      {Array.from({ length: rows }).map((_, i) => <div key={i} className="skeleton h-14 w-full" />)}
    </div>
  );
}

export function ErrorPanel({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="flex flex-col items-center gap-3 rounded-2xl border border-rose-200 bg-rose-50 px-5 py-8 text-center">
      <TriangleAlert className="h-6 w-6 text-rose-500" />
      <p className="text-sm font-semibold text-rose-800">{message}</p>
      {onRetry ? <button type="button" onClick={onRetry} className="btn btn-outline btn-sm"><RefreshCw className="h-3.5 w-3.5" /> Coba Lagi</button> : null}
    </div>
  );
}
