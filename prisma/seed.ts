/**
 * SEED DATA — DAPOER BU ENONG (DATA DEMO UNTUK DEVELOPMENT)
 * ---------------------------------------------------------
 * Semua nama, nomor WhatsApp, rekening, dan transaksi di sini adalah DATA DEMO.
 * Ganti melalui Admin Dashboard sebelum operasional.
 * Jalankan: npm run db:seed  (PERINGATAN: menghapus seluruh isi tabel)
 */
import { PrismaClient, type UserRole } from "@prisma/client";
import bcrypt from "bcryptjs";
import { addDays, round2, ymdCompactWIB } from "../src/lib/format";
import { createOnlineOrder, createPosOrder, changeOrderStatus, nextDailyNumber, type Actor } from "../src/lib/order-service";
import { verifyPayment } from "../src/lib/payment-service";
import { stockIn } from "../src/lib/stock-service";
import { createReview } from "../src/lib/customer-service";

const prisma = new PrismaClient();

const DAY = 86400000;
const WIB = 7 * 3600 * 1000;

function dateAt(daysAgo: number, hour = 11, minute = 0): Date {
  const shifted = new Date(Date.now() + WIB);
  const startToday = Date.UTC(shifted.getUTCFullYear(), shifted.getUTCMonth(), shifted.getUTCDate()) - WIB;
  return new Date(startToday - daysAgo * DAY + hour * 3600000 + minute * 60000);
}

async function reset() {
  const order = [
    "notificationLog", "kitchenTicketItem", "kitchenTicket", "orderStatusHistory", "review", "voucherUsage",
    "paymentProof", "payment", "deliveryProof", "delivery", "orderItem", "order",
    "stockMovement", "purchaseItem", "purchase", "inventoryBalance", "recipeItem", "recipe",
    "productImage", "productVariant", "product", "ingredient", "supplier", "expense", "expenseCategory",
    "voucher", "notification", "auditLog", "idempotencyKey", "customerAddress", "customer",
    "deliveryZone", "businessSetting", "unit", "category", "user",
  ] as const;
  for (const model of order) {
    // @ts-expect-error dynamic delegate
    await prisma[model].deleteMany();
  }
}

async function main() {
  console.log("🌱 Seeding Dapoer Bu Enong (demo)…");
  await reset();

  // ── 1. Users ─────────────────────────────────────────────────────
  const hash = (p: string) => bcrypt.hash(p, 10);
  const admin = await prisma.user.create({
    data: { name: "Admin Dapoer", email: "admin@dapoerbuenong.id", phone: "6283127392492", passwordHash: await hash("Admin@2026!"), role: "ADMIN" },
  });
  // Pelanggan tidak memiliki akun/login — data pelanggan hanya buku kontak & riwayat pesanan.
  const demoCustomer = await prisma.customer.create({
    data: {
      name: "Fembi Pelanggan", phone: "6281234567890",
      addresses: {
        create: {
          label: "Rumah", recipientName: "Fembi Pelanggan", phone: "6281234567890",
          address: "Kp. Jiput RT 01/RW 02, dekat masjid Agung", kecamatan: "Jiput", village: "Jiput",
          landmark: "Depan warung Bu Ida", lat: -6.4167, lng: 105.9167, isDefault: true,
        },
      },
    },
  });

  const staffActor: Actor = { id: admin.id, name: admin.name, role: "ADMIN" };

  // ── 2. Settings & zona pengiriman ────────────────────────────────
  await prisma.businessSetting.create({
    data: {
      id: "default",
      businessName: "Dapoer Bu Enong",
      tagline: "Masakan Rumahan, Rasa Istimewa.",
      logoUrl: null,
      bannerUrl: "/images/hero.jpg",
      address: "Jl. Raya Jiput No. 12, Jiput, Kabupaten Pandeglang, Banten 42263",
      whatsappNumber: "6283127392492",
      contactEmail: "halo@dapoerbuenong.id",
      contactPhone: "6283127392492",
      hoursOpen: "08:00",
      hoursClose: "20:00",
      operatingDays: [1, 2, 3, 4, 5, 6, 0],
      holidays: [],
      minOrder: 15000,
      deliveryRadiusKm: 10,
      cancellationPolicy: "Pesanan dapat dibatalkan selama belum masuk tahap pengiriman. Pesanan yang sudah dibayar akan direfund sesuai kebijakan admin. Untuk perubahan pesanan, hubungi WhatsApp kami.",
      bankAccounts: [
        { bankName: "BCA", accountNumber: "1234567890", accountHolder: "Dapoer Bu Enong" },
        { bankName: "BRI", accountNumber: "002601000123456", accountHolder: "Dapoer Bu Enong" },
      ],
      qrisInfo: {
        enabled: true, merchantName: "Dapoer Bu Enong", imageUrl: "",
        notes: "Scan QRIS yang tersedia di halaman pembayaran, lalu unggah bukti pembayaran. QRIS resmi diberikan saat konfirmasi pesanan.",
      },
      socialMedia: { instagram: "https://instagram.com/dapoerbuenong", facebook: "", tiktok: "https://tiktok.com/@dapoerbuenong" },
    },
  });

  const zonesData = [
    { name: "Jiput & Sekitarnya", kecamatan: "Jiput", villages: ["Jiput", "Sukacai", "Sukamanah", "Salapraya", "Banyuresmi", "Pamarayan", "Sampang Bitung", "Bojong Menteng", "Cikayas"], fee: 5000, minOrder: 15000, freeDeliveryMin: 75000, sortOrder: 1 },
    { name: "Pandeglang Kota", kecamatan: "Pandeglang", villages: ["Pandeglang", "Kabayan", "Cimanuk", "Kadumerak", "Munjul", "Pagadungan"], fee: 12000, minOrder: 30000, freeDeliveryMin: 150000, sortOrder: 2 },
    { name: "Carita", kecamatan: "Carita", villages: ["Carita", "Sukajadi", "Sindanglaut", "Pejamben"], fee: 15000, minOrder: 40000, freeDeliveryMin: 200000, sortOrder: 3 },
    { name: "Labuan", kecamatan: "Labuan", villages: ["Labuan", "Cigondang", "Kalanganyar", "Rancapinang"], fee: 18000, minOrder: 50000, freeDeliveryMin: null, sortOrder: 4 },
  ];
  const zones: Record<string, { id: string; kecamatan: string }> = {};
  for (const z of zonesData) {
    const created = await prisma.deliveryZone.create({ data: z });
    zones[z.name] = { id: created.id, kecamatan: created.kecamatan };
  }

  // ── 3. Units, categories, ingredients ────────────────────────────
  const unitDefs = [
    ["pcs", "Pcs"], ["porsi", "Porsi"], ["gelas", "Gelas"], ["kg", "kg"], ["liter", "Liter"],
    ["bungkus", "Bungkus"], ["butir", "Butir"], ["lembar", "Lembar"],
  ];
  const units: Record<string, string> = {};
  for (const [symbol, name] of unitDefs) {
    const u = await prisma.unit.create({ data: { name, symbol } });
    units[symbol] = u.id;
  }

  const categoryDefs = [
    { name: "Makanan Siap Saji", slug: "makanan-siap-saji", description: "Masakan rumahan siap saji, dimasak fresh setiap hari.", imageUrl: "/images/kategori-makanan.jpg", sortOrder: 1 },
    { name: "Cemilan", slug: "cemilan", description: "Teman santai di sore hari.", imageUrl: "/images/kategori-cemilan.jpg", sortOrder: 2 },
    { name: "Gorengan", slug: "gorengan", description: "Gorengan renyah dengan bumbu rumahan.", imageUrl: "/images/kategori-gorengan.jpg", sortOrder: 3 },
    { name: "Kue dan Jajanan", slug: "kue-dan-jajanan", description: "Jajanan manis dan gurih khas dapur sendiri.", imageUrl: "/images/kategori-kue.jpg", sortOrder: 4 },
    { name: "Paket Makanan", slug: "paket-makanan", description: "Paket hemat lengkap dengan lauk dan minuman.", imageUrl: "/images/kategori-paket.jpg", sortOrder: 5 },
    { name: "Minuman", slug: "minuman", description: "Minuman segar dingin maupun hangat.", imageUrl: "/images/kategori-minuman.jpg", sortOrder: 6 },
  ];
  const categories: Record<string, string> = {};
  for (const c of categoryDefs) {
    const created = await prisma.category.create({ data: c });
    categories[c.slug] = created.id;
  }

  const ingredientDefs = [
    { key: "minyak", name: "Minyak Goreng", sku: "BB-001", unit: "liter", cost: 18000, min: 2, initial: 8 },
    { key: "tepung", name: "Tepung Terigu", sku: "BB-002", unit: "kg", cost: 12000, min: 3, initial: 10 },
    { key: "telur", name: "Telur Ayam", sku: "BB-003", unit: "kg", cost: 28000, min: 2, initial: 4 },
    { key: "ayam", name: "Ayam Potong", sku: "BB-004", unit: "kg", cost: 38000, min: 3, initial: 10 },
    { key: "beras", name: "Beras", sku: "BB-005", unit: "kg", cost: 14000, min: 5, initial: 25 },
    { key: "kulit", name: "Kulit Risoles", sku: "BB-006", unit: "pcs", cost: 500, min: 20, initial: 100 },
    { key: "isian", name: "Isian Risoles & Pastel", sku: "BB-007", unit: "kg", cost: 25000, min: 1, initial: 3 },
    { key: "gula", name: "Gula Pasir", sku: "BB-008", unit: "kg", cost: 17000, min: 1, initial: 5 },
    { key: "teh", name: "Teh Celup", sku: "BB-009", unit: "bungkus", cost: 2500, min: 20, initial: 60 },
    { key: "jeruk", name: "Jeruk Peras", sku: "BB-010", unit: "kg", cost: 15000, min: 2, initial: 5 },
    { key: "eskrim", name: "Es Krim Base", sku: "BB-011", unit: "liter", cost: 20000, min: 2, initial: 5 },
    { key: "roti", name: "Roti Tawar", sku: "BB-012", unit: "bungkus", cost: 8000, min: 5, initial: 15 },
    { key: "cokelat", name: "Cokelat Batang", sku: "BB-013", unit: "kg", cost: 45000, min: 0.5, initial: 2 },
    { key: "bumbu", name: "Bumbu & Rempah", sku: "BB-014", unit: "kg", cost: 40000, min: 1, initial: 3 },
    { key: "kemasan", name: "Kemasan Box", sku: "BB-015", unit: "pcs", cost: 1500, min: 30, initial: 200 },
    { key: "mie", name: "Mie Telur", sku: "BB-016", unit: "kg", cost: 15000, min: 2, initial: 6 },
    { key: "es", name: "Es Batu", sku: "BB-017", unit: "bungkus", cost: 3000, min: 5, initial: 20 },
  ];
  const ingIds: Record<string, string> = {};
  const ingUnits: Record<string, string> = {};
  const ingCost: Record<string, number> = {};
  for (const def of ingredientDefs) {
    const ing = await prisma.ingredient.create({
      data: {
        name: def.name, sku: def.sku, unitId: units[def.unit], costPerUnit: def.cost, minStock: def.min, isActive: true,
      },
    });
    ingIds[def.key] = ing.id;
    ingUnits[def.key] = units[def.unit];
    ingCost[def.key] = def.cost;
  }

  // ── 4. Produk + resep + stok awal ────────────────────────────────
  type ProductDef = {
    name: string; sku: string; cat: string; desc: string; image: string; sell: number; promo?: number | null;
    unit: string; prep: number; featured?: boolean; stock: number; minStock?: number;
    variants?: { name: string; delta: number; def?: boolean }[];
    recipe: [string, number][];
  };

  const productDefs: ProductDef[] = [
    {
      name: "Ayam Goreng", sku: "MG-001", cat: "makanan-siap-saji", image: "/images/ayam-goreng.jpg",
      desc: "Ayam goreng renyah dengan bumbu rempah khas Dapoer Bu Enong, disajikan bersama sambal korek dan lalapan segar.",
      sell: 20000, unit: "porsi", prep: 15, featured: true, stock: 25, minStock: 5,
      variants: [{ name: "Original", delta: 0, def: true }, { name: "Jumbo", delta: 8000 }],
      recipe: [["ayam", 0.25], ["minyak", 0.05], ["bumbu", 0.02], ["kemasan", 1]],
    },
    {
      name: "Nasi Uduk Komplit", sku: "MG-002", cat: "makanan-siap-saji", image: "/images/nasi-uduk.jpg",
      desc: "Nasi uduk gurih dengan bihun, tempe orek, telur balado, dan sambal kacang. Komplit dan mengenyangkan.",
      sell: 25000, promo: 22000, unit: "porsi", prep: 15, featured: true, stock: 18, minStock: 5,
      variants: [{ name: "Biasa", delta: 0, def: true }, { name: "Telur Balado Ekstra", delta: 3000 }],
      recipe: [["beras", 0.15], ["bumbu", 0.02], ["minyak", 0.01], ["telur", 0.05], ["kemasan", 1]],
    },
    {
      name: "Nasi Goreng Spesial", sku: "MG-003", cat: "makanan-siap-saji", image: "/images/nasi-goreng.jpg",
      desc: "Nasi goreng kampung dengan telur, ayam suwir, dan acar. Dimasak fresh sesuai pesanan.",
      sell: 22000, unit: "porsi", prep: 15, stock: 20, minStock: 5,
      recipe: [["beras", 0.12], ["telur", 0.06], ["minyak", 0.02], ["bumbu", 0.015], ["kemasan", 1]],
    },
    {
      name: "Mie Goreng Spesial", sku: "MG-004", cat: "makanan-siap-saji", image: "/images/mie-goreng.jpg",
      desc: "Mie goreng dengan sayuran segar, telur, dan bumbu rahasia dapur kami.",
      sell: 20000, unit: "porsi", prep: 15, stock: 16, minStock: 4,
      variants: [{ name: "Original", delta: 0, def: true }, { name: "Telur Ceplok", delta: 3000 }],
      recipe: [["mie", 0.1], ["telur", 0.05], ["minyak", 0.02], ["bumbu", 0.01], ["kemasan", 1]],
    },
    {
      name: "Ayam Geprek Sambal", sku: "MG-005", cat: "makanan-siap-saji", image: "/images/ayam-geprek.jpg",
      desc: "Ayam goreng geprek dengan sambal bawang pedas, disajikan bersama nasi hangat.",
      sell: 22000, unit: "porsi", prep: 18, stock: 20, minStock: 5,
      variants: [{ name: "Pedas Sedang", delta: 0, def: true }, { name: "Extra Pedas", delta: 0 }, { name: "Jumbo", delta: 8000 }],
      recipe: [["ayam", 0.25], ["minyak", 0.04], ["bumbu", 0.025], ["beras", 0.12], ["kemasan", 1]],
    },
    {
      name: "Cireng Bumbu Rujak", sku: "GR-001", cat: "gorengan", image: "/images/cireng.jpg",
      desc: "Cireng kenyal garing disajikan dengan bumbu rujak manis pedas. Isi 8 pcs.",
      sell: 15000, unit: "porsi", prep: 12, featured: true, stock: 20, minStock: 5,
      recipe: [["tepung", 0.1], ["minyak", 0.04], ["bumbu", 0.01], ["kemasan", 1]],
    },
    {
      name: "Pastel Abon", sku: "GR-002", cat: "gorengan", image: "/images/pastel.jpg",
      desc: "Pastel renyah berisi abon ayam gurih dan sayuran. Isi 5 pcs.",
      sell: 12000, unit: "porsi", prep: 12, featured: true, stock: 20, minStock: 5,
      recipe: [["tepung", 0.08], ["minyak", 0.03], ["isian", 0.04], ["telur", 0.02], ["kemasan", 1]],
    },
    {
      name: "Risoles Sayur", sku: "GR-003", cat: "gorengan", image: "/images/risoles.jpg",
      desc: "Risoles lembut berisi tumis sayur dan ayam, dibalut tepung panir renyah. Isi 5 pcs.",
      sell: 15000, unit: "porsi", prep: 15, stock: 20, minStock: 5,
      recipe: [["kulit", 5], ["isian", 0.1], ["minyak", 0.05], ["tepung", 0.05], ["kemasan", 1]],
    },
    {
      name: "Es Krim Sundae", sku: "CM-001", cat: "cemilan", image: "/images/es-krim.jpg",
      desc: "Es krim lembut dengan saus cokelat dan topping favorit. Manis segar untuk teman santai.",
      sell: 12000, unit: "gelas", prep: 5, stock: 12, minStock: 3,
      recipe: [["eskrim", 0.1], ["cokelat", 0.02], ["kemasan", 1]],
    },
    {
      name: "Cimol Bojot", sku: "CM-002", cat: "cemilan", image: "/images/cimol-bojot.jpg",
      desc: "Cimol kenyal gurih berlumur minyak bawang putih, cabai bubuk, daun jeruk, dan bumbu bojot khas yang bikin nagih.",
      sell: 12000, unit: "porsi", prep: 10, featured: true, stock: 25, minStock: 5,
      variants: [{ name: "Original Gurih", delta: 0, def: true }, { name: "Pedas Bojot", delta: 0 }, { name: "Extra Pedas", delta: 1000 }],
      recipe: [["tepung", 0.15], ["minyak", 0.05], ["bumbu", 0.03], ["kemasan", 1]],
    },
    {
      name: "Roti Bakar Cokelat", sku: "KJ-001", cat: "kue-dan-jajanan", image: "/images/roti-bakar.jpg",
      desc: "Roti tawar panggang dengan olesan mentega dan cokelat lumer. Hangat dan wangi.",
      sell: 15000, unit: "porsi", prep: 10, stock: 15, minStock: 4,
      recipe: [["roti", 1], ["cokelat", 0.05], ["kemasan", 1]],
    },
    {
      name: "Paket Nasi Ayam Komplit", sku: "PK-001", cat: "paket-makanan", image: "/images/paket-nasi-ayam.jpg",
      desc: "Paket hemat: nasi hangat, ayam goreng, lalapan, sambal, dan es teh manis.",
      sell: 35000, promo: 32000, unit: "porsi", prep: 18, featured: true, stock: 15, minStock: 3,
      variants: [{ name: "Ayam Original", delta: 0, def: true }, { name: "Ayam Pedas", delta: 1000 }],
      recipe: [["ayam", 0.25], ["beras", 0.15], ["minyak", 0.05], ["bumbu", 0.02], ["teh", 1], ["kemasan", 1]],
    },
    {
      name: "Paket Geprek + Es Teh", sku: "PK-002", cat: "paket-makanan", image: "/images/paket-geprek.jpg",
      desc: "Paket praktis: ayam geprek sambal bawang, nasi hangat, dan es teh manis.",
      sell: 32000, unit: "porsi", prep: 18, stock: 12, minStock: 3,
      recipe: [["ayam", 0.25], ["beras", 0.12], ["minyak", 0.04], ["bumbu", 0.02], ["teh", 1], ["kemasan", 1]],
    },
    {
      name: "Es Jeruk Segar", sku: "MN-001", cat: "minuman", image: "/images/es-jeruk.jpg",
      desc: "Perasan jeruk segar dengan gula pasir, disajikan dingin.",
      sell: 8000, promo: 7000, unit: "gelas", prep: 5, featured: true, stock: 30, minStock: 8,
      variants: [{ name: "Dingin", delta: 0, def: true }, { name: "Hangat", delta: 0 }],
      recipe: [["jeruk", 0.15], ["gula", 0.02], ["es", 0.1], ["kemasan", 1]],
    },
    {
      name: "Es Teh Manis", sku: "MN-002", cat: "minuman", image: "/images/es-teh.jpg",
      desc: "Teh seduh segar dengan gula pasir. Tersedia dingin atau hangat.",
      sell: 6000, unit: "gelas", prep: 4, stock: 40, minStock: 10,
      variants: [{ name: "Dingin", delta: 0, def: true }, { name: "Hangat", delta: 0 }],
      recipe: [["teh", 1], ["gula", 0.02], ["es", 0.1], ["kemasan", 1]],
    },
  ];

  const products: Record<string, { id: string; name: string; variants: { id: string; name: string; isDefault: boolean }[] }> = {};
  const productSlugById: Record<string, string> = {};
  let productOrder = 0;
  for (const def of productDefs) {
    productOrder++;
    const cost = round2(def.recipe.reduce((acc, [key, qty]) => acc + qty * ingCost[key], 0));
    const slug = def.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
    const created = await prisma.product.create({
      data: {
        categoryId: categories[def.cat], name: def.name, slug, sku: def.sku,
        description: def.desc, imageUrl: def.image, priceCost: cost, priceSell: def.sell, pricePromo: def.promo ?? null,
        unitId: units[def.unit], trackStock: true, isActive: true, isAvailable: true, isFeatured: Boolean(def.featured),
        prepTimeMinutes: def.prep, sortOrder: productOrder,
        variants: { create: (def.variants || [{ name: "Standar", delta: 0, def: true }]).map((v, i) => ({ name: v.name, priceDelta: v.delta, isDefault: Boolean(v.def), sortOrder: i })) },
        images: { create: [{ url: def.image, alt: def.name, sortOrder: 0, isPrimary: true }] },
        recipe: {
          create: {
            name: `Resep ${def.name}`, yieldQty: 1, isActive: true,
            items: { create: def.recipe.map(([key, qty]) => ({ ingredientId: ingIds[key], quantity: qty, unitId: ingUnits[key] })) },
          },
        },
      },
      include: { variants: { orderBy: { sortOrder: "asc" } } },
    });
    products[slug] = { id: created.id, name: created.name, variants: created.variants.map((v) => ({ id: v.id, name: v.name, isDefault: v.isDefault })) };
    productSlugById[created.id] = slug;
  }

  // Stok awal (produk jadi & bahan baku) melalui ledger stock movement
  await prisma.$transaction(async (tx) => {
    for (let i = 0; i < productDefs.length; i++) {
      const def = productDefs[i];
      const slug = def.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
      const p = products[slug];
      await stockIn(tx, {
        itemType: "PRODUCT", productId: p.id, quantity: def.stock, unitCost: round2(def.sell * 0.5),
        notes: "Stok awal (seed)", movementType: "INITIAL", minStock: def.minStock ?? 3,
      });
    }
    for (const def of ingredientDefs) {
      await stockIn(tx, {
        itemType: "INGREDIENT", ingredientId: ingIds[def.key], quantity: def.initial, unitCost: def.cost,
        notes: "Stok awal (seed)", movementType: "INITIAL", minStock: def.min,
      });
    }
  }, { timeout: 60000 });

  // ── 5. Supplier, kategori biaya, voucher ─────────────────────────
  const supplierA = await prisma.supplier.create({
    data: { name: "Toko Sembako Bu Minah", contactName: "Bu Minah", phone: "6281234500001", address: "Pasar Jiput, Pandeglang", notes: "Langganan sembako & bumbu." },
  });
  const supplierB = await prisma.supplier.create({
    data: { name: "Pasar Jiput Fresh", contactName: "Pak Andi", phone: "6281234500002", address: "Pasar Jiput Blok B, Pandeglang", notes: "Ayam, telur, sayur segar." },
  });

  const expenseCatNames = ["Bahan Baku", "Kemasan", "Operasional", "Gas & Listrik", "Transportasi", "Gaji", "Sewa", "Lain-lain"];
  const expenseCats: Record<string, string> = {};
  for (const name of expenseCatNames) {
    const c = await prisma.expenseCategory.create({ data: { name } });
    expenseCats[name] = c.id;
  }

  await prisma.voucher.createMany({
    data: [
      { code: "HEMAT10", name: "Hemat 10%", description: "Diskon 10% maksimal Rp 10.000, min. belanja Rp 30.000.", discountType: "PERCENTAGE", discountValue: 10, minPurchase: 30000, maxDiscount: 10000, quota: 100, startsAt: dateAt(30, 0), expiresAt: addDays(new Date(), 60), isActive: true },
      { code: "DBE5000", name: "Potongan Rp 5.000", description: "Potongan Rp 5.000 untuk belanja minimal Rp 40.000.", discountType: "FIXED", discountValue: 5000, minPurchase: 40000, maxDiscount: null, quota: 50, startsAt: dateAt(30, 0), expiresAt: addDays(new Date(), 60), isActive: true },
      { code: "GRATISONGKIR", name: "Gratis Ongkir (nonaktif)", description: "Contoh voucher yang sudah tidak aktif.", discountType: "FIXED", discountValue: 5000, minPurchase: 50000, maxDiscount: null, quota: 20, startsAt: dateAt(60, 0), expiresAt: dateAt(5, 0), isActive: false },
    ],
  });

  // ── 6. Pembelian contoh (menambah stok bahan baku) ───────────────
  async function seedPurchase(date: Date, supplierId: string, items: { key: string; qty: number; cost: number }[], notes: string) {
    return prisma.$transaction(async (tx) => {
      const purchaseNumber = await nextDailyNumber(tx, "purchase", date);
      const total = round2(items.reduce((acc, it) => acc + it.qty * it.cost, 0));
      const purchase = await tx.purchase.create({
        data: {
          purchaseNumber, supplierId, purchaseDate: date, status: "RECEIVED", total, notes, createdById: admin.id,
          items: { create: items.map((it) => ({ ingredientId: ingIds[it.key], quantity: it.qty, unitCost: it.cost, subtotal: round2(it.qty * it.cost) })) },
        },
      });
      for (const it of items) {
        await stockIn(tx, {
          itemType: "INGREDIENT", ingredientId: ingIds[it.key], quantity: it.qty, unitCost: it.cost,
          notes: `Pembelian ${purchaseNumber}`, referenceType: "PURCHASE", referenceId: purchase.id,
          createdById: admin.id, movementType: "PURCHASE",
        });
      }
      return purchase;
    }, { timeout: 30000 });
  }
  await seedPurchase(dateAt(4, 9), supplierA.id, [{ key: "minyak", qty: 5, cost: 18500 }, { key: "tepung", qty: 5, cost: 12500 }, { key: "bumbu", qty: 2, cost: 42000 }], "Belanja mingguan sembako");
  await seedPurchase(dateAt(2, 9), supplierB.id, [{ key: "ayam", qty: 5, cost: 39000 }, { key: "telur", qty: 2, cost: 29000 }], "Stok ayam & telur segar");

  // ── 7. Pengeluaran contoh ─────────────────────────────────────────
  async function seedExpense(date: Date, catName: string, description: string, amount: number) {
    return prisma.$transaction(async (tx) => {
      const expenseNumber = await nextDailyNumber(tx, "expense", date);
      return tx.expense.create({
        data: { expenseNumber, categoryId: expenseCats[catName], date, description, amount, paymentMethod: "CASH", createdById: admin.id },
      });
    });
  }
  await seedExpense(dateAt(3, 10), "Gas & Listrik", "Gas LPG 3 kg x 4 tabung", 84000);
  await seedExpense(dateAt(2, 11), "Kemasan", "Kemasan box & kantong plastik", 65000);
  await seedExpense(dateAt(1, 9), "Operasional", "Es batu & bahan pelengkap", 45000);
  await seedExpense(dateAt(0, 9), "Transportasi", "Bensin kurir pengiriman", 30000);

  // ── 8. Helper transaksi demo ─────────────────────────────────────
  const prod = (slug: string) => products[slug];
  const line = (slug: string, quantity: number, variantName?: string) => {
    const p = prod(slug);
    const v = variantName ? p.variants.find((x) => x.name === variantName) : p.variants.find((x) => x.isDefault) || p.variants[0];
    return { productId: p.id, variantId: v?.id ?? null, quantity, notes: undefined };
  };
  const defaultZone = zones["Jiput & Sekitarnya"];

  async function backdate(orderId: string, when: Date) {
    const o = await prisma.order.findUniqueOrThrow({ where: { id: orderId } });
    const t = when.getTime();
    const M = 60000;
    const data: Record<string, unknown> = { createdAt: new Date(t) };
    if (o.confirmedAt) data.confirmedAt = new Date(t + 2 * M);
    if (o.preparingAt) data.preparingAt = new Date(t + 6 * M);
    if (o.readyAt) data.readyAt = new Date(t + 14 * M);
    if (o.outForDeliveryAt) data.outForDeliveryAt = new Date(t + 20 * M);
    if (o.deliveredAt) data.deliveredAt = new Date(t + 32 * M);
    if (o.cancelledAt) data.cancelledAt = new Date(t + 10 * M);
    await prisma.order.update({ where: { id: orderId }, data });
    await prisma.payment.updateMany({
      where: { orderId },
      data: {
        createdAt: new Date(t),
        ...(o.paymentStatus === "PAID" ? { paidAt: new Date(t + 34 * M), verifiedAt: new Date(t + 35 * M) } : {}),
        ...(o.paymentStatus === "WAITING_VERIFICATION" ? { paidAt: null } : {}),
      },
    });
    await prisma.notificationLog.updateMany({ where: { orderId }, data: { createdAt: new Date(t) } });
  }

  async function makeOnlineDelivered(args: {
    daysAgo: number; hour: number; minute?: number;
    name: string; phone: string; address: string; village?: string;
    zoneName?: string; items: { productId: string; variantId: string | null; quantity: number }[];
    paymentMethod: "COD" | "BANK_TRANSFER" | "QRIS"; pay: boolean; voucherCode?: string | null; notes?: string;
  }) {
    const when = dateAt(args.daysAgo, args.hour, args.minute ?? 10);
    const zone = zones[args.zoneName || "Jiput & Sekitarnya"];
    const created = await createOnlineOrder({
      customerName: args.name, customerPhone: args.phone, customerEmail: null,
      address: args.address, zoneId: zone.id, kecamatan: zone.kecamatan, village: args.village || "Jiput",
      landmark: "Dekat jalan utama", lat: -6.4167, lng: 105.9167, notes: args.notes || "",
      scheduleType: "ASAP", scheduledAt: null, paymentMethod: args.paymentMethod,
      voucherCode: args.voucherCode || null, items: args.items,
    }, {});

    await changeOrderStatus(created.orderId, "CONFIRMED", staffActor);
    await changeOrderStatus(created.orderId, "PREPARING", staffActor);
    await changeOrderStatus(created.orderId, "READY", staffActor);
    await changeOrderStatus(created.orderId, "OUT_FOR_DELIVERY", staffActor);
    await changeOrderStatus(created.orderId, "DELIVERED", staffActor);

    if (args.pay) {
      const pay = await prisma.payment.findUniqueOrThrow({ where: { orderId: created.orderId } });
      if (pay.method === "BANK_TRANSFER" || pay.method === "QRIS") {
        await prisma.paymentProof.create({ data: { paymentId: pay.id, imageUrl: "/images/qris-demo.svg", note: "Bukti pembayaran demo" } });
      }
      await verifyPayment(pay.id, staffActor, { notes: "Verifikasi pembayaran (seed demo)" });
    }
    await backdate(created.orderId, when);
    return created;
  }

  async function makePosDelivered(args: {
    daysAgo: number; hour: number; minute?: number;
    items: { productId: string; variantId: string | null; quantity: number }[];
    method: "CASH" | "QRIS" | "BANK_TRANSFER"; customerName?: string; customerPhone?: string; voucherCode?: string | null;
  }) {
    const when = dateAt(args.daysAgo, args.hour, args.minute ?? 20);
    const res = await createPosOrder({
      items: args.items, paymentMethod: args.method, receivedAmount: args.method === "CASH" ? 100000 : undefined,
      discount: 0, voucherCode: args.voucherCode || null, notes: "Transaksi demo POS",
      customerName: args.customerName || "Pelanggan POS", customerPhone: args.customerPhone || "",
    }, staffActor);
    await changeOrderStatus(res.orderId, "PREPARING", staffActor);
    await changeOrderStatus(res.orderId, "READY", staffActor);
    await changeOrderStatus(res.orderId, "DELIVERED", staffActor);
    await backdate(res.orderId, when);
    return res;
  }

  // ── 9. Pesanan online historis (delivered) ───────────────────────
  const deliveredOrders = [];

  deliveredOrders.push(await makeOnlineDelivered({
    daysAgo: 6, hour: 11, name: "Ibu Siti Aminah", phone: "6285711000001", address: "Kp. Sukacai RT 02/RW 01", village: "Sukacai",
    items: [line("ayam-goreng", 2), line("es-teh-manis", 2)], paymentMethod: "COD", pay: true,
  }));
  deliveredOrders.push(await makeOnlineDelivered({
    daysAgo: 5, hour: 12, minute: 15, name: "Bapak Rudi Hartono", phone: "6285711000002", address: "Jl. Raya Jiput KM 3", village: "Jiput",
    items: [line("nasi-uduk-komplit", 1), line("pastel-abon", 1), line("es-jeruk-segar", 1)], paymentMethod: "QRIS", pay: true, voucherCode: "HEMAT10",
  }));
  deliveredOrders.push(await makeOnlineDelivered({
    daysAgo: 4, hour: 13, name: "Ibu Dewi Lestari", phone: "6285711000003", address: "Kp. Banyuresmi RT 01/RW 03", village: "Banyuresmi",
    items: [line("paket-nasi-ayam-komplit", 1, "Ayam Pedas"), line("cireng-bumbu-rujak", 1)], paymentMethod: "BANK_TRANSFER", pay: true,
  }));
  deliveredOrders.push(await makeOnlineDelivered({
    daysAgo: 3, hour: 11, minute: 40, name: "Mas Fajar Nugraha", phone: "6285711000004", address: "Perum Pandeglang Indah Blok C2", village: "Kabayan", zoneName: "Pandeglang Kota",
    items: [line("ayam-geprek-sambal", 2, "Extra Pedas"), line("nasi-goreng-spesial", 1), line("es-jeruk-segar", 2)], paymentMethod: "COD", pay: false, notes: "Tolong sambal dipisah",
  }));
  deliveredOrders.push(await makeOnlineDelivered({
    daysAgo: 2, hour: 12, name: "Ibu Nurhayati", phone: "6285711000005", address: "Kp. Salapraya RT 04/RW 02", village: "Salapraya",
    items: [line("nasi-uduk-komplit", 2), line("risoles-sayur", 1), line("es-teh-manis", 2)], paymentMethod: "QRIS", pay: true, voucherCode: "DBE5000",
  }));
  deliveredOrders.push(await makeOnlineDelivered({
    daysAgo: 1, hour: 12, minute: 30, name: "Bapak Hendra Wijaya", phone: "6285711000006", address: "Jl. Labuan KM 2, Carita", village: "Carita", zoneName: "Carita",
    items: [line("paket-geprek-es-teh", 1), line("mie-goreng-spesial", 1, "Telur Ceplok")], paymentMethod: "BANK_TRANSFER", pay: true,
  }));
  deliveredOrders.push(await makeOnlineDelivered({
    daysAgo: 0, hour: 10, minute: 30, name: "Ibu Rina Marlina", phone: "6285711000007", address: "Kp. Jiput RT 03/RW 01", village: "Jiput",
    items: [line("ayam-goreng", 1, "Original"), line("nasi-goreng-spesial", 1), line("es-teh-manis", 1)], paymentMethod: "COD", pay: true,
  }));

  // ── 10. Pesanan POS historis ─────────────────────────────────────
  await makePosDelivered({ daysAgo: 6, hour: 15, items: [line("nasi-goreng-spesial", 1), line("es-teh-manis", 1)], method: "CASH", customerName: "Pelanggan Walk-in 1" });
  await makePosDelivered({ daysAgo: 5, hour: 16, items: [line("ayam-goreng", 2), line("es-jeruk-segar", 2)], method: "QRIS", customerName: "Pelanggan Walk-in 2" });
  await makePosDelivered({ daysAgo: 4, hour: 15, minute: 45, items: [line("cireng-bumbu-rujak", 2), line("pastel-abon", 1), line("es-teh-manis", 2)], method: "CASH", customerName: "Pelanggan Walk-in 3" });
  await makePosDelivered({ daysAgo: 3, hour: 16, items: [line("paket-nasi-ayam-komplit", 1), line("es-jeruk-segar", 1)], method: "QRIS", customerName: "Pelanggan Walk-in 4" });
  await makePosDelivered({ daysAgo: 2, hour: 15, items: [line("risoles-sayur", 2), line("roti-bakar-cokelat", 1)], method: "CASH", customerName: "Pelanggan Walk-in 5" });
  await makePosDelivered({ daysAgo: 1, hour: 17, items: [line("ayam-geprek-sambal", 1), line("es-krim-sundae", 1), line("es-teh-manis", 1)], method: "CASH", customerName: "Pelanggan Walk-in 6", voucherCode: "HEMAT10" });
  await makePosDelivered({ daysAgo: 0, hour: 11, minute: 30, items: [line("nasi-uduk-komplit", 1), line("es-jeruk-segar", 1)], method: "CASH", customerName: "Ibu Wati", customerPhone: "6285711000010" });
  await makePosDelivered({ daysAgo: 0, hour: 12, minute: 45, items: [line("paket-geprek-es-teh", 1), line("es-krim-sundae", 1)], method: "QRIS", customerName: "Pelanggan Walk-in 7" });

  // ── 11. Pesanan aktif untuk demo dapur & pelacakan ───────────────
  // (a) Pesanan PENDING baru (online)
  const pendingOrder = await createOnlineOrder({
    customerName: "Bapak Dedi Supriadi", customerPhone: "6285711000021", customerEmail: null,
    address: "Kp. Pamarayan RT 01/RW 02, dekat mushola", zoneId: defaultZone.id, kecamatan: defaultZone.kecamatan,
    village: "Pamarayan", landmark: "Depan mushola Al-Ikhlas", lat: -6.42, lng: 105.92,
    notes: "Tolong bawakan sambal ekstra", scheduleType: "ASAP", scheduledAt: null, paymentMethod: "COD",
    voucherCode: null, items: [line("ayam-goreng", 1), line("nasi-uduk-komplit", 1), line("es-jeruk-segar", 1)],
  }, {});

  // (b) Pesanan online QRIS yang sudah dibayar (menunggu verifikasi) dan sedang diproses
  const waitingOrder = await createOnlineOrder({
    customerName: "Ibu Lilis Suryani", customerPhone: "6285711000022", customerEmail: null,
    address: "Kp. Cikayas RT 02/RW 05", zoneId: defaultZone.id, kecamatan: defaultZone.kecamatan,
    village: "Cikayas", landmark: "Samping warung sembako", lat: -6.41, lng: 105.93,
    notes: "", scheduleType: "ASAP", scheduledAt: null, paymentMethod: "QRIS", voucherCode: null,
    items: [line("paket-nasi-ayam-komplit", 1, "Ayam Original"), line("cireng-bumbu-rujak", 1), line("es-teh-manis", 1)],
  }, {});
  {
    const pay = await prisma.payment.findUniqueOrThrow({ where: { orderId: waitingOrder.orderId } });
    await prisma.paymentProof.create({ data: { paymentId: pay.id, imageUrl: "/images/qris-demo.svg", note: "Bukti scan QRIS (demo)" } });
    await prisma.payment.update({ where: { id: pay.id }, data: { status: "WAITING_VERIFICATION" } });
    await prisma.order.update({ where: { id: waitingOrder.orderId }, data: { paymentStatus: "WAITING_VERIFICATION" } });
    await changeOrderStatus(waitingOrder.orderId, "CONFIRMED", staffActor);
    await changeOrderStatus(waitingOrder.orderId, "PREPARING", staffActor);
  }

  // (c) Pesanan POS yang masih dalam antrean dapur (CONFIRMED)
  const posKitchen = await createPosOrder({
    items: [line("nasi-goreng-spesial", 2), line("es-teh-manis", 2)], paymentMethod: "CASH", receivedAmount: 100000,
    discount: 0, voucherCode: null, notes: "Bungkus terpisah", customerName: "Pak Yudi", customerPhone: "6285711000023",
  }, staffActor);

  // ── 12. Ulasan pelanggan ─────────────────────────────────────────
  const reviewSeeds: { order: (typeof deliveredOrders)[number]; productSlug: string; rating: number; comment: string; name: string }[] = [
    { order: deliveredOrders[0], productSlug: "ayam-goreng", rating: 5, comment: "Ayam gorengnya gurih dan renyah, sambalnya mantap! Anak-anak suka.", name: "Ibu Siti Aminah" },
    { order: deliveredOrders[1], productSlug: "nasi-uduk-komplit", rating: 5, comment: "Nasi uduknya pulen, lauknya lengkap. Pengiriman cepat walau hujan.", name: "Bapak Rudi Hartono" },
    { order: deliveredOrders[2], productSlug: "paket-nasi-ayam-komplit", rating: 4, comment: "Paketnya hemat dan porsinya pas. Ayam pedasnya nampol!", name: "Ibu Dewi Lestari" },
    { order: deliveredOrders[4], productSlug: "risoles-sayur", rating: 5, comment: "Risolesnya lembut, isinya banyak. Pasti pesan lagi.", name: "Ibu Nurhayati" },
    { order: deliveredOrders[5], productSlug: "mie-goreng-spesial", rating: 4, comment: "Mie gorengnya wangi, telur ceploknya pas setengah matang.", name: "Bapak Hendra Wijaya" },
    { order: deliveredOrders[6], productSlug: "es-teh-manis", rating: 5, comment: "Es tehnya segar, gula bisa request dikurangi. Recommended!", name: "Ibu Rina Marlina" },
    { order: deliveredOrders[3], productSlug: "ayam-geprek-sambal", rating: 5, comment: "Sambal extra pedasnya juara, bikin nagih. Packing rapi.", name: "Mas Fajar Nugraha" },
  ];
  for (const r of reviewSeeds) {
    const order = await prisma.order.findUniqueOrThrow({ where: { id: r.order.orderId }, include: { items: true } });
    const item = order.items.find((i) => i.productId && productSlugById[i.productId] === r.productSlug);
    if (!item?.productId) continue;
    try {
      await createReview({ orderId: order.id, productId: item.productId, token: order.guestToken, rating: r.rating, comment: r.comment, customerName: r.name }, null);
    } catch (e) {
      console.warn("review skip", r.productSlug, (e as Error).message);
    }
  }

  // ── 13. Ringkasan ────────────────────────────────────────────────
  const [orderCount, productCount, pendingToken, waitingToken] = await Promise.all([
    prisma.order.count(), prisma.product.count(),
    prisma.order.findUnique({ where: { id: pendingOrder.orderId }, select: { guestToken: true } }),
    prisma.order.findUnique({ where: { id: waitingOrder.orderId }, select: { guestToken: true } }),
  ]);
  console.log("✅ Seed selesai.");
  console.log(`   Produk: ${productCount} • Pesanan: ${orderCount}`);
  console.log("   Login admin   : admin@dapoerbuenong.id / Admin@2026!");
  console.log(`   Tracking demo (PENDING): /track/${pendingOrder.orderNumber}?token=${pendingToken?.guestToken}`);
  console.log(`   Tracking demo (DIPROSES, QRIS menunggu verifikasi): /track/${waitingOrder.orderNumber}?token=${waitingToken?.guestToken}`);
  console.log(`   POS di dapur: ${posKitchen.orderNumber}`);
  console.log(`   Customer demo: ${demoCustomer.name}`);
}

main()
  .catch((e) => {
    console.error("❌ Seed gagal:", e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
