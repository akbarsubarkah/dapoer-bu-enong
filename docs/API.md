# API Documentation — Dapoer Bu Enong

Spesifikasi OpenAPI: **3.0.3** · versi API **1.0.0**  
Base URL: `/api/v1` · Format: JSON · Autentikasi: cookie sesi HttpOnly (`dbe_session`)  
Spesifikasi mesin: `GET /api/v1/openapi` (JSON OpenAPI 3.0.3) dan halaman interaktif `/admin/api-docs`.

## Konvensi

- **Akses publik:** website publik sepenuhnya guest/tamu — tidak ada login, registrasi, atau akun pelanggan. `POST /auth/register` dinonaktifkan (403 `REGISTRATION_DISABLED`); `POST /auth/login` hanya untuk staf (ADMIN, CASHIER, KITCHEN, COURIER) di `/admin/login`; login akun CUSTOMER ditolak 403 `STAFF_ONLY`.
- **Sukses:** `{ "success": true, "data": ..., "meta": { "page", "limit", "total", "totalPages" } }`
- **Gagal:** `{ "success": false, "error": { "message", "code", "details" } }`
- **Status HTTP:** 200/201 sukses, 400 format salah, 401 belum masuk, 403 akses ditolak, 404 tidak ditemukan, 409 konflik, 422 validasi/bisnis, 429 rate limit, 500 kesalahan server.
- **Validasi:** semua body divalidasi Zod; error 422 menyertakan `details` per field.
- **Auth staf:** `POST /auth/login` mengatur cookie `dbe_session` (HttpOnly, SameSite=Lax, 7 hari). Endpoint bertanda 🔒 membutuhkan sesi staf + izin sesuai peran.
- **CSRF:** permintaan tulis dari browser wajib menyertakan header `Origin` yang sama dengan situs (dicek middleware).
- **Idempotency:** kirim header `Idempotency-Key` pada `POST /public/orders` dan `POST /pos/transactions` agar retry tidak membuat data ganda.
- **Rate limit:** `POST /public/orders` (default 10/menit/IP), `POST /auth/login` (default 10/menit/IP).
- **Waktu:** semua timestamp ISO 8601 UTC; tampilan & input tanggal bisnis menggunakan WIB (UTC+7).

## Auth

| Metode | Endpoint | Ringkasan | Akses |
|---|---|---|---|
| `POST` | `/auth/login` | Masuk staf (admin/kasir/dapur/kurir) — pelanggan tidak login | Publik |
| `POST` | `/auth/register` | Registrasi pelanggan — dinonaktifkan (website publik guest-only, 403) | Publik |
| `POST` | `/auth/logout` | Keluar | 🔒 Auth |
| `GET` | `/auth/session` | Sesi aktif | Publik |

## Categories

| Metode | Endpoint | Ringkasan | Akses |
|---|---|---|---|
| `GET` | `/categories` | Daftar kategori | 🔒 Auth |
| `POST` | `/categories` | Tambah kategori | 🔒 Auth |
| `PATCH` | `/categories/{id}` | Ubah kategori | 🔒 Auth |
| `DELETE` | `/categories/{id}` | Hapus kategori | 🔒 Auth |

## Customers

| Metode | Endpoint | Ringkasan | Akses |
|---|---|---|---|
| `GET` | `/customers` | Daftar pelanggan | 🔒 Auth |
| `POST` | `/customers` | Tambah pelanggan | 🔒 Auth |
| `GET` | `/customers/{id}` | Detail pelanggan | 🔒 Auth |
| `PATCH` | `/customers/{id}` | Ubah pelanggan | 🔒 Auth |
| `GET` | `/customers/me` | Profil pelanggan yang masuk | 🔒 Auth |
| `PATCH` | `/customers/me` | Ubah profil pelanggan | 🔒 Auth |
| `GET` | `/customers/me/addresses` | Daftar alamat pelanggan | 🔒 Auth |
| `POST` | `/customers/me/addresses` | Tambah alamat | 🔒 Auth |
| `PATCH` | `/customers/me/addresses/{addressId}` | Ubah alamat | 🔒 Auth |
| `DELETE` | `/customers/me/addresses/{addressId}` | Hapus alamat | 🔒 Auth |
| `GET` | `/customers/me/orders` | Riwayat pesanan pelanggan | 🔒 Auth |

## Delivery

| Metode | Endpoint | Ringkasan | Akses |
|---|---|---|---|
| `GET` | `/deliveries` | Daftar pengiriman | 🔒 Auth |
| `POST` | `/deliveries` | Buat Pengiriman | 🔒 Auth |
| `GET` | `/deliveries/{id}` | Detail pengiriman | 🔒 Auth |
| `POST` | `/deliveries/{id}/assign` | Tugaskan kurir/petugas | 🔒 Auth |
| `PATCH` | `/deliveries/{id}/status` | Update status pengiriman (berangkat/terkirim/gagal) | 🔒 Auth |
| `POST` | `/deliveries/{id}/proof` | Unggah foto bukti pengiriman | 🔒 Auth |
| `GET` | `/delivery-staff` | Daftar petugas pengiriman | 🔒 Auth |

## Finance

| Metode | Endpoint | Ringkasan | Akses |
|---|---|---|---|
| `GET` | `/finance/summary` | Ringkasan keuangan periode | 🔒 Auth |
| `GET` | `/finance/profit-loss` | Laporan laba rugi | 🔒 Auth |
| `GET` | `/finance/profit-loss/export` | Export laba rugi (format=csv|xlsx|pdf) | 🔒 Auth |
| `GET` | `/finance/expenses` | Daftar pengeluaran | 🔒 Auth |
| `POST` | `/finance/expenses` | Catat pengeluaran | 🔒 Auth |
| `DELETE` | `/finance/expenses/{id}` | Hapus pengeluaran | 🔒 Auth |
| `GET` | `/finance/expense-categories` | Kategori pengeluaran | 🔒 Auth |
| `POST` | `/finance/expense-categories` | Tambah kategori pengeluaran | 🔒 Auth |

## Inventory

| Metode | Endpoint | Ringkasan | Akses |
|---|---|---|---|
| `GET` | `/ingredients` | Daftar bahan baku | 🔒 Auth |
| `POST` | `/ingredients` | Tambah bahan baku | 🔒 Auth |
| `PATCH` | `/ingredients/{id}` | Ubah bahan baku | 🔒 Auth |
| `DELETE` | `/ingredients/{id}` | Hapus bahan baku | 🔒 Auth |
| `GET` | `/inventory` | Ringkasan inventaris (produk & bahan baku) | 🔒 Auth |
| `POST` | `/inventory/stock-in` | Stok masuk | 🔒 Auth |
| `POST` | `/inventory/adjustment` | Penyesuaian stok (adjustment/waste/opname/retur) | 🔒 Auth |
| `GET` | `/inventory/movements` | Riwayat pergerakan stok | 🔒 Auth |
| `GET` | `/inventory/low-stock` | Daftar stok menipis/habis | 🔒 Auth |

## Kitchen

| Metode | Endpoint | Ringkasan | Akses |
|---|---|---|---|
| `GET` | `/kitchen/orders` | Pesanan aktif untuk Kitchen Display | 🔒 Auth |
| `PATCH` | `/kitchen/orders/{id}/status` | Update status dari dapur | 🔒 Auth |

## Notifications

| Metode | Endpoint | Ringkasan | Akses |
|---|---|---|---|
| `GET` | `/notifications` | Notifikasi admin | 🔒 Auth |
| `PATCH` | `/notifications` | Tandai notifikasi dibaca | 🔒 Auth |
| `GET` | `/notifications/logs` | Log notifikasi WhatsApp | 🔒 Auth |
| `POST` | `/notifications/logs/{id}/retry` | Kirim ulang notifikasi | 🔒 Auth |

## Orders

| Metode | Endpoint | Ringkasan | Akses |
|---|---|---|---|
| `GET` | `/orders` | Daftar pesanan | 🔒 Auth |
| `GET` | `/orders/{id}` | Detail pesanan | 🔒 Auth |
| `PATCH` | `/orders/{id}/status` | Ubah status pesanan (validasi transisi) | 🔒 Auth |
| `POST` | `/orders/{id}/cancel` | Batalkan pesanan | 🔒 Auth |
| `GET` | `/realtime` | Server-Sent Events realtime (order, kitchen, stok, pembayaran) | 🔒 Auth |

## POS

| Metode | Endpoint | Ringkasan | Akses |
|---|---|---|---|
| `POST` | `/orders` | Buat pesanan manual/POS (staf) | 🔒 Auth |
| `GET` | `/pos/transactions` | Riwayat transaksi POS (alias /orders?source=POS) | 🔒 Auth |
| `POST` | `/pos/transactions` | Transaksi POS (alias POST /orders) | 🔒 Auth |

## Payments

| Metode | Endpoint | Ringkasan | Akses |
|---|---|---|---|
| `GET` | `/payments` | Daftar pembayaran | 🔒 Auth |
| `POST` | `/payments` | Buat catatan pembayaran | 🔒 Auth |
| `POST` | `/payments/{id}/verify` | Verifikasi pembayaran diterima | 🔒 Auth |
| `POST` | `/payments/{id}/reject` | Tolak bukti pembayaran | 🔒 Auth |
| `POST` | `/payments/{id}/refund` | Refund pembayaran | 🔒 Auth |

## Products

| Metode | Endpoint | Ringkasan | Akses |
|---|---|---|---|
| `GET` | `/products` | Daftar produk (admin) | 🔒 Auth |
| `POST` | `/products` | Tambah produk | 🔒 Auth |
| `GET` | `/products/{id}` | Detail produk | 🔒 Auth |
| `PATCH` | `/products/{id}` | Ubah produk | 🔒 Auth |
| `DELETE` | `/products/{id}` | Hapus produk (soft delete) | 🔒 Auth |
| `GET` | `/products/{id}/recipe` | Resep & HPP produk | 🔒 Auth |
| `PUT` | `/products/{id}/recipe` | Simpan resep/BOM (HPP otomatis) | 🔒 Auth |
| `DELETE` | `/products/{id}/recipe` | Hapus resep | 🔒 Auth |
| `GET` | `/units` | Daftar satuan | 🔒 Auth |
| `GET` | `/reviews` | Daftar ulasan | 🔒 Auth |
| `PATCH` | `/reviews/{id}` | Moderasi ulasan (publish/unpublish) | 🔒 Auth |
| `POST` | `/uploads` | Upload gambar (multipart field file) | 🔒 Auth |
| `GET` | `/files/{key}` | Ambil file upload lokal | Publik |

## Promos

| Metode | Endpoint | Ringkasan | Akses |
|---|---|---|---|
| `GET` | `/vouchers` | Daftar voucher | 🔒 Auth |
| `POST` | `/vouchers` | Tambah voucher | 🔒 Auth |
| `PATCH` | `/vouchers/{id}` | Ubah voucher | 🔒 Auth |
| `DELETE` | `/vouchers/{id}` | Hapus/nonaktifkan voucher | 🔒 Auth |

## Public

| Metode | Endpoint | Ringkasan | Akses |
|---|---|---|---|
| `GET` | `/health` | Health check | 🔒 Auth |
| `GET` | `/public/settings` | Pengaturan bisnis publik & zona pengiriman | Publik |
| `GET` | `/public/categories` | Kategori aktif | Publik |
| `GET` | `/public/products` | Katalog produk | Publik |
| `GET` | `/public/products/{slug}` | Detail produk berdasarkan slug | Publik |
| `POST` | `/public/orders` | Buat pesanan online (guest atau pelanggan) | Publik |
| `GET` | `/public/orders/{orderNumber}/tracking` | Lacak pesanan dengan nomor + token | Publik |
| `POST` | `/public/orders/{orderNumber}/payment-proof` | Unggah bukti pembayaran (multipart: file, note, token) | Publik |
| `POST` | `/public/vouchers/validate` | Validasi kode voucher | Publik |
| `POST` | `/public/reviews` | Kirim ulasan produk dari pesanan selesai | Publik |
| `GET` | `/openapi` | Spesifikasi OpenAPI ini | Publik |

## Purchases

| Metode | Endpoint | Ringkasan | Akses |
|---|---|---|---|
| `GET` | `/purchases` | Daftar pembelian | 🔒 Auth |
| `POST` | `/purchases` | Catat pembelian bahan baku | 🔒 Auth |
| `GET` | `/purchases/{id}` | Detail pembelian | 🔒 Auth |
| `GET` | `/suppliers` | Daftar supplier | 🔒 Auth |
| `POST` | `/suppliers` | Tambah supplier | 🔒 Auth |
| `PATCH` | `/suppliers/{id}` | Ubah supplier | 🔒 Auth |
| `DELETE` | `/suppliers/{id}` | Hapus supplier | 🔒 Auth |

## Reports

| Metode | Endpoint | Ringkasan | Akses |
|---|---|---|---|
| `GET` | `/reports/sales` | Laporan penjualan | 🔒 Auth |
| `GET` | `/reports/products` | Laporan produk terjual | 🔒 Auth |
| `GET` | `/reports/inventory` | Laporan persediaan | 🔒 Auth |
| `GET` | `/reports/payments` | Laporan pembayaran | 🔒 Auth |
| `GET` | `/reports/export` | Export laporan (type, format csv|xlsx|pdf, from, to) | 🔒 Auth |
| `GET` | `/dashboard` | Data dashboard (KPI & grafik) | 🔒 Auth |
| `GET` | `/audit-logs` | Audit log | 🔒 Auth |

## Settings

| Metode | Endpoint | Ringkasan | Akses |
|---|---|---|---|
| `GET` | `/settings` | Pengaturan bisnis | 🔒 Auth |
| `PATCH` | `/settings` | Ubah pengaturan bisnis | 🔒 Auth |
| `GET` | `/delivery-zones` | Zona pengiriman | 🔒 Auth |
| `POST` | `/delivery-zones` | Tambah zona pengiriman | 🔒 Auth |
| `PATCH` | `/delivery-zones/{id}` | Ubah zona pengiriman | 🔒 Auth |
| `DELETE` | `/delivery-zones/{id}` | Hapus/nonaktifkan zona | 🔒 Auth |

## WhatsApp

| Metode | Endpoint | Ringkasan | Akses |
|---|---|---|---|
| `GET` | `/integrations/whatsapp/webhook` | Verifikasi webhook WhatsApp | Publik |
| `POST` | `/integrations/whatsapp/webhook` | Webhook WhatsApp Cloud API | Publik |
| `POST` | `/integrations/whatsapp/send` | Kirim pesan WhatsApp (uji/notifikasi) | 🔒 Auth |
| `POST` | `/integrations/whatsapp/queue/process` | Proses antrean notifikasi | 🔒 Auth |

---

Total **114 endpoint** dalam **18 kelompok**.

## Contoh alur utama

1. **Pesan online (tamu, tanpa akun):** `GET /public/products` → `POST /public/orders` (header `Idempotency-Key`) → simpan `orderNumber` & `trackingToken` → `GET /public/orders/{orderNumber}/tracking?token=...`.
2. **Pembayaran transfer/QRIS:** `POST /public/orders/{orderNumber}/payment-proof` (multipart: `file`, `token`, `note`) → status `WAITING_VERIFICATION` → admin `POST /payments/{id}/verify`.
3. **Dapur:** `GET /kitchen/orders` → `PATCH /kitchen/orders/{id}/status` (`PREPARING` → `READY`).
4. **Pengiriman:** `POST /deliveries/{id}/assign` → `PATCH /deliveries/{id}/status` (`IN_TRANSIT`) → `POST /deliveries/{id}/proof` (multipart `file`) → `PATCH /deliveries/{id}/status` (`DELIVERED`).
5. **POS:** `POST /pos/transactions` (header `Idempotency-Key`) → `GET /pos/transactions/{id}/receipt`.
6. **Laporan:** `GET /finance/profit-loss?from=YYYY-MM-DD&to=YYYY-MM-DD` → `GET /finance/profit-loss/export?format=pdf|xlsx|csv`.
