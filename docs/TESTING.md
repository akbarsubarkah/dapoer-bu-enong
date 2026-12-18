# Testing Documentation — Dapoer Bu Enong

Tiga lapis pengujian tersedia dan semuanya dapat dijalankan ulang.

| Lapis | Lokasi | Alat | Jumlah | Butuh server? |
|---|---|---|---|---|
| Unit test | `tests/unit/*.test.ts` | Vitest | **61 tes** (4 berkas) | Tidak |
| Integration test (HTTP API) | `tests/integration/api.test.ts` | Vitest + fetch | **10 tes** | Ya (`localhost:3200`) |
| End-to-end (alur bisnis lengkap) | `scripts/e2e.ts` | tsx + fetch + cookie jar | **127 asersi** (14 bagian) | Ya (`localhost:3200`) |

## 1. Unit test

```bash
npm test
```

Menguji logika inti tanpa database:

- `tests/unit/pricing.test.ts` — harga efektif + varian, validasi voucher (persen/nominal, kuota, masa berlaku, minimum belanja, batas maksimal), ongkir zona (tarif, minimum order, gratis ongkir), total pesanan, kembalian tunai.
- `tests/unit/order-status.test.ts` — matriks transisi status (PENDING → CONFIRMED → PREPARING → READY → OUT_FOR_DELIVERY → DELIVERED / CANCELLED), aturan per peran (ADMIN, KITCHEN, CASHIER), revert khusus Admin, larangan meloncat status, next statuses, stepper progress.
- `tests/unit/format.test.ts` — konversi uang (`Decimal`/string/null → number), pembulatan 2 desimal, format Rupiah, konversi WIB (UTC+7), `parseRange` (default 30 hari, rentang terbalik), normalisasi nomor telepon, link WhatsApp, slugify.
- `tests/unit/validation.test.ts` — skema Zod: checkout online (termasuk jadwal di masa lalu & keranjang kosong), POS, login/registrasi, pengaturan bisnis, zona pengiriman, validasi voucher.

Konfigurasi: `vitest.config.ts` (`environment: node`, alias `@ → src`).

## 2. Integration test (API)

Pastikan server berjalan lebih dulu (`npm run dev` atau `npm start`), lalu:

```bash
RUN_INTEGRATION=1 npm run test:integration     # Linux/macOS/git-bash
# PowerShell:  $env:RUN_INTEGRATION="1"; npx vitest run tests/integration
```

Tanpa `RUN_INTEGRATION=1`, suite ini otomatis **dilewati** sehingga `npm test` tetap hijau tanpa server.

Cakupan: health check + koneksi DB, pengaturan publik & zona, katalog publik + meta pagination, penolakan 401 tanpa sesi, login staf + akses dashboard, kelengkapan path OpenAPI, validasi Zod (422), tracking dengan token salah, registrasi pelanggan dinonaktifkan (403 `REGISTRATION_DISABLED`), login akun pelanggan ditolak.

## 3. End-to-end test

Dengan server aktif dan database sudah di-seed:

```bash
npm run e2e
# opsional arahkan ke server lain:
E2E_BASE_URL=https://dapoerbuenong.example.id npm run e2e
```

`scripts/e2e.ts` menguji alur nyata lewat HTTP + cookie sesi (bukan mock):

| Bagian | Cakupan utama |
|---|---|
| 1–2 | Halaman publik (200), redirect /login /register /account ke beranda, pengaturan publik dinamis, kategori, katalog, detail slug, filter promo, pencarian |
| 3 | Login 4 peran staf, seluruh halaman admin & `/kitchen` dapat dibuka |
| 4 | Otorisasi: tanpa sesi 401, akses `/admin` dialihkan ke login staf, kasir tidak bisa keuangan/produk, dapur tidak bisa pelanggan |
| 5 | Guest-only: `/login` `/register` `/account` dialihkan (307), registrasi pelanggan 403, login akun pelanggan ditolak, endpoint akun pelanggan butuh sesi, publik tanpa sesi tidak bisa `/orders` |
| 6 | Produk admin, stok, endpoint resep/HPP |
| 7 | Pesanan tamu COD, **idempotency** (`Idempotency-Key`), tracking + token, penolakan token salah |
| 8 | Admin konfirmasi → stok berkurang → KDS PREPARING/READY → dapur tidak boleh revert → tugaskan kurir → berangkat → unggah bukti foto → terkirim → tracking DELIVERED → verifikasi COD PAID → ulasan → invoice & detail pesanan |
| 9 | Pesanan tamu (transfer bank): buat tanpa login → unggah bukti → `WAITING_VERIFICATION` → admin verifikasi PAID → konfirmasi (stok −2) → batal → **stok kembali persis** & pembayaran REFUNDED → tracking menampilkan CANCELLED |
| 10 | POS: transaksi tunai + kembalian, idempotency, struk, riwayat, tiket KDS sumber POS, tercatat sebagai pesanan (bukan data terpisah), penyelesaian PICKUP |
| 11 | Persediaan: ringkasan, stok masuk, penyesuaian, stok menipis, mutasi SALE, supplier, pembelian + efek stok, filter & pencarian pembelian |
| 12 | Voucher (buat/validasi/tolak minimum/hapus), pengeluaran (nominal & efek ke laba bersih), ringkasan keuangan, 4 laporan, ekspor CSV/XLSX/PDF keuangan & laporan |
| 13 | Pengaturan dinamis (PATCH → tampil di publik → dikembalikan), WhatsApp uji + log + fallback, pusat notifikasi + tanda dibaca, audit log, OpenAPI (≥60 path) |
| 14 | Dashboard admin |

Hasil terakhir kali dijalankan (16 Des 2026, server dev lokal, DB ter-seed):

```
HASIL E2E: 127/127 lulus, 0 gagal
Unit test: 61 passed
Integration: 10 passed
```

> Catatan: website publik diuji sebagai tamu (tanpa akun pelanggan). Setiap run E2E menambah pesanan/transaksi uji ke database. Untuk mengembalikan data demo bersih, jalankan `npm run db:seed` (menghapus dan mengisi ulang seluruh tabel — hanya untuk lingkungan demo/pengembangan).

## 4. Pemeriksaan statis

```bash
npm run typecheck     # tsc --noEmit (bersih)
npm run build         # prisma generate + next build (lulus)
```

## 5. Checklist manual yang disarankan sebelum go-live

- Ganti seluruh data DEMO (nama, nomor WhatsApp, rekening, QRIS, harga, foto) lewat `/admin/settings` dan menu terkait.
- Ganti kata sandi akun staf; buat admin produksi dengan `npm run admin:create`.
- Uji cetak struk 80mm di printer kasir dan cetak invoice A4 di browser.
- Uji suara notifikasi KDS (klik "Suara Mati" → "Suara Aktif" sekali agar browser mengizinkan audio).
- Uji tampilan di ponsel nyata (Android/iOS) dan tablet kasir.
- Konfigurasi WhatsApp Cloud API (jika dipakai) lalu uji kirim dari halaman Notifikasi → Kirim Uji.
- Siapkan cron backup `pg_dump` dan uji restore ke database terpisah.
