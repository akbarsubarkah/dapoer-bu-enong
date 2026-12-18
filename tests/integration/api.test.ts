/**
 * Integration test HTTP terhadap server yang sedang berjalan.
 * Jalankan: RUN_INTEGRATION=1 npm run test:integration   (server dev/prod harus aktif)
 * Dilewati otomatis bila RUN_INTEGRATION bukan "1".
 */
import { beforeAll, describe, expect, it } from "vitest";

const BASE = process.env.E2E_BASE_URL || "http://localhost:3200";
const RUN = process.env.RUN_INTEGRATION === "1";
const suite = RUN ? describe : describe.skip;

async function api(path: string, init?: RequestInit) {
  const res = await fetch(`${BASE}/api/v1${path}`, init);
  const json = await res.json().catch(() => null);
  return { res, json };
}

suite("Integrasi API /api/v1 (server aktif)", () => {
  beforeAll(async () => {
    const { res } = await api("/health");
    expect(res.status).toBe(200);
  });

  it("health mengembalikan status db ok", async () => {
    const { res, json } = await api("/health");
    expect(res.status).toBe(200);
    expect(json.success).toBe(true);
    expect(json.data.db).toBe("ok");
  });

  it("pengaturan publik memuat field bisnis & zona", async () => {
    const { res, json } = await api("/public/settings");
    expect(res.status).toBe(200);
    expect(typeof json.data.businessName).toBe("string");
    expect(Array.isArray(json.data.zones)).toBe(true);
  });

  it("katalog publik mengembalikan produk berharga & meta pagination", async () => {
    const { res, json } = await api("/public/products?limit=5");
    expect(res.status).toBe(200);
    expect(Array.isArray(json.data)).toBe(true);
    expect(json.data.length).toBeGreaterThan(0);
    expect(typeof json.data[0].effectivePrice).toBe("number");
    expect(json.data[0]).toHaveProperty("variants");
    expect(json.data[0]).toHaveProperty("inStock");
    expect(json.meta).toHaveProperty("total");
  });

  it("endpoint admin menolak permintaan tanpa sesi (401)", async () => {
    const { res, json } = await api("/orders");
    expect(res.status).toBe(401);
    expect(json.success).toBe(false);
    expect(json.error.code).toBeTruthy();
  });

  it("login staf lalu akses dashboard berhasil", async () => {
    const login = await api("/auth/login", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: "admin@dapoerbuenong.id", password: "Admin@2026!" }),
    });
    expect(login.res.status).toBe(200);
    const cookie = login.res.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ");
    expect(cookie).toContain("dbe_session=");
    const dash = await api("/dashboard", { headers: { Cookie: cookie } });
    expect(dash.res.status).toBe(200);
    expect(dash.json.success).toBe(true);
  });

  it("OpenAPI menyertakan seluruh prefix endpoint utama", async () => {
    const { res, json } = await api("/openapi");
    expect(res.status).toBe(200);
    const paths = Object.keys(json.paths);
    for (const p of ["/public/orders", "/orders/{id}/status", "/pos/transactions", "/kitchen/orders/{id}/status", "/deliveries/{id}/proof", "/finance/profit-loss", "/reports/sales", "/integrations/whatsapp/webhook"]) {
      expect(paths).toContain(p);
    }
  });

  it("validasi Zod menolak payload login tidak valid (422)", async () => {
    const { res } = await api("/auth/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email: "x", password: "" }) });
    expect(res.status).toBe(422);
  });

  it("registrasi akun pelanggan dinonaktifkan (403 REGISTRATION_DISABLED)", async () => {
    const { res, json } = await api("/auth/register", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: "Test Tamu", email: "tamu@example.com", phone: "081234567890", password: "rahasia123" }),
    });
    expect(res.status).toBe(403);
    expect(json.error.code).toBe("REGISTRATION_DISABLED");
  });

  it("login hanya untuk staf — akun pelanggan ditolak", async () => {
    const { res } = await api("/auth/login", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: "pelanggan@dapoerbuenong.id", password: "Pelanggan@2026!" }),
    });
    expect([401, 403]).toContain(res.status);
  });

  it("endpoint publik tracking menolak token salah", async () => {
    const { res } = await api("/public/orders/DBE-20261216-0001/tracking?token=tidak-valid");
    expect([401, 403, 404, 422]).toContain(res.status);
  });
});
