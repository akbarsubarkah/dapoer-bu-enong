"use client";

import { useEffect, useMemo, useState } from "react";
import { Code2, Download, Lock, Search } from "lucide-react";
import { Badge } from "@/components/ui/primitives";
import { TableSkeleton } from "./shared";
import { cn } from "@/lib/cn";

type Operation = { summary?: string; tags?: string[]; security?: unknown[]; description?: string };
type Spec = {
  openapi: string; info: { title: string; version: string; description?: string };
  servers?: { url: string; description?: string }[];
  paths: Record<string, Record<string, Operation>>;
  tags?: { name: string; description?: string }[];
};

const METHODS = ["get", "post", "put", "patch", "delete"] as const;
const METHOD_STYLE: Record<string, { label: string; cls: string }> = {
  get: { label: "GET", cls: "bg-emerald-100 text-emerald-800" },
  post: { label: "POST", cls: "bg-blue-100 text-blue-800" },
  put: { label: "PUT", cls: "bg-amber-100 text-amber-800" },
  patch: { label: "PATCH", cls: "bg-orange-100 text-orange-800" },
  delete: { label: "DELETE", cls: "bg-rose-100 text-rose-700" },
};

export function ApiDocsView() {
  const [spec, setSpec] = useState<Spec | null>(null);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [tag, setTag] = useState("");

  useEffect(() => {
    fetch("/api/v1/openapi")
      .then(async (r) => { if (!r.ok) throw new Error("Gagal memuat spesifikasi OpenAPI."); return (await r.json()) as Spec; })
      .then((d) => setSpec(d))
      .catch((e: unknown) => setError(e instanceof Error ? e.message : "Gagal memuat spesifikasi."));
  }, []);

  const endpoints = useMemo(() => {
    if (!spec) return [] as { method: string; path: string; summary: string; tag: string; isPublic: boolean }[];
    const out: { method: string; path: string; summary: string; tag: string; isPublic: boolean }[] = [];
    for (const [path, ops] of Object.entries(spec.paths)) {
      for (const method of METHODS) {
        const op = ops[method];
        if (!op) continue;
        out.push({
          method, path, summary: op.summary || "", tag: (op.tags && op.tags[0]) || "Lainnya",
          isPublic: !op.security || op.security.length === 0 || path.startsWith("/public") || path === "/openapi",
        });
      }
    }
    return out;
  }, [spec]);

  const tags = useMemo(() => Array.from(new Set(endpoints.map((e) => e.tag))), [endpoints]);
  const filtered = useMemo(() => endpoints.filter((e) => {
    if (tag && e.tag !== tag) return false;
    if (search.trim()) {
      const q = search.toLowerCase();
      if (!e.path.toLowerCase().includes(q) && !e.summary.toLowerCase().includes(q) && !e.tag.toLowerCase().includes(q)) return false;
    }
    return true;
  }), [endpoints, tag, search]);

  const grouped = useMemo(() => {
    const m = new Map<string, typeof filtered>();
    for (const e of filtered) { m.set(e.tag, [...(m.get(e.tag) || []), e]); }
    return Array.from(m.entries());
  }, [filtered]);

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-black text-ink">API Documentation</h1>
          <p className="mt-0.5 text-sm text-ink-soft">REST API <code className="rounded bg-cream px-1.5 py-0.5 text-[12px]">/api/v1</code> — autentikasi cookie sesi HttpOnly, respons JSON konsisten, validasi Zod.</p>
        </div>
        <div className="flex gap-2">
          <a href="/api/v1/openapi" target="_blank" rel="noopener noreferrer" className="btn btn-outline btn-sm"><Code2 className="h-3.5 w-3.5" /> OpenAPI JSON</a>
          <a href="/api/v1/openapi" download="dapoer-bu-enong-openapi.json" className="btn btn-maroon btn-sm"><Download className="h-3.5 w-3.5" /> Unduh Spesifikasi</a>
        </div>
      </div>

      {error ? <div className="mt-5 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</div> : !spec ? (
        <div className="mt-5"><TableSkeleton rows={6} /></div>
      ) : (
        <>
          <div className="mt-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <div className="card p-4"><p className="text-[11px] font-semibold uppercase tracking-wide text-ink-soft">Versi API</p><p className="mt-1 font-display text-xl font-black text-maroon">OpenAPI {spec.openapi} · v{spec.info.version}</p></div>
            <div className="card p-4"><p className="text-[11px] font-semibold uppercase tracking-wide text-ink-soft">Total Endpoint</p><p className="mt-1 font-display text-xl font-black text-ink">{endpoints.length}</p></div>
            <div className="card p-4"><p className="text-[11px] font-semibold uppercase tracking-wide text-ink-soft">Kelompok</p><p className="mt-1 font-display text-xl font-black text-ink">{tags.length} tag</p></div>
            <div className="card p-4"><p className="text-[11px] font-semibold uppercase tracking-wide text-ink-soft">Base URL</p><p className="mt-1 font-mono text-sm font-bold text-ink">{spec.servers?.[0]?.url || "/api/v1"}</p></div>
          </div>

          <div className="card mt-4 p-4">
            <div className="grid gap-2.5 md:grid-cols-[1fr_240px]">
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink-soft" />
                <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Cari endpoint, mis. orders, payments, tracking..." className="field !py-2 !pl-9 text-[13px]" />
              </div>
              <select value={tag} onChange={(e) => setTag(e.target.value)} className="field !py-2 text-[13px]">
                <option value="">Semua Tag</option>
                {tags.map((t) => <option key={t} value={t}>{t}</option>)}
              </select>
            </div>
            <p className="mt-2 text-[11px] text-ink-soft">{filtered.length} endpoint ditampilkan. Endpoint publik ditandai <Badge tone="green">Public</Badge>; lainnya membutuhkan sesi &amp; hak akses sesuai peran.</p>
          </div>

          <div className="mt-5 space-y-5">
            {grouped.length === 0 ? <div className="card p-8 text-center text-sm text-ink-soft">Tidak ada endpoint yang cocok dengan pencarian.</div> : grouped.map(([tagName, list]) => (
              <section key={tagName} className="card overflow-hidden">
                <div className="flex items-center justify-between border-b border-line bg-cream/40 px-5 py-3">
                  <h2 className="font-display text-lg font-black text-ink">{tagName}</h2>
                  <span className="badge border-line bg-white text-ink-soft">{list.length} endpoint</span>
                </div>
                <ul className="divide-y divide-line">
                  {list.map((e) => (
                    <li key={`${e.method}-${e.path}`} className="flex flex-col gap-1.5 px-5 py-3 sm:flex-row sm:items-center sm:gap-3">
                      <span className={cn("inline-flex w-16 shrink-0 justify-center rounded-lg py-1 font-mono text-[10.5px] font-black tracking-wide", METHOD_STYLE[e.method]?.cls || "bg-stone-100 text-stone-700")}>{METHOD_STYLE[e.method]?.label || e.method.toUpperCase()}</span>
                      <code className="shrink-0 font-mono text-[12.5px] font-semibold text-maroon">/api/v1{e.path}</code>
                      <span className="min-w-0 flex-1 text-[12.5px] text-ink-soft">{e.summary}</span>
                      <span className="flex shrink-0 items-center gap-1.5 text-[10.5px]">
                        {e.isPublic ? <Badge tone="green">Public</Badge> : <span className="inline-flex items-center gap-1 rounded-full bg-stone-100 px-2 py-0.5 font-semibold text-stone-600"><Lock className="h-2.5 w-2.5" /> Auth</span>}
                      </span>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>

          <div className="mt-6 rounded-2xl border border-line bg-white p-5 text-xs leading-relaxed text-ink-soft">
            <p className="font-display text-base font-black text-ink">Format respons konsisten</p>
            <pre className="mt-2 overflow-x-auto rounded-xl bg-[#1d1719] p-4 text-[11.5px] text-emerald-200">{`// Sukses
{ "success": true, "data": { ... }, "meta": { "page": 1, "limit": 15, "total": 42, "totalPages": 3 } }

// Gagal
{ "success": false, "error": { "message": "Pesan kesalahan", "code": "KODE_ERROR", "details": [...] } }`}</pre>
            <p className="mt-3">Autentikasi: <code className="rounded bg-cream px-1.5 py-0.5">POST /api/v1/auth/login</code> mengatur cookie <code className="rounded bg-cream px-1.5 py-0.5">dbe_session</code> (HttpOnly, SameSite=Lax). Endpoint tulis memerlukan header <code className="rounded bg-cream px-1.5 py-0.5">Origin</code> yang sama (CSRF) dan mendukung <code className="rounded bg-cream px-1.5 py-0.5">Idempotency-Key</code> untuk pembuatan pesanan &amp; transaksi POS.</p>
          </div>
        </>
      )}
    </div>
  );
}
