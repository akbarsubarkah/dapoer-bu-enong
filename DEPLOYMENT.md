# Panduan Deployment — Dapoer Bu Enong

Target: **Ubuntu Server 22.04/24.04**, domain (mis. `pesen.dapoerbuenong.id`), HTTPS, Docker, backup harian. Alternatif tanpa Docker (Node + PM2 + Nginx + Postgres native) juga dijelaskan di bagian akhir.

## 1. Prasyarat server

- VPS 2 vCPU / 2 GB RAM / 20 GB disk (minimal; 4 GB RAM disarankan untuk build).
- Domain A record → IP server.
- Port 80 & 443 terbuka di firewall; port 5432 & 3200 **tidak** dibuka ke publik.

## 2. Instal Docker & Compose

```bash
curl -fsSL https://get.docker.com | sh
sudo usermod -aG docker $USER && newgrp docker
docker --version && docker compose version
```

## 3. Unggah proyek & konfigurasi

```bash
sudo mkdir -p /opt/dapoer-bu-enong && sudo chown $USER:$USER /opt/dapoer-bu-enong
# salin proyek (git clone / scp / rsync tanpa node_modules, .next, .env)
cd /opt/dapoer-bu-enong
cp .env.example .env
nano .env
```

Nilai minimum produksi di `.env`:

```env
POSTGRES_DB=dapoer_bu_enong
POSTGRES_USER=dapoer
POSTGRES_PASSWORD=<password acak kuat>
SESSION_SECRET=<string acak 64 hex: openssl rand -hex 32>
NEXT_PUBLIC_SITE_URL=https://pesen.dapoerbuenong.id
SHOW_DEMO_ACCOUNTS=false
STORAGE_DRIVER=local
MAX_UPLOAD_MB=5
# Opsional: WhatsApp Cloud API
WHATSAPP_PHONE_NUMBER_ID=
WHATSAPP_API_TOKEN=
WHATSAPP_VERIFY_TOKEN=<string acak>
# Opsional: S3
S3_ENDPOINT= S3_REGION= S3_BUCKET= S3_ACCESS_KEY_ID= S3_SECRET_ACCESS_KEY= S3_PUBLIC_URL=
```

> Jangan pernah commit `.env`. Batasi izin: `chmod 600 .env`.

## 4. Build & jalankan

```bash
docker compose up -d --build
docker compose ps
docker compose logs -f app      # tunggu "Ready" / migrasi selesai
curl -s http://127.0.0.1:3200/api/v1/health
```

Container `app` otomatis menjalankan `prisma migrate deploy` sebelum start.

### Isi data awal

Pilihan A — demo (untuk uji coba):

```bash
docker compose exec app npm run db:seed
```

Pilihan B — produksi bersih (tanpa transaksi demo):

```bash
# daftar akun admin + pengaturan default dibuat oleh seed; untuk produksi bersih:
docker compose exec app npx prisma db execute --stdin <<< "INSERT INTO business_settings (id) VALUES ('default') ON CONFLICT (id) DO NOTHING;"
docker compose exec app npm run admin:create -- --email admin@dapoerbuenong.id --password "<password kuat>" --name "Admin Dapoer"
```

Lalu lengkapi dari dashboard: Pengaturan (nama, alamat, WhatsApp, jam, hari libur, rekening, QRIS, zona pengiriman), Kategori, Produk (+ foto), Bahan baku, Resep, Supplier.

> `npm run admin:create` memperbarui akun jika email sudah ada. Untuk membuat kasir/dapur/kurir, gunakan seed (lalu ganti kata sandi) atau minta admin memperbarui hash; UI manajemen pengguna belum disediakan.

## 5. Nginx + HTTPS

Opsi A — profil `proxy` di Compose:

```bash
mkdir -p deploy/certs
# 1) Terbitkan sertifikat (contoh certbot standalone sebelum Nginx jalan)
sudo apt install -y certbot
sudo certbot certonly --standalone -d pesen.dapoerbuenong.id --email admin@dapoerbuenong.id --agree-tos
sudo cp /etc/letsencrypt/live/pesen.dapoerbuenong.id/fullchain.pem deploy/certs/
sudo cp /etc/letsencrypt/live/pesen.dapoerbuenong.id/privkey.pem deploy/certs/
# 2) Sesuaikan domain di deploy/nginx.conf, lalu:
docker compose --profile proxy up -d
```

Opsi B — Nginx di host (apt):

```bash
sudo apt install -y nginx
sudo cp deploy/nginx.conf /etc/nginx/sites-available/dapoer-bu-enong
# ganti "server app:3200" menjadi "server 127.0.0.1:3200" dan sesuaikan path sertifikat
sudo ln -s /etc/nginx/sites-available/dapoer-bu-enong /etc/nginx/sites-enabled/
sudo nginx -t && sudo systemctl reload nginx
```

Verifikasi: `https://pesen.dapoerbuenong.id` → beranda; `/admin/login` → login staf; `/kitchen` → KDS.
Catatan SSE: blok `location = /api/v1/realtime` sudah `proxy_buffering off` dan timeout 1 jam agar Kitchen Display realtime tidak terputus.

Perbarui sertifikat otomatis (cron):

```bash
0 3 * * * certbot renew --quiet --deploy-hook "cp /etc/letsencrypt/live/pesen.dapoerbuenong.id/*.pem /opt/dapoer-bu-enong/deploy/certs/ && docker compose -f /opt/dapoer-bu-enong/docker-compose.yml exec nginx nginx -s reload"
```

## 6. Backup & restore

`deploy/backup.sh` mendump PostgreSQL (gzip), mengarsipkan volume `uploads`, dan menghapus backup > 14 hari.

```bash
chmod +x deploy/backup.sh
# cron harian 02:30 WIB
crontab -e
30 2 * * * cd /opt/dapoer-bu-enong && ./deploy/backup.sh >> /var/log/dbe-backup.log 2>&1
```

Restore:

```bash
# Hentikan app agar tidak ada penulisan
docker compose stop app
gunzip -c /var/backups/dapoer-bu-enong/db-YYYYMMDD-HHMMSS.sql.gz | docker compose exec -T db psql -U dapoer -d dapoer_bu_enong
docker compose start app
# Uploads:
docker run --rm -v dapoer-bu-enong_uploads:/data -v /var/backups/dapoer-bu-enong:/backup alpine sh -c "rm -rf /data/* && tar xzf /backup/uploads-YYYYMMDD-HHMMSS.tar.gz -C /data"
```

Uji restore secara berkala ke database terpisah (`dapoer_bu_enong_restore`).

## 7. Integrasi eksternal (opsional)

### WhatsApp Business Cloud API
1. Buat aplikasi di Meta for Developers → tambahkan WhatsApp → catat **Phone number ID** dan **permanent access token**.
2. Isi `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_API_TOKEN`, `WHATSAPP_VERIFY_TOKEN` di `.env`; `docker compose up -d app`.
3. Di Meta → Configuration → Webhook: URL `https://pesen.dapoerbuenong.id/api/v1/integrations/whatsapp/webhook`, verify token sama dengan `WHATSAPP_VERIFY_TOKEN`, subscribe field `messages`.
4. Jika memakai template resmi: set `WHATSAPP_USE_TEMPLATE=true` dan samakan nama template (`WHATSAPP_TEMPLATE_ORDER`, `WHATSAPP_TEMPLATE_PAYMENT`, `WHATSAPP_TEMPLATE_DEFAULT`) dengan yang disetujui Meta.
5. Uji di `/admin/notifications` → **Kirim Uji**, dan pantau **Log WhatsApp**.

Tanpa konfigurasi di atas, sistem tetap berjalan dengan log berstatus `SKIPPED` dan tautan `wa.me` (click-to-chat).

### S3-compatible storage (MinIO / AWS S3 / Wasabi)
Set `STORAGE_DRIVER=s3`, isi `S3_ENDPOINT`, `S3_REGION`, `S3_BUCKET`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`, dan `S3_PUBLIC_URL` (base URL publik bucket). Bucket harus dapat diakses untuk unggah/unduh sesuai kebijakan Anda.

### Payment gateway
`PAYMENT_GATEWAY=manual` (default) — belum ada adapter aktif. Untuk mengaktifkan Xendit/Midtrans di masa depan: tambahkan SDK & logika di `src/lib/payment-service.ts` mengikuti pola adapter yang ada, gunakan env `PAYMENT_GATEWAY_SECRET_KEY`, dan tambahkan endpoint webhook pembayaran.

## 8. Alternatif tanpa Docker (Node + PM2 + Nginx)

```bash
# Node 22 LTS + PostgreSQL 16 + build tools untuk pdfkit
sudo apt install -y curl git build-essential postgresql nginx
sudo -u postgres createuser -P dapoer && sudo -u postgres createdb -O dapoer dapoer_bu_enong
# install Node 22 via nvm/nodesource, lalu:
cd /opt/dapoer-bu-enong
npm ci
cp .env.example .env && nano .env
npx prisma migrate deploy
npm run build
npm install -g pm2
pm2 start "npm start" --name dapoer-bu-enong --cwd /opt/dapoer-bu-enong
pm2 save && pm2 startup
# Nginx host: gunakan deploy/nginx.conf (ganti upstream ke 127.0.0.1:3200) + sertifikat certbot
```

## 9. Daftar periksa pasca-deploy

- [ ] `/api/v1/health` → `{"status":"ok","db":"ok"}`
- [ ] HTTPS aktif & HTTP redirect ke HTTPS
- [ ] `/admin/login` dapat diakses; blok akun demo tidak tampil (`SHOW_DEMO_ACCOUNTS=false`)
- [ ] Ganti sandi admin; buat akun staf lain sesuai kebutuhan
- [ ] Isi Pengaturan Bisnis & Zona Pengiriman, unggah logo/banner/foto produk asli
- [ ] Uji pesanan online end-to-end dari ponsel (checkout → tracking → KDS → pengiriman → selesai)
- [ ] Uji POS & cetak struk, cetak invoice
- [ ] Cek suara KDS di browser perangkat dapur
- [ ] Backup manual sekali & uji restore
- [ ] Siapkan monitoring (uptime health check, disk, log `docker compose logs app`)
- [ ] Rotasi `.env` bila ada kebocoran; jangan pernah commit `.env`
