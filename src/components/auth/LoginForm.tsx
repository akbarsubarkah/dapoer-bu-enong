"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, Eye, EyeOff, LockKeyhole, Mail } from "lucide-react";
import { apiFetch, errorMessage } from "@/lib/client";
import { toast } from "@/components/ui/toast";
import type { UserRole } from "@prisma/client";

type LoginResult = { user: { id: string; name: string; email: string; role: UserRole }; redirectTo: string };

/** Form login khusus admin. Pelanggan tidak membuat akun — website publik sepenuhnya tamu. */
export function LoginForm({ showDemo = false }: { showDemo?: boolean }) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      const res = await apiFetch<LoginResult>("/api/v1/auth/login", { method: "POST", json: { email, password, staffOnly: true } });
      toast(`Selamat datang, ${res.user.name}!`, "success");
      router.push("/admin");
      router.refresh();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  const fillDemo = (em: string, pw: string) => { setEmail(em); setPassword(pw); setError(""); };

  return (
    <form onSubmit={submit} className="space-y-4">
      {error ? <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm font-medium text-rose-700" role="alert">{error}</div> : null}
      <div>
        <label className="label" htmlFor="login-email">Email</label>
        <div className="relative">
          <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-soft" />
          <input id="login-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="email" placeholder="nama@dapoerbuenong.id" className="field !pl-10" />
        </div>
      </div>
      <div>
        <label className="label" htmlFor="login-password">Kata sandi</label>
        <div className="relative">
          <LockKeyhole className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-soft" />
          <input id="login-password" type={show ? "text" : "password"} value={password} onChange={(e) => setPassword(e.target.value)} required autoComplete="current-password" placeholder="••••••••" className="field !pl-10 !pr-10" />
          <button type="button" onClick={() => setShow((s) => !s)} className="absolute right-3 top-1/2 -translate-y-1/2 rounded-full p-1 text-ink-soft hover:bg-cream" aria-label={show ? "Sembunyikan kata sandi" : "Tampilkan kata sandi"}>
            {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
          </button>
        </div>
      </div>
      <button type="submit" disabled={loading} className="btn btn-lg w-full bg-orange text-white hover:bg-orange-dark">
        {loading ? "Memproses..." : "Masuk ke Dashboard"} <ArrowRight className="h-4 w-4" />
      </button>

      <p className="text-center text-xs text-white/50">
        Halaman ini khusus Admin Dapoer Bu Enong. Pelanggan tidak perlu membuat akun untuk memesan.
      </p>

      {showDemo ? (
        <div className="rounded-2xl border border-dashed border-line bg-cream/70 p-3.5 text-xs">
          <p className="font-bold text-ink">Akun demo admin (mode pengembangan)</p>
          <div className="mt-2 grid gap-1.5">
            {[
              ["Admin", "admin@dapoerbuenong.id", "Admin@2026!"],
            ].map(([role, em, pw]) => (
              <button key={em} type="button" onClick={() => fillDemo(em, pw)} className="flex items-center justify-between rounded-lg bg-white px-2.5 py-1.5 text-left transition hover:bg-cream">
                <span><strong className="text-ink">{role}</strong> <span className="text-ink-soft">{em}</span></span>
                <span className="font-mono text-[10px] text-ink-soft">{pw}</span>
              </button>
            ))}
          </div>
        </div>
      ) : null}
    </form>
  );
}
