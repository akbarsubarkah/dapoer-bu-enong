"use client";

import { Printer } from "lucide-react";

export function PrintButton({ label = "Cetak / Simpan PDF" }: { label?: string }) {
  return (
    <button type="button" onClick={() => window.print()} className="btn btn-maroon btn-sm">
      <Printer className="h-3.5 w-3.5" /> {label}
    </button>
  );
}
