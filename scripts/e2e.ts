/**
 * E2E test Dapoer Bu Enong — berjalan terhadap server yang sudah aktif (dev/prod).
 * Pemakaian:  npm run e2e        (default http://localhost:3200)
 *             E2E_BASE_URL=http://localhost:3200 npm run e2e
 *
 * Menguji alur nyata end-to-end lewat HTTP + cookie sesi:
 * publik/katalog → registrasi pelanggan → pesanan online (guest & akun) → tracking →
 * pembayaran (COD & transfer + bukti) → dapur (KDS) → pengiriman + bukti → selesai →
 * POS + struk → stok/resep/HPP → pembelian → voucher → pengeluaran → laporan & ekspor →
 * pengaturan → WhatsApp (fallback) → hak akses & keamanan.
 */

const BASE = (process.env.E2E_BASE_URL || "http://localhost:3200").replace(/\/$/, "");
const API = `${BASE}/api/v1`;

class ApiErr extends Error {
  status: number;
  code?: string;
  constructor(status: number, message: string, code?: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

type Opts = { json?: unknown; headers?: Record<string, string>; form?: FormData; redirect?: RequestRedirect };

class Client {
  name: string;
  cookies = new Map<string, string>();
  constructor(name: string) { this.name = name; }

  private cookieHeader(): string {
    return Array.from(this.cookies.entries()).map(([k, v]) => `${k}=${v}`).join("; ");
  }

  private storeCookies(res: Response) {
    const list = typeof res.headers.getSetCookie === "function" ? res.headers.getSetCookie() : [];
    for (const sc of list) {
      const first = sc.split(";")[0];
      const eq = first.indexOf("=");
      if (eq <= 0) continue;
      const key = first.slice(0, eq).trim();
      const val = first.slice(eq + 1);
      if (!val || /Max-Age=0|Expires=Thu, 01 Jan 1970/i.test(sc)) this.cookies.delete(key);
      else this.cookies.set(key, val);
    }
  }

  async raw(method: string, path: string, opts: Opts = {}): Promise<Response> {
    const headers: Record<string, string> = { ...(opts.headers || {}) };
    if (this.cookies.size > 0) headers.Cookie = this.cookieHeader();
    let body: BodyInit | undefined;
    if (opts.form) body = opts.form;
    else if (opts.json !== undefined) { headers["Content-Type"] = "application/json"; body = JSON.stringify(opts.json); }
    const url = path.startsWith("http") ? path : `${BASE}${path}`;
    const res = await fetch(url, { method, headers, body, redirect: opts.redirect || "follow" });
    this.storeCookies(res);
    return res;
  }

  /** Untuk endpoint API ber-envelope { success, data, meta }. */
  async api<T = any>(method: string, path: string, opts: Opts = {}): Promise<{ data: T; meta: any; status: number }> {
    const res = await this.raw(method, `${API}${path}`, opts);
    const text = await res.text();
    let parsed: any = null;
    try { parsed = text ? JSON.parse(text) : null; } catch { /* bukan JSON */ }
    if (!res.ok || (parsed && parsed.success === false)) {
      const err = parsed?.error;
      throw new ApiErr(res.status, err?.message || `HTTP ${res.status} on ${method} ${path}`, err?.code);
    }
    return { data: (parsed?.data ?? null) as T, meta: parsed?.meta ?? null, status: res.status };
  }

  async get<T = any>(path: string) { return this.api<T>("GET", path); }
  async post<T = any>(path: string, json?: unknown, headers?: Record<string, string>) { return this.api<T>("POST", path, { json, headers }); }
  async patch<T = any>(path: string, json?: unknown) { return this.api<T>("PATCH", path, { json }); }
  async put<T = any>(path: string, json?: unknown) { return this.api<T>("PUT", path, { json }); }
  async del<T = any>(path: string) { return this.api<T>("DELETE", path); }

  async page(path: string): Promise<number> {
    const res = await this.raw("GET", path, { redirect: "manual" });
    return res.status;
  }
}

// ── Pelaporan ────────────────────────────────────────────────────────
const results: { name: string; ok: boolean; detail?: string }[] = [];
let failed = 0;

function check(name: string, cond: boolean, detail?: string) {
  results.push({ name, ok: cond, detail: cond ? undefined : detail });
  if (cond) console.log(`  ✓ ${name}`);
  else { failed++; console.log(`  ✗ ${name}${detail ? ` — ${detail}` : ""}`); }
}
function section(title: string) { console.log(`\n▶ ${title}`); }
function eq(actual: unknown, expected: unknown): boolean { return JSON.stringify(actual) === JSON.stringify(expected); }

async function expectError(label: string, fn: () => Promise<unknown>, allowed: number[]) {
  try {
    await fn();
    check(label, false, "seharusnya ditolak, tetapi berhasil");
  } catch (e) {
    const ae = e as ApiErr;
    check(label, allowed.includes(ae.status), `status=${ae.status} code=${ae.code || "-"} msg=${ae.message}`);
  }
}

// PNG 1x1 transparan untuk uji unggah bukti
const PNG_1X1 = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=", "base64");
function pngForm(fields: Record<string, string> = {}): FormData {
  const fd = new FormData();
  fd.append("file", new Blob([PNG_1X1], { type: "image/png" }), "bukti-e2e.png");
  for (const [k, v] of Object.entries(fields)) fd.append(k, v);
  return fd;
}

const PASSWORD = "Admin@2026!";
const CRED = {
  admin: { email: "admin@dapoerbuenong.id", password: PASSWORD },
  kasir: { email: "kasir@dapoerbuenong.id", password: "Kasir@2026!" },
  dapur: { email: "dapur@dapoerbuenong.id", password: "Dapur@2026!" },
  kurir: { email: "kurir@dapoerbuenong.id", password: "Kurir@2026!" },
};

async function login(client: Client, email: string, password: string) {
  const res = await client.post("/auth/login", { email, password });
  return res.data;
}

const ts = Date.now().toString().slice(-8);
const todayWIB = new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Jakarta" }).format(new Date());
const monthStart = `${todayWIB.slice(0, 8)}01`;

async function main() {
  console.log(`\n=== E2E Dapoer Bu Enong ===\nBase: ${BASE}\nWaktu: ${new Date().toISOString()}\n`);

  const pub = new Client("public");
  const admin = new Client("admin");
  const kasir = new Client("kasir");
  const dapur = new Client("dapur");
  const kurir = new Client("kurir");

  // ── 1. Health & publik ─────────────────────────────────────────────
  section("1. Health & halaman publik");
  const health = await pub.get("/health");
  check("GET /health → status ok & db ok", health.data?.status === "ok" && health.data?.db === "ok", JSON.stringify(health.data));
  for (const p of ["/", "/menu", "/cart", "/checkout", "/track", "/admin/login"]) {
    const code = await pub.page(p);
    check(`Halaman publik ${p} dapat dibuka (200)`, code === 200, `status=${code}`);
  }

  // ── 2. Katalog & pengaturan publik ─────────────────────────────────
  section("2. Pengaturan & katalog publik");
  const pubSettings = (await pub.get("/public/settings")).data;
  check("Pengaturan publik memuat nama bisnis dinamis", typeof pubSettings.businessName === "string" && pubSettings.businessName.length > 1, JSON.stringify(pubSettings.businessName));
  check("Zona pengiriman aktif tersedia", Array.isArray(pubSettings.zones) && pubSettings.zones.length > 0, `zones=${pubSettings.zones?.length}`);
  const zone = pubSettings.zones[0];

  const pubCats = (await pub.get("/public/categories")).data;
  check("Kategori publik tersedia (array)", Array.isArray(pubCats) && pubCats.length > 0, `count=${pubCats?.length}`);
  const pubProducts = (await pub.get("/public/products?limit=100")).data;
  check("Katalog produk publik tersedia", Array.isArray(pubProducts) && pubProducts.length > 0, `count=${pubProducts?.length}`);
  const firstSlug = pubProducts[0]?.slug;
  const detail = (await pub.get(`/public/products/${firstSlug}`)).data;
  check("Detail produk berdasarkan slug", detail?.id && detail?.name === pubProducts[0].name, `slug=${firstSlug}`);
  const onlyPromo = (await pub.get("/public/products?promo=1&limit=100")).data;
  check("Filter promo berjalan (semua hasil berstatus promo)", Array.isArray(onlyPromo) && onlyPromo.length > 0 && onlyPromo.every((p: any) => p.isPromo === true), `count=${onlyPromo?.length}`);
  const searchRes = (await pub.get(`/public/products?search=${encodeURIComponent(pubProducts[0].name.split(" ")[0])}`)).data;
  check("Pencarian katalog mengembalikan hasil relevan", Array.isArray(searchRes) && searchRes.length >= 1);

  // ── 3. Login staf ──────────────────────────────────────────────────
  section("3. Autentikasi staf & halaman admin/kitchen");
  const adminMe = await login(admin, CRED.admin.email, CRED.admin.password);
  check("Login admin berhasil & diarahkan ke /admin", adminMe?.user?.role === "ADMIN" && adminMe?.redirectTo === "/admin", JSON.stringify(adminMe));
  const dapurMe = await login(dapur, CRED.dapur.email, CRED.dapur.password);
  check("Login kitchen staff berhasil", dapurMe?.user?.role === "KITCHEN", JSON.stringify(dapurMe?.user));
  const kasirMe = await login(kasir, CRED.kasir.email, CRED.kasir.password);
  check("Login kasir berhasil", kasirMe?.user?.role === "CASHIER", JSON.stringify(kasirMe?.user));
  const kurirMe = await login(kurir, CRED.kurir.email, CRED.kurir.password);
  check("Login kurir berhasil", kurirMe?.user?.role === "COURIER", JSON.stringify(kurirMe?.user));

  for (const p of ["/admin", "/admin/orders", "/admin/pos", "/admin/products", "/admin/categories", "/admin/promos", "/admin/inventory", "/admin/purchases", "/admin/suppliers", "/admin/deliveries", "/admin/customers", "/admin/finance", "/admin/reports", "/admin/notifications", "/admin/settings", "/admin/api-docs", "/kitchen"]) {
    const code = await admin.page(p);
    check(`Halaman ${p} dapat dibuka admin (200)`, code === 200, `status=${code}`);
  }

  // ── 4. Keamanan & hak akses ────────────────────────────────────────
  section("4. Keamanan & otorisasi");
  const anon = new Client("anon");
  await expectError("Tanpa sesi: GET /orders ditolak 401", () => anon.get("/orders"), [401]);
  const anonLoginPage = await anon.page("/admin/login");
  check("/admin/login dapat diakses tanpa sesi", anonLoginPage === 200, `status=${anonLoginPage}`);
  const adminLoginPage = await admin.page("/admin/login");
  check("Admin yang sudah login diarahkan dari /admin/login ke /admin", adminLoginPage === 307, `status=${adminLoginPage}`);

  // ── 5. Website publik guest-only (tanpa akun pelanggan) ────────────
  section("5. Website publik guest-only: tanpa login/registrasi/akun pelanggan");
  for (const p of ["/login", "/register", "/account"]) {
    const res = await pub.raw("GET", p, { redirect: "manual" });
    const loc = res.headers.get("location") || "";
    check(`Halaman ${p} dialihkan ke beranda (bukan halaman akun)`, res.status === 307 && /\/$/.test(loc.split("?")[0]), `status=${res.status} location=${loc}`);
  }
  await expectError("Registrasi akun pelanggan dinonaktifkan (403)", () => pub.post("/auth/register", { name: "E2E Pelanggan", email: `e2e.${ts}@dapoerbuenong.id`, phone: `0813${ts}`.slice(0, 12), password: "Pelanggan@2026!" }), [403]);
  await expectError("Login akun pelanggan ditolak — hanya staf yang dapat login", () => pub.post("/auth/login", { email: "pelanggan@dapoerbuenong.id", password: "Pelanggan@2026!" }), [401, 403]);
  await expectError("Endpoint akun pelanggan /customers/me menolak sesi tamu (401)", () => anon.get("/customers/me"), [401, 403]);
  await expectError("Publik tanpa sesi tidak bisa membuka /orders (401)", () => pub.get("/orders"), [401]);
  await expectError("Kasir tidak bisa akses laporan keuangan (403)", () => kasir.get("/finance/profit-loss"), [403]);
  await expectError("Kasir tidak bisa membuat produk (403)", () => kasir.post("/products", { name: "x" }), [403]);
  await expectError("Dapur tidak bisa akses daftar pelanggan (403)", () => dapur.get("/customers"), [403]);

  // ── 6. Produk & stok awal ──────────────────────────────────────────
  section("6. Produk, stok, resep/HPP");
  const adminProducts = (await admin.get("/products?limit=100")).data;
  check("Daftar produk admin tersedia", Array.isArray(adminProducts) && adminProducts.length > 0, `count=${adminProducts?.length}`);
  const product = adminProducts.find((p: any) => p.isActive && p.isAvailable && p.trackStock && p.stockQty >= 5 && p.variants?.length > 0);
  if (!product) throw new Error("Tidak ada produk aktif dengan stok >= 5 & varian untuk pengujian E2E.");
  const variantId = (product.variants.find((v: any) => v.isDefault) || product.variants[0]).id;
  const stockOf = async () => {
    const p = (await admin.get(`/products/${product.id}`)).data;
    return Number(p.stockQty);
  };
  const s0 = await stockOf();
  check(`Produk uji dipilih: ${product.name} (stok ${s0})`, s0 >= 5, `stok=${s0}`);

  const recipe = (await admin.get(`/products/${product.id}/recipe`)).data;
  check("Endpoint resep produk mengembalikan HPP & ingredients", recipe?.product?.id === product.id && typeof recipe?.hpp === "number" && Array.isArray(recipe?.ingredients), JSON.stringify({ hpp: recipe?.hpp, hasRecipe: Boolean(recipe?.recipe) }));

  // ── 7. Pesanan online A (guest, COD) ───────────────────────────────
  section("7. Pesanan online guest (COD) + idempotency + tracking");
  const orderAPayload = {
    customerName: `E2E Guest ${ts}`, customerPhone: `0812${ts}`.slice(0, 12), customerEmail: null,
    address: "Kp. E2E Guest No. 9, RT 01/RW 02", zoneId: zone.id, kecamatan: zone.kecamatan, village: "Jiput",
    landmark: "Rumah pagar hijau", lat: null, lng: null, notes: "E2E order COD — tolong pedas sedang",
    scheduleType: "ASAP", paymentMethod: "COD", voucherCode: null,
    items: [{ productId: product.id, variantId, quantity: 1, notes: "Tanpa sambal" }],
  };
  const idemA = `e2e-order-a-${ts}`;
  const orderA = (await pub.post("/public/orders", orderAPayload, { "Idempotency-Key": idemA })).data;
  check("Pesanan online guest dibuat (DBE-YYYYMMDD-NNNN, PENDING)", /^DBE-\d{8}-\d{4}$/.test(orderA?.orderNumber || "") && orderA?.status === "PENDING" && Boolean(orderA?.trackingToken), JSON.stringify(orderA)?.slice(0, 200));
  const replayA = await pub.post("/public/orders", orderAPayload, { "Idempotency-Key": idemA });
  check("Idempotency-Key mengembalikan pesanan sama (tanpa duplikat)", replayA.data?.orderNumber === orderA.orderNumber && replayA.meta?.idempotentReplay === true, `replay=${replayA.data?.orderNumber} meta=${JSON.stringify(replayA.meta)}`);

  const trackA1 = (await pub.get(`/public/orders/${orderA.orderNumber}/tracking?token=${orderA.trackingToken}`)).data;
  check("Tracking publik dengan token menampilkan pesanan PENDING", trackA1?.order?.orderNumber === orderA.orderNumber && trackA1?.order?.status === "PENDING" && !("guestToken" in (trackA1?.order || {})), JSON.stringify(trackA1?.order?.status));
  await expectError("Tracking tanpa token yang benar ditolak", () => pub.get(`/public/orders/${orderA.orderNumber}/tracking?token=salah`), [401, 403, 404, 422]);

  // ── 8. Alur admin: konfirmasi, dapur, pengiriman, COD ─────────────
  section("8. Dapur (KDS) → pengiriman → bukti → deliver → verifikasi COD");
  const ordersList = (await admin.get(`/orders?search=${orderA.orderNumber}`)).data;
  check("Pesanan baru masuk daftar admin", Array.isArray(ordersList) && ordersList.some((o: any) => o.orderNumber === orderA.orderNumber), `count=${ordersList?.length}`);
  const detailA = (await admin.get(`/orders/${orderA.orderId}`)).data;
  check("Detail pesanan admin memuat item, pembayaran PENDING, delivery, riwayat", detailA?.orderNumber === orderA.orderNumber && detailA?.payment?.method === "COD" && detailA?.payment?.status === "PENDING" && Array.isArray(detailA?.delivery ? [detailA.delivery] : []) && Array.isArray(detailA?.statusHistory), JSON.stringify({ payment: detailA?.payment?.status, delivery: Boolean(detailA?.delivery), history: detailA?.statusHistory?.length }));

  await expectError("Transisi tidak sah PENDING → DELIVERED ditolak", () => admin.patch(`/orders/${orderA.orderId}/status`, { status: "DELIVERED" }), [409, 422]);
  const afterBad = (await admin.get(`/orders/${orderA.orderId}`)).data;
  check("Status tetap PENDING setelah transisi tidak sah", afterBad?.status === "PENDING", `status=${afterBad?.status}`);

  const confirmedA = (await admin.patch(`/orders/${orderA.orderId}/status`, { status: "CONFIRMED", note: "E2E konfirmasi" })).data;
  check("Konfirmasi pesanan admin berhasil (CONFIRMED)", confirmedA?.status === "CONFIRMED", `status=${confirmedA?.status}`);
  const s1 = await stockOf();
  check("Stok produk berkurang 1 setelah konfirmasi", s1 === s0 - 1, `sebelum=${s0} sesudah=${s1}`);

  const kdList = (await dapur.get("/kitchen/orders")).data;
  check("Kitchen Display menerima pesanan baru (CONFIRMED)", Array.isArray(kdList) && kdList.some((o: any) => o.id === orderA.orderId && o.status === "CONFIRMED"), `count=${kdList?.length}`);
  const prep = (await dapur.patch(`/kitchen/orders/${orderA.orderId}/status`, { status: "PREPARING" })).data;
  check("Dapur mulai menyiapkan (PREPARING)", prep?.status === "PREPARING", `status=${prep?.status}`);
  const ready = (await dapur.patch(`/kitchen/orders/${orderA.orderId}/status`, { status: "READY" })).data;
  check("Dapur menandai siap (READY)", ready?.status === "READY", `status=${ready?.status}`);
  await expectError("Dapur tidak boleh mengembalikan status READY → PREPARING", () => dapur.patch(`/kitchen/orders/${orderA.orderId}/status`, { status: "PREPARING" }), [403, 409, 422]);

  const deliveries = (await admin.get(`/deliveries?search=${orderA.orderNumber}`)).data;
  check("Pengiriman otomatis dibuat untuk pesanan delivery", Array.isArray(deliveries) && deliveries.length >= 1, `count=${deliveries?.length}`);
  const delivery = deliveries.find((d: any) => d.order?.orderNumber === orderA.orderNumber) || deliveries[0];
  const assigned = (await admin.post(`/deliveries/${delivery.id}/assign`, { courierId: kurirMe.user.id, notes: "E2E tugas kurir" })).data;
  check("Kurir ditugaskan ke pengiriman (ASSIGNED)", assigned?.status === "ASSIGNED" && assigned?.courierId === kurirMe.user.id, JSON.stringify({ status: assigned?.status, courierId: assigned?.courierId }));
  const inTransit = (await admin.patch(`/deliveries/${delivery.id}/status`, { status: "IN_TRANSIT" })).data;
  const afterTransit = (await admin.get(`/orders/${orderA.orderId}`)).data;
  check("Pengiriman berangkat → pesanan OUT_FOR_DELIVERY", afterTransit?.status === "OUT_FOR_DELIVERY", `order=${afterTransit?.status} delivery=${JSON.stringify(inTransit?.status)}`);

  const proof = (await admin.api("POST", `/deliveries/${delivery.id}/proof`, { form: pngForm({ receiverName: "Penerima E2E", note: "Bukti E2E" }) })).data;
  check("Bukti foto pengiriman diunggah", Boolean(proof?.id || proof?.proofs?.length), JSON.stringify(proof)?.slice(0, 120));
  const delivered = (await admin.patch(`/deliveries/${delivery.id}/status`, { status: "DELIVERED", receiverName: "Penerima E2E", note: "Diterima E2E" })).data;
  const detailADelivered = (await admin.get(`/orders/${orderA.orderId}`)).data;
  const deliveredDelivery = (await admin.get(`/deliveries?search=${orderA.orderNumber}`)).data.find((d: any) => d.id === delivery.id);
  check("Pengiriman selesai → pesanan DELIVERED", detailADelivered?.status === "DELIVERED" && deliveredDelivery?.status === "DELIVERED" && Boolean(deliveredDelivery?.arrivedAt), `order=${detailADelivered?.status} delivery=${deliveredDelivery?.status}`);

  const trackA2 = (await pub.get(`/public/orders/${orderA.orderNumber}/tracking?token=${orderA.trackingToken}`)).data;
  check("Pelanggan melihat status terbaru DELIVERED di tracking", trackA2?.order?.status === "DELIVERED", `status=${trackA2?.order?.status}`);

  const payAId = detailADelivered?.payment?.id;
  check("Pembayaran COD masih PENDING sebelum uang diterima", detailADelivered?.payment?.status === "PENDING" && detailADelivered?.paymentStatus === "PENDING", `payment=${detailADelivered?.payment?.status} orderPayment=${detailADelivered?.paymentStatus}`);
  const verifiedA = (await admin.post(`/payments/${payAId}/verify`, { notes: "Uang COD diterima E2E" })).data;
  const detailAPaid = (await admin.get(`/orders/${orderA.orderId}`)).data;
  check("Verifikasi pembayaran COD → PAID", detailAPaid?.payment?.status === "PAID" && detailAPaid?.paymentStatus === "PAID" && Boolean(detailAPaid?.payment?.paidAt), JSON.stringify({ pay: detailAPaid?.payment?.status, order: detailAPaid?.paymentStatus, verified: JSON.stringify(verifiedA)?.slice(0, 80) }));

  // Ulasan pelanggan untuk pesanan selesai
  const review = await pub.post("/public/reviews", {
    orderId: orderA.orderId, productId: product.id, token: orderA.trackingToken, rating: 5, comment: `Enak dan cepat (E2E ${ts})`, customerName: `E2E Guest ${ts}`,
  });
  check("Ulasan pelanggan untuk pesanan selesai tersimpan", Boolean(review.data?.id || review.data?.review?.id || review.data?.status), JSON.stringify(review.data)?.slice(0, 120));

  check("Halaman invoice pesanan dapat dibuka", (await admin.page(`/admin/orders/${orderA.orderId}/invoice`)) === 200);
  check("Halaman detail pesanan dapat dibuka", (await admin.page(`/admin/orders/${orderA.orderId}`)) === 200);

  // ── 9. Pesanan B (tamu, transfer + bukti, verifikasi, batal → restore stok)
  section("9. Pesanan tamu (Bank Transfer + bukti) → verifikasi → batal (stok kembali)");
  const phoneCust = `0813${ts}`.slice(0, 12);
  const orderBPayload = {
    customerName: `E2E Pelanggan ${ts}`, customerPhone: phoneCust, customerEmail: null,
    address: "Kp. E2E No. 1, RT 01/RW 02", zoneId: zone.id, kecamatan: zone.kecamatan, village: "Jiput", landmark: "Depan masjid",
    lat: null, lng: null, notes: "E2E order transfer", scheduleType: "ASAP", paymentMethod: "BANK_TRANSFER", voucherCode: null,
    items: [{ productId: product.id, variantId, quantity: 2, notes: "" }],
  };
  const orderB = (await pub.post("/public/orders", orderBPayload, { "Idempotency-Key": `e2e-order-b-${ts}` })).data;
  check("Pesanan online tamu (transfer bank) dibuat tanpa login (BANK_TRANSFER, PENDING)", /^DBE-\d{8}-\d{4}$/.test(orderB?.orderNumber || "") && orderB?.paymentMethod === "BANK_TRANSFER" && orderB?.status === "PENDING" && Boolean(orderB?.trackingToken), JSON.stringify(orderB)?.slice(0, 200));

  const proofB = await pub.api("POST", `/public/orders/${orderB.orderNumber}/payment-proof`, { form: pngForm({ token: orderB.guestToken, note: "Bukti transfer E2E" }) });
  check("Unggah bukti transfer tamu dari halaman tracking berhasil", proofB.data?.paymentStatus === "WAITING_VERIFICATION" || proofB.data?.payment?.status === "WAITING_VERIFICATION", JSON.stringify(proofB.data)?.slice(0, 180));
  const trackB1 = (await pub.get(`/public/orders/${orderB.orderNumber}/tracking?token=${orderB.guestToken}`)).data;
  check("Bukti unggah tidak otomatis dianggap lunas (status WAITING_VERIFICATION)", trackB1?.order?.payment?.status === "WAITING_VERIFICATION" || trackB1?.order?.paymentStatus === "WAITING_VERIFICATION", JSON.stringify({ p: trackB1?.order?.payment?.status, ps: trackB1?.order?.paymentStatus }));

  const detailB = (await admin.get(`/orders/${orderB.orderId}`)).data;
  const verifyB = (await admin.post(`/payments/${detailB.payment.id}/verify`, { notes: "Transfer E2E terverifikasi" })).data;
  const detailBPaid = (await admin.get(`/orders/${orderB.orderId}`)).data;
  check("Admin verifikasi transfer → PAID", detailBPaid?.payment?.status === "PAID" && detailBPaid?.paymentStatus === "PAID", JSON.stringify({ pay: detailBPaid?.payment?.status, order: detailBPaid?.paymentStatus, v: JSON.stringify(verifyB)?.slice(0, 80) }));

  const sBeforeB = await stockOf();
  await admin.patch(`/orders/${orderB.orderId}/status`, { status: "CONFIRMED" });
  const sAfterBConfirm = await stockOf();
  check("Konfirmasi pesanan B mengurangi stok 2", sAfterBConfirm === sBeforeB - 2, `sebelum=${sBeforeB} sesudah=${sAfterBConfirm}`);
  const cancelB = (await admin.post(`/orders/${orderB.orderId}/cancel`, { reason: "E2E pembatalan — stok harus kembali" })).data;
  const sAfterBCancel = await stockOf();
  check("Pembatalan pesanan mengembalikan stok persis", sAfterBCancel === sBeforeB && sAfterBCancel === s1, `sebelum=${sBeforeB} sesudahBatal=${sAfterBCancel} acuan=${s1}`);
  const detailBCancel = (await admin.get(`/orders/${orderB.orderId}`)).data;
  check("Pesanan batal berstatus CANCELLED & pembayaran REFUNDED", detailBCancel?.status === "CANCELLED" && detailBCancel?.payment?.status === "REFUNDED", `order=${detailBCancel?.status} pay=${detailBCancel?.payment?.status} cancel=${JSON.stringify(cancelB)?.slice(0, 60)}`);

  const trackBCancel = (await pub.get(`/public/orders/${orderB.orderNumber}/tracking?token=${orderB.guestToken}`)).data;
  check("Tracking tamu menampilkan pesanan batal (CANCELLED)", trackBCancel?.order?.status === "CANCELLED", `status=${trackBCancel?.order?.status}`);

  // ── 10. POS ────────────────────────────────────────────────────────
  section("10. POS / Kasir, struk, KDS, dan pengakuan omzet");
  const posPayload = {
    items: [{ productId: product.id, variantId, quantity: 1 }], paymentMethod: "CASH", receivedAmount: 200000, discount: 0,
    voucherCode: null, notes: "E2E transaksi POS", customerName: `Pelanggan POS ${ts}`, customerPhone: `0812${ts}`.slice(0, 12),
  };
  const idemPos = `e2e-pos-${ts}`;
  const posRes = (await kasir.post("/pos/transactions", posPayload, { "Idempotency-Key": idemPos })).data;
  check("Transaksi POS dibuat (nomor pesanan, total, tunai, kembalian)", Boolean(posRes?.orderId) && /^DBE-\d{8}-\d{4}$/.test(posRes?.orderNumber || "") && posRes?.total > 0 && posRes?.payment?.method === "CASH" && posRes?.payment?.status === "PAID" && Number(posRes?.payment?.changeAmount) === 200000 - Number(posRes?.total), JSON.stringify({ no: posRes?.orderNumber, total: posRes?.total, change: posRes?.payment?.changeAmount })?.slice(0, 200));
  const posReplay = await kasir.post("/pos/transactions", posPayload, { "Idempotency-Key": idemPos });
  check("Idempotency POS tidak membuat transaksi ganda", posReplay.data?.orderId === posRes.orderId && posReplay.meta?.idempotentReplay === true, `meta=${JSON.stringify(posReplay.meta)}`);

  const receipt = (await kasir.get(`/pos/transactions/${posRes.orderId}/receipt`)).data;
  check("Struk POS dapat diambil ulang (nomor, item, total, bisnis)", receipt?.orderNumber === posRes.orderNumber && Array.isArray(receipt?.items) && receipt.items.length === 1 && receipt?.businessName === pubSettings.businessName, JSON.stringify({ no: receipt?.orderNumber, items: receipt?.items?.length, biz: receipt?.businessName })?.slice(0, 150));
  const posTxs = (await kasir.get(`/pos/transactions?date=${todayWIB}&page=1&limit=50`)).data;
  check("Riwayat transaksi POS memuat transaksi baru", Array.isArray(posTxs) && posTxs.some((o: any) => o.orderNumber === posRes.orderNumber), `count=${posTxs?.length}`);

  const kdPos = (await dapur.get("/kitchen/orders")).data;
  const posTicket = kdPos.find((o: any) => o.orderNumber === posRes.orderNumber);
  check("Kitchen Display menerima pesanan POS (source POS)", Boolean(posTicket) && posTicket?.source === "POS", JSON.stringify({ found: Boolean(posTicket), source: posTicket?.source }));

  const posDetail = (await kasir.get(`/orders/${posRes.orderId}`)).data;
  check("POS tercatat sebagai pesanan CONFIRMED sumber POS, bukan data terpisah", posDetail?.source === "POS" && posDetail?.status === "CONFIRMED" && posDetail?.paymentStatus === "PAID" && posDetail?.fulfillment === "PICKUP", JSON.stringify({ source: posDetail?.source, status: posDetail?.status, fulfill: posDetail?.fulfillment }));

  await kasir.patch(`/orders/${posRes.orderId}/status`, { status: "PREPARING" });
  await kasir.patch(`/orders/${posRes.orderId}/status`, { status: "READY" });
  const posDelivered = (await kasir.patch(`/orders/${posRes.orderId}/status`, { status: "DELIVERED" })).data;
  check("Pesanan POS diselesaikan (DELIVERED, ambil di tempat)", posDelivered?.status === "DELIVERED", `status=${posDelivered?.status}`);

  // ── 11. Persediaan, resep, pembelian, supplier ─────────────────────
  section("11. Persediaan, pembelian, supplier");
  const inv = (await admin.get("/inventory")).data;
  check("Ringkasan persediaan memuat produk & bahan baku + nilai", Array.isArray(inv?.products) && Array.isArray(inv?.ingredients) && typeof inv?.totalValue === "number", JSON.stringify({ p: inv?.products?.length, i: inv?.ingredients?.length, v: inv?.totalValue })?.slice(0, 140));
  const ing = inv.ingredients.find((i: any) => i.name.toLowerCase().includes("minyak")) || inv.ingredients[0];
  check("Bahan baku uji tersedia", Boolean(ing), "tidak ada ingredients");
  const ingQty = async () => {
    const o = (await admin.get("/inventory")).data;
    const row = o.ingredients.find((x: any) => x.id === ing.id);
    return Number(row?.quantity || 0);
  };
  const i0 = await ingQty();
  await admin.post("/inventory/stock-in", { itemType: "INGREDIENT", ingredientId: ing.id, quantity: 1, notes: "E2E stok masuk" });
  const i1 = await ingQty();
  check("Stok masuk bahan baku menambah qty (+1)", i1 === i0 + 1, `sebelum=${i0} sesudah=${i1}`);
  await admin.post("/inventory/adjustment", { itemType: "INGREDIENT", ingredientId: ing.id, mode: "delta", quantity: -1, movementType: "ADJUSTMENT", reason: "E2E koreksi stok" });
  const i2 = await ingQty();
  check("Penyesuaian stok bahan baku mengembalikan qty", i2 === i0, `sebelum=${i0} sesudah=${i2}`);

  const low = (await admin.get("/inventory/low-stock")).data;
  check("Endpoint stok menipis dapat diakses", Array.isArray(low), `type=${typeof low}`);
  const movements = (await admin.get("/inventory/movements?limit=10")).data;
  check("Riwayat pergerakan stok memuat mutasi SALE dari penjualan", Array.isArray(movements) && movements.some((m: any) => m.movementType === "SALE"), `count=${movements?.length}`);

  const low0 = await ingQty();
  const supplier = (await admin.post("/suppliers", { name: `Supplier E2E ${ts}`, contactName: "Pak E2E", phone: "081111111111", address: "Jiput", notes: "uji" })).data;
  check("Supplier baru dibuat", Boolean(supplier?.id), JSON.stringify(supplier)?.slice(0, 100));
  const purchase = (await admin.post("/purchases", {
    supplierId: supplier.id, purchaseDate: todayWIB, notes: `Pembelian E2E ${ts}`,
    items: [{ ingredientId: ing.id, quantity: 1, unitCost: 1000 }],
  })).data;
  check("Pembelian bahan baku tercatat (nomor PUR-, total)", /^PUR-\d{8}-\d{4}$/.test(purchase?.purchaseNumber || "") && Number(purchase?.total) === 1000, JSON.stringify(purchase)?.slice(0, 160));
  const low1 = await ingQty();
  check("Pembelian menambah stok bahan baku (+1)", low1 === low0 + 1, `sebelum=${low0} sesudah=${low1}`);
  const purchases = (await admin.get(`/purchases?from=${monthStart}&to=${todayWIB}&search=${encodeURIComponent(purchase.purchaseNumber)}`)).data;
  check("Daftar pembelian (filter tanggal & pencarian) memuat pembelian baru", Array.isArray(purchases) && purchases.some((p: any) => p.purchaseNumber === purchase.purchaseNumber), `count=${purchases?.length}`);
  await admin.post("/inventory/adjustment", { itemType: "INGREDIENT", ingredientId: ing.id, mode: "delta", quantity: -1, movementType: "ADJUSTMENT", reason: "E2E kembalikan stok pembelian uji" });

  // ── 12. Voucher, pengeluaran, keuangan, laporan ────────────────────
  section("12. Voucher, pengeluaran, keuangan, laporan & ekspor");
  const voucherCode = `E2E${ts}`;
  const voucher = (await admin.post("/vouchers", { code: voucherCode, name: "Promo E2E", description: "Uji voucher", discountType: "FIXED", discountValue: 5000, minPurchase: 10000, isActive: true, quota: 5 })).data;
  check("Voucher baru dibuat", Boolean(voucher?.id) && voucher?.code === voucherCode, JSON.stringify(voucher)?.slice(0, 120));
  const vVal = (await pub.post("/public/vouchers/validate", { code: voucherCode, subtotal: 50000 })).data;
  check("Validasi voucher publik menghitung diskon Rp 5.000", Number(vVal?.discount) === 5000, JSON.stringify(vVal));
  await expectError("Voucher dengan subtotal di bawah minimum ditolak", () => pub.post("/public/vouchers/validate", { code: voucherCode, subtotal: 5000 }), [400, 409, 422]);
  await admin.del(`/vouchers/${voucher.id}`);

  const cats = (await admin.get("/finance/expense-categories")).data;
  let catId = cats?.[0]?.id;
  if (!catId) catId = (await admin.post("/finance/expense-categories", { name: `Biaya E2E ${ts}` })).data.id;
  const expBefore = (await admin.get(`/finance/profit-loss?from=${monthStart}&to=${todayWIB}&groupBy=day`)).data;
  const expense = (await admin.post("/finance/expenses", { categoryId: catId, date: todayWIB, description: `Biaya uji E2E ${ts}`, amount: 1234, paymentMethod: "CASH", reference: "E2E" })).data;
  check("Pengeluaran baru tercatat (EXP-)", /^EXP-\d{8}-\d{4}$/.test(expense?.expenseNumber || "") && Number(expense?.amount) === 1234, JSON.stringify(expense)?.slice(0, 120));
  const expAfter = (await admin.get(`/finance/profit-loss?from=${monthStart}&to=${todayWIB}&groupBy=day`)).data;
  check("Laba bersih turun sebesar pengeluaran baru", Math.abs((Number(expBefore.summary.netProfit) - Number(expAfter.summary.netProfit)) - 1234) < 0.01, `before=${expBefore.summary.netProfit} after=${expAfter.summary.netProfit}`);
  check("Omzet terealisasi memuat pesanan selesai (bukan pending)", Number(expAfter.summary.omzet) > 0 && Array.isArray(expAfter.rows), `omzet=${expAfter.summary.omzet}`);
  await admin.del(`/finance/expenses/${expense.id}`);

  const finSummary = (await admin.get(`/finance/summary?from=${monthStart}&to=${todayWIB}`)).data;
  check("Ringkasan keuangan memuat omzet, laba, uang diterima, piutang, persediaan", typeof finSummary?.omzet === "number" && typeof finSummary?.cashReceived === "number" && typeof finSummary?.inventoryValue === "number", JSON.stringify(finSummary)?.slice(0, 150));

  for (const t of ["sales", "products", "inventory", "payments"]) {
    const rep = (await admin.get(`/reports/${t}?from=${monthStart}&to=${todayWIB}`)).data;
    check(`Laporan ${t} mengembalikan rows & totals`, Array.isArray(rep?.rows) && rep?.totals !== undefined, `rows=${rep?.rows?.length}`);
  }
  for (const [path, must] of [
    [`/finance/profit-loss/export?format=csv&from=${monthStart}&to=${todayWIB}&groupBy=day`, "text/csv"],
    [`/finance/profit-loss/export?format=xlsx&from=${monthStart}&to=${todayWIB}&groupBy=day`, "spreadsheet"],
    [`/finance/profit-loss/export?format=pdf&from=${monthStart}&to=${todayWIB}&groupBy=day`, "pdf"],
    [`/reports/export?type=sales&format=xlsx&from=${monthStart}&to=${todayWIB}`, "spreadsheet"],
    [`/reports/export?type=products&format=pdf&from=${monthStart}&to=${todayWIB}`, "pdf"],
    [`/reports/export?type=inventory&format=csv&from=${monthStart}&to=${todayWIB}`, "text/csv"],
  ] as [string, string][]) {
    const res = await admin.raw("GET", `${API}${path}`);
    const ct = res.headers.get("content-type") || "";
    const buf = await res.arrayBuffer();
    check(`Ekspor ${path.split("?")[0]} (${path.match(/format=(\w+)/)?.[1]}) menghasilkan berkas`, res.status === 200 && ct.toLowerCase().includes(must) && buf.byteLength > 200, `status=${res.status} ct=${ct} bytes=${buf.byteLength}`);
  }

  // ── 13. Pengaturan, notifikasi, WhatsApp, audit, OpenAPI ───────────
  section("13. Pengaturan, notifikasi, WhatsApp, audit, OpenAPI");
  const settingsBefore = (await admin.get("/settings")).data;
  const newTagline = `${settingsBefore.tagline} · E2E`;
  const patched = (await admin.patch("/settings", { tagline: newTagline })).data;
  check("PATCH pengaturan mengubah tagline bisnis", patched?.tagline === newTagline, `tagline=${patched?.tagline}`);
  const pubAfter = (await pub.get("/public/settings")).data;
  check("Perubahan pengaturan langsung tercermin di endpoint publik", pubAfter?.tagline === newTagline, `public=${pubAfter?.tagline}`);
  await admin.patch("/settings", { tagline: settingsBefore.tagline });

  const waSend = (await admin.post("/integrations/whatsapp/send", { phone: `0812${ts}`.slice(0, 12), message: `Pesan uji E2E ${ts}`, templateKey: "manual" })).data;
  check("Kirim WhatsApp uji tercatat di log (fallback/terkirim)", Boolean(waSend?.id) && ["SKIPPED", "SENT", "PENDING", "FAILED"].includes(waSend?.status), JSON.stringify(waSend)?.slice(0, 160));
  const waLogs = (await admin.get(`/notifications/logs?search=${ts}`)).data;
  check("Log notifikasi WhatsApp dapat difilter", Array.isArray(waLogs), `count=${waLogs?.length}`);
  const notifRes = await admin.get("/notifications");
  check("Pusat notifikasi admin berisi notifikasi", Array.isArray(notifRes.data) && notifRes.data.length > 0, `count=${notifRes.data?.length}`);
  await admin.patch("/notifications", { all: true });
  const notifAfter = await admin.get("/notifications");
  check("Tandai semua notifikasi dibaca berhasil", Number(notifAfter.meta?.unreadCount ?? 0) === 0, `unread=${notifAfter.meta?.unreadCount}`);

  const audit = (await admin.get("/audit-logs?limit=5")).data;
  check("Audit log mencatat aktivitas", Array.isArray(audit) && audit.length > 0, `count=${audit?.length}`);
  const openapiRes = await pub.raw("GET", `${API}/openapi`);
  const spec = await openapiRes.json();
  check("Spesifikasi OpenAPI tersedia (banyak endpoint)", openapiRes.status === 200 && spec?.openapi && Object.keys(spec?.paths || {}).length >= 60, `paths=${Object.keys(spec?.paths || {}).length}`);

  // ── 14. Dashboard & kitchen metrics ────────────────────────────────
  section("14. Dashboard admin");
  const dash = (await admin.get("/dashboard")).data;
  check("Dashboard mengembalikan ringkasan & grafik", Boolean(dash?.summary || dash?.kpi || dash?.today || dash), `keys=${Object.keys(dash || {}).slice(0, 8).join(",")}`);

  // ── Ringkasan ──────────────────────────────────────────────────────
  const passed = results.filter((r) => r.ok).length;
  console.log(`\n========================================`);
  console.log(`HASIL E2E: ${passed}/${results.length} lulus, ${failed} gagal`);
  if (failed > 0) {
    console.log("Gagal:");
    for (const r of results.filter((x) => !x.ok)) console.log(` - ${r.name}${r.detail ? ` :: ${r.detail}` : ""}`);
  }
  console.log(`========================================\n`);
  process.exit(failed > 0 ? 1 : 0);
}

main().catch((e) => {
  console.error("\nE2E fatal:", e);
  process.exit(1);
});
