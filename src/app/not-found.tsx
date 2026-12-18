import Link from "next/link";

export default function NotFound() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-cream px-6 text-center">
      <p className="font-display text-7xl font-black text-maroon/20">404</p>
      <h1 className="mt-2 font-display text-2xl font-black text-ink">Halaman tidak ditemukan</h1>
      <p className="mt-2 max-w-sm text-sm text-ink-soft">Halaman yang Anda cari mungkin sudah dipindahkan atau tautannya tidak lagi berlaku.</p>
      <div className="mt-5 flex gap-2">
        <Link href="/" className="btn btn-maroon btn-sm">Kembali ke Beranda</Link>
        <Link href="/menu" className="btn btn-outline btn-sm">Lihat Menu</Link>
      </div>
    </div>
  );
}
