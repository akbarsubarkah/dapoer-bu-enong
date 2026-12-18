import { Prisma } from "@prisma/client";

/** Ubah Prisma Decimal -> number dan Date -> ISO string agar aman untuk JSON & props client. */
export function plain<T>(value: T): T {
  const seen = new WeakSet<object>();
  function conv(v: unknown): unknown {
    if (v === null || v === undefined) return v;
    if (v instanceof Date) return v.toISOString();
    if (Prisma.Decimal.isDecimal(v)) return v.toNumber();
    if (typeof v !== "object") return v;
    const obj = v as object;
    if (seen.has(obj)) return obj;
    seen.add(obj);
    if (Array.isArray(v)) return v.map(conv);
    const out: Record<string, unknown> = {};
    for (const [k, val] of Object.entries(v as Record<string, unknown>)) out[k] = conv(val);
    return out;
  }
  return conv(value) as T;
}
