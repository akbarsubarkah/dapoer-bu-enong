"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Search } from "lucide-react";

export function TrackLookupForm({ defaultOrderNumber = "", defaultToken = "" }: { defaultOrderNumber?: string; defaultToken?: string }) {
  const router = useRouter();
  const [orderNumber, setOrderNumber] = useState(defaultOrderNumber);
  const [token, setToken] = useState(defaultToken);

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        const num = orderNumber.trim().toUpperCase();
        if (!num) return;
        const qs = token.trim() ? `?token=${encodeURIComponent(token.trim())}` : "";
        router.push(`/track/${encodeURIComponent(num)}${qs}`);
      }}
      className="space-y-3"
    >
      <div>
        <label className="label" htmlFor="track-number">Nomor pesanan</label>
        <input id="track-number" value={orderNumber} onChange={(e) => setOrderNumber(e.target.value)} className="field uppercase" placeholder="DBE-20261216-0001" />
      </div>
      <div>
        <label className="label" htmlFor="track-token">Token pelacakan</label>
        <input id="track-token" value={token} onChange={(e) => setToken(e.target.value)} className="field font-mono text-xs" placeholder="Token dari link WhatsApp / struk pesanan" />
        <p className="mt-1.5 text-[11px] leading-relaxed text-ink-soft">Token aman dikirim bersama link pelacakan setelah Anda memesan. Simpan token ini untuk membuka kembali halaman pelacakan.</p>
      </div>
      <button type="submit" className="btn btn-maroon w-full"><Search className="h-4 w-4" /> Lacak Pesanan</button>
    </form>
  );
}
