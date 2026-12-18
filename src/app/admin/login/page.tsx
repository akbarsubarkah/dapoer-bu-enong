import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowLeft, ChefHat, ShieldCheck } from "lucide-react";
import { getSession } from "@/lib/auth";
import { isStaffRole } from "@/lib/permissions";
import { LoginForm } from "@/components/auth/LoginForm";
import { Logo } from "@/components/ui/Logo";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Masuk Admin" };

export default async function AdminLoginPage() {
  const session = await getSession();
  if (session && isStaffRole(session.role)) redirect("/admin");
  const showDemo = process.env.SHOW_DEMO_ACCOUNTS !== "false";

  return (
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden bg-charcoal px-4 py-10">
      <div className="pointer-events-none absolute -left-24 top-0 h-96 w-96 rounded-full bg-maroon/40 blur-3xl" />
      <div className="pointer-events-none absolute -bottom-24 -right-16 h-96 w-96 rounded-full bg-orange/20 blur-3xl" />
      <div className="relative grid w-full max-w-4xl overflow-hidden rounded-[2rem] border border-white/10 bg-[#1c1618] shadow-2xl md:grid-cols-[1fr_1.05fr]">
        <div className="relative hidden flex-col justify-between overflow-hidden bg-maroon p-8 text-white md:flex">
          { }
          <img src="/images/hero.jpg" alt="" className="absolute inset-0 h-full w-full object-cover opacity-20" />
          <div className="relative">
            <Link href="/" className="inline-flex items-center gap-1.5 text-xs text-white/70 hover:text-white"><ArrowLeft className="h-3.5 w-3.5" /> Kembali ke toko</Link>
            <div className="mt-10"><Logo size={48} light /></div>
            <h1 className="mt-6 font-display text-[30px] font-black leading-tight">Dapur rapi, pesanan terkendali.</h1>
            <p className="mt-3 text-sm leading-relaxed text-white/75">Satu dashboard untuk pesanan online, POS, dapur, stok, pengiriman, dan laporan keuangan Dapoer Bu Enong.</p>
          </div>
          <ul className="relative mt-8 space-y-2 text-sm text-white/80">
            <li className="flex items-center gap-2"><ChefHat className="h-4 w-4 text-orange" /> Kitchen Display realtime</li>
            <li className="flex items-center gap-2"><ShieldCheck className="h-4 w-4 text-orange" /> Akses penuh panel admin</li>
          </ul>
        </div>
        <div className="p-7 sm:p-9">
          <p className="eyebrow text-orange">Admin Panel</p>
          <h2 className="mt-1 font-display text-2xl font-black text-white">Masuk Admin</h2>
          <p className="mt-1.5 text-sm text-white/50">Gunakan akun admin Dapoer Bu Enong.</p>
          <div className="mt-6"><LoginForm showDemo={showDemo} /></div>
        </div>
      </div>
    </div>
  );
}
