# Dapoer Bu Enong — Food Ordering, Delivery, POS & Business Management System

Sistem operasional lengkap untuk **Dapoer Bu Enong** (Jiput, Kabupaten Pandeglang, Banten): website pemesanan publik dengan pengiriman sendiri (kurir internal) yang terintegrasi dengan dashboard admin, POS/kasir, Kitchen Display System (KDS), inventori bahan baku + resep/HPP, pembelian supplier, pengiriman + bukti foto, verifikasi pembayaran COD/transfer/QRIS, notifikasi WhatsApp, keuangan laba rugi, dan laporan yang dapat diekspor.

> **Semua nama, nomor WhatsApp, rekening, QRIS, ulasan, dan transaksi pada data seed adalah DEMO.** Ganti melalui dashboard sebelum operasional nyata.

## Daftar isi

- [Fitur](#fitur)
- [Teknologi](#teknologi)
- [Struktur proyek](#struktur-proyek)
- [Instalasi lokal](#instalasi-lokal)
- [Konfigurasi environment](#konfigurasi-environment)
- [Menjalankan aplikasi](#menjalankan-aplikasi)
- [Akun demo & data seed](#akun-demo--data-seed)
- [Testing](#testing)
- [API & dokumentasi](#api--dokumentasi)
- [Aturan bisnis penting](#aturan-bisnis-penting)
- [Keamanan](#keamanan)
- [Deployment](#deployment)
- [Integrasi eksternal (status sebenarnya)](#integrasi-eksternal-status-sebenarnya)
- [Batasan yang diketahui](#batasan-yang-diketahui)

## Fitur

### Website publik (mobile-first, hangat & elegan — sepenuhnya tanpa login)
- **Beranda** dinamis: hero + banner dari pengaturan bisnis, kategori, produk favorit/terlaris, promo, menu terbaru, langkah pemesanan, zona & tarif ongkir, testimoni dari ulasan nyata, CTA WhatsApp.
- **Katalog** (`/menu`): pencarian, filter kategori, sorting (terpopuler/terbaru/harga/nama), filter promo, status tersedia/habis otomatis dari stok.
- **Detail produk**: galeri, deskripsi, harga promo, varian, jumlah, catatan item, estimasi persiapan, ulasan pelanggan, rekomendasi produk lain.
- **Keranjang** (localStorage): ubah qty, catatan, validasi voucher real-time, estimasi ongkir per zona.
- **Checkout** tanpa akun (guest): nama, WhatsApp, alamat, kecamatan, desa, patokan, pin koordinat (opsional), jadwal ASAP/terjadwal, pilihan COD / Transfer Bank / QRIS, voucher, ringkasan; dilindungi anti-duplikat (`Idempotency-Key`).
- **Tracking pesanan** (`/track`): nomor pesanan + token acak aman (bukan nomor berurutan), stepper status, rincian pembayaran, instruksi transfer/QRIS, unggah bukti pembayaran, form ulasan setelah pesanan selesai.
- **Tanpa akun pelanggan:** seluruh website publik terbuka tanpa login/registrasi. Pelanggan cukup mengisi data saat checkout (guest checkout), lalu melacak pesanan lewat tautan bertoken. Login **hanya** untuk staf di `/admin/login`.

### Dashboard admin (`/admin`)
- Ringkasan KPI: omzet hari ini/bulan ini, jumlah & status pesanan, total biaya, laba kotor, laba bersih, stok menipis, produk terlaris; grafik penjualan harian/mingguan/bulanan, distribusi pembayaran, perbandingan pendapatan vs pengeluaran (Recharts), update realtime (SSE).
- **Pesanan**: daftar dengan filter status/sumber/pembayaran/tanggal/pencarian, detail lengkap, aksi transisi status yang tervalidasi, catatan dapur, riwayat status, invoice cetak.
- **Kitchen Display** (`/kitchen`): layar penuh kontras tinggi, 3 kolom (Baru / Sedang Disiapkan / Siap Diambil-Dikirim), timer & indikator terlambat, notifikasi suara (Web Audio), filter sumber Online/POS, realtime SSE + polling 12 detik, revert status hanya Admin.
- **POS / Kasir**: katalog tombol besar + pencarian + kategori, pilih varian, keranjang persisten di layar, diskon manual & voucher, tunai (kembalian) / QRIS / transfer, struk 80 mm siap cetak, riwayat transaksi + cetak ulang.
- **Produk**: CRUD lengkap (SKU, barcode, kategori, deskripsi, foto unggah, harga modal/jual/promo, satuan, varian, stok, min stok, estimasi persiapan, aktif/tersedia/favorit). Soft delete.
- **Resep / BOM** per produk: bahan baku + jumlah + satuan, hasil per produksi, HPP otomatis diterapkan ke harga modal, margin kotor; pengurangan stok bahan baku mengikuti resep saat penjualan.
- **Kategori**: CRUD dengan gambar, urutan, aktif.
- **Persediaan**: produk jadi + bahan baku, nilai persediaan, stok masuk, penyesuaian (umum / waste / opname / retur), riwayat mutasi lengkap dengan saldo.
- **Pembelian & Supplier**: catat pembelian bahan baku (menambah stok + memperbarui harga rata-rata), riwayat dengan filter tanggal/supplier/pencarian, CRUD supplier.
- **Pelanggan**: daftar, detail (akun, alamat, riwayat pesanan), tambah/edit.
- **Pengiriman**: otomatis dibuat untuk pesanan delivery; tugaskan petugas, berangkat, unggah bukti foto, tandai terkirim (nama penerima), gagal, terima pembayaran COD; tautan Google Maps & OpenStreetMap.
- **Promosi**: voucher persen/nominal dengan minimum belanja, batas maksimal, kuota, masa berlaku.
- **Keuangan**: ringkasan omzet, penjualan bersih, HPP, laba kotor/bersih, uang diterima, piutang, pembelian stok, biaya operasional, nilai persediaan; laporan laba rugi rinci + tren harian; CRUD pengeluaran & kategori biaya; ekspor PDF/Excel/CSV.
- **Laporan**: penjualan, produk, persediaan, pembayaran; filter tanggal; ekspor PDF/XLSX/CSV.
- **Notifikasi**: pusat notifikasi admin, log WhatsApp (status, error, percobaan, link fallback click-to-chat), proses antrean, kirim pesan uji, status integrasi.
- **Pengaturan**: identitas bisnis (nama, tagline, logo, banner, alamat), kontak, jam & hari operasional, hari libur, minimum order, radius layanan, kebijakan pembatalan, rekening bank, QRIS, media sosial, zona pengiriman (tarif, minimum, gratis ongkir, desa tercakup).
- **Audit log** dan **API Docs** interaktif (`/admin/api-docs`).

## Teknologi

| Lapisan | Pilihan |
|---|---|
| Frontend | Next.js 15 (App Router), React 19, TypeScript, Tailwind CSS v4, komponen UI primitif sendiri (gaya shadcn), Recharts, lucide-react |
| Backend | Next.js Route Handlers (`/api/v1`), service layer modular (`src/lib/*`), Zod untuk validasi semua input |
| Database | PostgreSQL 16 + Prisma ORM 6 (UUID PK, `Decimal` untuk uang, `timestamptz`, soft delete, index, unique constraint) |
| Autentikasi | Sesi JWT HS256 (jose) di cookie HttpOnly + bcryptjs; RBAC 5 peran |
| Realtime | Server-Sent Events (`/api/v1/realtime`) untuk KDS & dashboard, polling fallback |
| Berkas | Penyimpanan lokal (`storage/uploads`) disajikan lewat `/api/v1/files/*`; adapter S3-compatible opsional (`@aws-sdk/client-s3`) |
| Ekspor | CSV, XLSX (xlsx), PDF (pdfkit) |
| Testing | Vitest (unit + integration HTTP), skrip E2E HTTP dengan cookie jar |
| Deployment | Docker multi-stage, Docker Compose (Postgres + app + Nginx profil), panduan Ubuntu + Nginx + HTTPS + backup |

## Struktur proyek

```
dapoer-bu-enong/
├─ prisma/
│  ├─ schema.prisma          # 36 model (35 tabel bisnis + idempotency_keys) + enum
│  ├─ migrations/            # migrasi SQL (init)
│  └─ seed.ts                # data demo lengkap (dihapus & diisi ulang saat dijalankan)
├─ public/images/            # foto menu, kategori, hero, QRIS demo
├─ scripts/
│  ├─ e2e.ts                 # E2E HTTP 127 asersi
│  └─ create-admin.ts        # buat/perbarui admin produksi
├─ src/
│  ├─ app/
│  │  ├─ (store)/            # beranda, menu, detail, keranjang, checkout, tracking, akun, auth pelanggan
│  │  ├─ admin/              # login staf + grup (panel) seluruh menu dashboard
│  │  ├─ kitchen/            # Kitchen Display fullscreen
│  │  └─ api/v1/...          # 114 endpoint REST
│  ├─ components/            # ui primitives, store/*, admin/*, kitchen/*, auth/*
│  ├─ hooks/                 # useRealtime (SSE)
│  └─ lib/                   # services: auth, api, validation, order-service, payment-service,
│                            # delivery-service, stock-service, recipe, finance, reports, export,
│                            # whatsapp, notifications, storage, settings, permissions, format, openapi, ...
├─ tests/
│  ├─ unit/                  # 4 berkas, 61 tes
│  └─ integration/           # 10 tes HTTP (opt-in RUN_INTEGRATION=1)
├─ docs/
│  ├─ API.md                 # dokumentasi endpoint (dibuat dari OpenAPI)
│  └─ TESTING.md             # dokumentasi pengujian
├─ deploy/
│  ├─ nginx.conf             # reverse proxy + SSE + HTTPS
│  └─ backup.sh              # backup harian pg_dump + uploads
├─ Dockerfile
├─ docker-compose.yml
├─ DEPLOYMENT.md
└─ .env.example
```

## Instalasi lokal

Prasyarat: **Node.js 22+** (diuji Node 24), **PostgreSQL 14+** (diuji 16.4), npm.

```bash
# 1) Siapkan database
createdb dapoer_bu_enong
# atau: psql -U postgres -c "CREATE DATABASE dapoer_bu_enong;"

# 2) Install dependensi
cd dapoer-bu-enong
npm install

# 3) Salin environment & sesuaikan DATABASE_URL + SESSION_SECRET
cp .env.example .env
#    SESSION_SECRET: gunakan string acak >= 32 karakter, misal:
#    node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"

# 4) Terapkan skema + isi data demo
npx prisma migrate deploy      # atau: npm run db:migrate (dev)
npm run db:seed                # PERINGATAN: menghapus lalu mengisi ulang seluruh tabel

# 5) Jalankan
npm run dev                    # http://localhost:3200
```

> Di Windows dengan PostgreSQL portable (mis. `C:\...\pgsql\bin`), pastikan `psql`/`createdb` tersedia di PATH atau gunakan pgAdmin/klien lain untuk membuat database.

## Konfigurasi environment

Lihat `.env.example`. Variabel penting:

| Variabel | Wajib | Keterangan |
|---|---|---|
| `DATABASE_URL` | ✅ | `postgresql://user:pass@host:5432/dapoer_bu_enong?schema=public` |
| `SESSION_SECRET` | ✅ | Kunci tanda tangan JWT; **wajib** diganti di produksi (≥ 32 karakter acak) |
| `NEXT_PUBLIC_SITE_URL` | ✅ | URL publik untuk tautan tracking/WhatsApp, mis. `https://pesen.dapoerbuenong.id` |
| `SESSION_COOKIE_NAME` | – | Default `dbe_session` |
| `SHOW_DEMO_ACCOUNTS` | – | `false` untuk menyembunyikan blok akun demo di halaman login (produksi) |
| `STORAGE_DRIVER` | – | `local` (default) atau `s3` |
| `UPLOAD_DIR` / `MAX_UPLOAD_MB` | – | Default `storage/uploads` / `5` (MB) |
| `S3_ENDPOINT`, `S3_REGION`, `S3_BUCKET`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`, `S3_PUBLIC_URL` | – | Aktif bila `STORAGE_DRIVER=s3` (AWS S3 / MinIO / IDCloudHost / Wasabi) |
| `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_API_TOKEN` | – | Bila keduanya diisi, pengiriman memakai WhatsApp Business Cloud API; bila kosong, sistem memakai fallback click-to-chat |
| `WHATSAPP_VERIFY_TOKEN` | – | Token verifikasi webhook Meta (`GET /api/v1/integrations/whatsapp/webhook`) |
| `WHATSAPP_USE_TEMPLATE`, `..._TEMPLATE_ORDER`, `..._TEMPLATE_PAYMENT`, `..._TEMPLATE_DEFAULT`, `..._TEMPLATE_LANG`, `WHATSAPP_API_VERSION`, `WHATSAPP_API_URL` | – | Mode template resmi & versi Graph API |
| `PAYMENT_GATEWAY` | – | `manual` (default). Arsitektur adapter disiapkan untuk Xendit/Midtrans; belum ada gateway aktif |
| `RATE_LIMIT_ORDER_PER_MIN`, `RATE_LIMIT_LOGIN_PER_MIN` | – | Default 10/menit/IP |
| `POSTGRES_DB`, `POSTGRES_USER`, `POSTGRES_PASSWORD` | – | Hanya dipakai Docker Compose |

## Menjalankan aplikasi

```bash
npm run dev          # mode pengembangan (port 3200)
npm run build        # prisma generate + next build (production)
npm start            # menjalankan hasil build (port 3200)
npm run typecheck    # tsc --noEmit
npm run lint         # eslint .
```

Skrip database: `db:migrate` (buat migrasi baru saat dev), `db:deploy` (terapkan migrasi di produksi), `db:seed`, `db:studio`, `db:push`.
Skrip lain: `admin:create`, `test`, `test:integration`, `e2e`.

## Akun demo & data seed

| Peran | Email | Kata sandi |
|---|---|---|
| Admin | `admin@dapoerbuenong.id` | `Admin@2026!` |
| Kasir | `kasir@dapoerbuenong.id` | `Kasir@2026!` |
| Dapur (KDS) | `dapur@dapoerbuenong.id` | `Dapur@2026!` |
| Kurir | `kurir@dapoerbuenong.id` | `Kurir@2026!` |

- Login **hanya** untuk staf di `/admin/login` (admin, kasir, dapur, kurir). Website publik tidak memiliki registrasi/login/akun pelanggan: halaman `/login`, `/register`, dan `/account` dialihkan ke beranda, `POST /api/v1/auth/register` mengembalikan 403, dan login akun non-staf ditolak. Pelanggan memesan sebagai tamu lalu melacak lewat tautan bertoken.
- Seed tidak membuat akun pelanggan; data `customers` hanya berisi kontak & riwayat pesanan tamu (dikelola admin lewat menu Pelanggan).
- Seed menghasilkan: 14 produk (6 kategori), satuan, bahan baku + resep/HPP, supplier, pembelian, stok awal + mutasi, 3 voucher, 8 ulasan, pengaturan bisnis, zona pengiriman, dan 18 pesanan demo tersebar 7 hari terakhir (termasuk POS & pesanan aktif) untuk mengisi grafik dashboard.
- Jalankan `npm run db:seed` kapan pun untuk mengembalikan data demo bersih (semua tabel dihapus lebih dulu).

## Testing

```bash
npm test                                   # unit test — 61 tes, tanpa server
RUN_INTEGRATION=1 npm run test:integration # integration HTTP — 10 tes (server harus aktif)
npm run e2e                                # E2E alur bisnis — 127 asersi (server + DB seed)
```

Rincian cakupan, hasil terakhir, dan checklist manual ada di [`docs/TESTING.md`](docs/TESTING.md).

## API & dokumentasi

- Semua endpoint berada di bawah `/api/v1` (**114 endpoint**, 18 kelompok): auth, public, customers, products, categories, orders, kitchen, inventory, purchases, POS, delivery, payments, finance, reports, settings, promos, notifications, WhatsApp.
- Spesifikasi OpenAPI 3.0.3: `GET /api/v1/openapi` (JSON) dan halaman `/admin/api-docs`.
- Ringkasan tabel per kelompok + konvensi + contoh alur: [`docs/API.md`](docs/API.md).
- Konvensi: envelope `{ success, data, meta }` / `{ success, error }`, validasi Zod (422), cookie HttpOnly, header `Idempotency-Key` untuk pembuatan pesanan & POS, rate limit, pengecekan `Origin` untuk permintaan tulis.

## Aturan bisnis penting

- **Tanpa akun pelanggan:** pemesanan 100% guest (tanpa registrasi/login); login hanya untuk staf di `/admin/login`; token tracking rahasia per pesanan.
- **Siklus pesanan:** `PENDING → CONFIRMED → PREPARING → READY → OUT_FOR_DELIVERY → DELIVERED`, dengan `CANCELLED` dari PENDING/CONFIRMED/PREPARING/READY. Lompatan status ditolak; dapur boleh menerima pesanan PENDING dari KDS (CONFIRMED → PREPARING); revert (`PREPARING→CONFIRMED`, `READY→PREPARING`) hanya ADMIN; `READY→DELIVERED` hanya untuk ambil di tempat/POS. Setiap perubahan tercatat di `order_status_history`.
- **Nomor pesanan** `DBE-YYYYMMDD-NNNN` (berurutan per hari WIB dengan advisory lock), pembayaran `PAY-`, pembelian `PUR-`, pengeluaran `EXP-`. Akses tracking memakai **token acak** 48-hex, bukan nomor pesanan.
- **Stok:** dikurangi satu kali saat CONFIRMED (dalam transaksi DB dengan `SELECT … FOR UPDATE`, menolak stok negatif), produk dengan resep aktif juga mengurangi bahan baku sesuai resep; pembatalan mengembalikan stok persis dari catatan mutasi (`SALE_REVERT`); pembelian & stok masuk menambah stok, penyesuaian/waste/opname/retur tercatat sebagai mutasi bersaldo.
- **Resep/HPP:** HPP per porsi = total (jumlah bahan × harga satuan) ÷ hasil produksi; disimpan ke harga modal produk dan di-snapshot ke `order_items` sehingga histori tidak berubah saat harga berubah.
- **Keuangan:** omzet diakui dari pesanan **DELIVERED** (POS yang sudah selesai) pada `deliveredAt`; `Penjualan Bersih = Omzet − Diskon − Retur`; `Laba Kotor = Penjualan Bersih − HPP`; `Laba Bersih = Laba Kotor − Biaya Operasional`. Uang diterima dihitung dari pembayaran `PAID` berdasarkan `paidAt`; piutang = pesanan selesai yang belum lunas. Pesanan pending belum menjadi pendapatan. Ongkir dipisahkan dari omzet produk.
- **Pembayaran:** COD `PENDING` sampai uang diterima petugas; transfer/QRIS wajib unggah bukti → `WAITING_VERIFICATION` (bukti **tidak** otomatis dianggap lunas) → admin verifikasi → `PAID` / tolak → `FAILED`; pembatalan pesanan berbayar → `REFUNDED`.
- **Pengiriman:** tarif per zona (bukan asumsi jarak), minimum order zona atau pengaturan bisnis (mana yang lebih besar), gratis ongkir bila ambang tercapai; status `PENDING → ASSIGNED → IN_TRANSIT → DELIVERED/FAILED`, bukti foto + nama penerima tersimpan.
- **Jam operasional & hari libur** memengaruhi status buka/tutup dan validasi pemesanan.

## Keamanan

- Kata sandi di-hash **bcrypt** (cost 10); sesi JWT HS256 di cookie `HttpOnly`, `SameSite=Lax`, `Secure` di produksi, berlaku 7 hari.
- Otorisasi berbasis izin per peran di semua endpoint sensitif + pengecekan kepemilikan (pelanggan hanya melihat datanya; tracking publik wajib token).
- Validasi seluruh input dengan Zod; Prisma parameterized query; proteksi XSS lewat escaping React; header keamanan di Nginx.
- Perlindungan CSRF: cookie SameSite + pengecekan header `Origin` untuk request tulis; rate limit in-memory untuk login & pembuatan pesanan.
- Unggah berkas: validasi MIME & ukuran (gambar JPG/PNG/WEBP/GIF, maks default 5 MB), nama acak, disimpan di luar `public` dan disajikan lewat route dengan `nosniff`.
- Audit log untuk aksi penting (pesanan, pembayaran, stok, pengaturan, unggah, dll.). Secret hanya di environment variable — tidak ada di repo.
- Belum ada data kartu/QR dinamis; gateway pembayaran belum diaktifkan (manual).

## Deployment

Panduan lengkap (Docker Compose di Ubuntu, Nginx + HTTPS, migrasi, seed, admin produksi, backup & restore, object storage, WhatsApp webhook) ada di [`DEPLOYMENT.md`](DEPLOYMENT.md).

Ringkas:
```bash
cp .env.example .env    # isi POSTGRES_PASSWORD, SESSION_SECRET, NEXT_PUBLIC_SITE_URL, dst.
docker compose up -d --build
docker compose exec app npx tsx scripts/create-admin.ts --email admin@domain.id --password "SandiKuat123!" --name "Admin"
# profil proxy + HTTPS: docker compose --profile proxy up -d  (pasang sertifikat di deploy/certs)
```

## Integrasi eksternal (status sebenarnya)

| Integrasi | Status | Catatan |
|---|---|---|
| WhatsApp Business Cloud API | **Adapter siap, belum terkonfigurasi** | Tanpa `WHATSAPP_PHONE_NUMBER_ID` + `WHATSAPP_API_TOKEN`, semua notifikasi dicatat `SKIPPED` dengan tautan `wa.me` (fallback). Webhook verifikasi & penerima pesan tersedia di `/api/v1/integrations/whatsapp/webhook`. |
| Payment gateway (Xendit/Midtrans) | **Belum diaktifkan** | `PAYMENT_GATEWAY=manual`; pembayaran diverifikasi manual oleh admin. Struktur adapter & env placeholder disiapkan. |
| S3-compatible object storage | **Opsional** | Default penyimpanan lokal; set `STORAGE_DRIVER=s3` + kredensial untuk mengaktifkan. |
| Google Maps / OpenStreetMap | **Tautan** | Tombol navigasi membuka Google Maps/OSM; tidak memanggil API berbayar. |
| Peta pin koordinat | Input manual/opsional | Pelanggan dapat menempelkan koordinat atau membagikan lokasi via WhatsApp. |
| Pembayaran QRIS dinamis | **Tidak** | QRIS statis (gambar dari pengaturan) + unggah bukti + verifikasi manual. |

## Batasan yang diketahui

- Foto menu pada seed adalah foto stok Unsplash bertema makanan (bukan foto asli produk); ganti melalui form produk.
- Notifikasi WhatsApp otomatis membutuhkan akun Meta WhatsApp Business Cloud API + template yang disetujui bila `WHATSAPP_USE_TEMPLATE=true`; belum diuji terhadap API Meta sungguhan.
- Ekspor PDF memakai pdfkit dengan font bawaan (teks Latin); karakter di luar Latin mungkin tidak didukung.
- Rate limiter disimpan di memori proses (cukup untuk satu instance; gunakan Redis bila multi-instance).
- Belum ada UI manajemen pengguna staf (akun staf dibuat via seed atau `npm run admin:create`), meski struktur database & peran sudah mendukung.
- Tidak ada akun/login pelanggan (memang dirancang guest-only); tidak ada halaman lupa kata sandi untuk staf (reset oleh admin lewat CLI/seed).
- Pengujian dilakukan dengan server dev lokal & database lokal; deployment Docker belum dijalankan di server produksi dalam sesi ini.
