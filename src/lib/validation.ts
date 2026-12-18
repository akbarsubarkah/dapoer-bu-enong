import { z } from "zod";

// ── Helper umum ────────────────────────────────────────────────────

const emptyToNull = <T extends z.ZodTypeAny>(schema: T) =>
  z.union([z.literal(""), z.null(), schema]).transform((v) => (v === "" || v === null ? null : (v as z.output<T>)));

/** Menerima YYYY-MM-DD atau YYYY-MM-DDTHH:mm (ditafsirkan sebagai WIB / UTC+7). */
export const zWibDate = z.string().min(8, "Tanggal wajib diisi").transform((v, ctx) => {
  let iso = v;
  if (/^\d{4}-\d{2}-\d{2}$/.test(v)) iso = `${v}T00:00:00+07:00`;
  else if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(v)) iso = `${v}:00+07:00`;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, message: "Tanggal tidak valid" });
    return z.NEVER;
  }
  return d;
});

export const zPhone = z
  .string()
  .trim()
  .min(8, "Nomor WhatsApp minimal 8 digit")
  .max(20, "Nomor WhatsApp terlalu panjang")
  .regex(/^[0-9+\-\s()]+$/, "Nomor WhatsApp hanya boleh berisi angka");

const uuid = z.string().uuid("ID tidak valid");
const money = z.number().finite().min(0, "Nilai tidak boleh negatif");
const optionalMoney = emptyToNull(money).optional();

// ── AUTH ───────────────────────────────────────────────────────────

export const loginSchema = z.object({
  email: z.string().trim().email("Email tidak valid"),
  password: z.string().min(1, "Kata sandi wajib diisi").max(200),
});

export const registerSchema = z.object({
  name: z.string().trim().min(2, "Nama minimal 2 karakter").max(80),
  email: z.string().trim().email("Email tidak valid").max(120),
  phone: zPhone,
  password: z.string().min(8, "Kata sandi minimal 8 karakter").max(72),
});

// ── PRODUCTS & CATEGORIES ──────────────────────────────────────────

export const productVariantSchema = z.object({
  id: uuid.optional(),
  name: z.string().trim().min(1, "Nama varian wajib diisi").max(60),
  priceDelta: money.default(0),
  isDefault: z.boolean().default(false),
  isActive: z.boolean().default(true),
  sortOrder: z.number().int().min(0).max(999).default(0),
});

export const productCreateSchema = z.object({
  name: z.string().trim().min(2, "Nama produk minimal 2 karakter").max(120),
  sku: z.string().trim().max(40).optional().default(""),
  barcode: emptyToNull(z.string().trim().max(60)),
  categoryId: uuid,
  description: z.string().trim().max(2000).optional().default(""),
  imageUrl: emptyToNull(z.string().trim().max(500)),
  imageUrls: z.array(z.string().trim().min(1).max(500)).max(8).optional().default([]),
  priceCost: money.default(0),
  priceSell: z.number().finite().positive("Harga jual harus lebih dari 0"),
  pricePromo: optionalMoney,
  unitId: emptyToNull(uuid),
  trackStock: z.boolean().default(true),
  initialStock: money.default(0),
  minStock: money.default(0),
  isActive: z.boolean().default(true),
  isAvailable: z.boolean().default(true),
  isFeatured: z.boolean().default(false),
  prepTimeMinutes: z.number().int().min(1).max(360).default(15),
  sortOrder: z.number().int().min(0).max(9999).default(0),
  variants: z.array(productVariantSchema).max(20).optional().default([]),
});

export const productUpdateSchema = productCreateSchema.partial().omit({ initialStock: true });

export const categorySchema = z.object({
  name: z.string().trim().min(2, "Nama kategori minimal 2 karakter").max(80),
  description: z.string().trim().max(500).optional().default(""),
  imageUrl: emptyToNull(z.string().trim().max(500)),
  sortOrder: z.number().int().min(0).max(999).default(0),
  isActive: z.boolean().default(true),
});

// ── INVENTORY, INGREDIENTS, RECIPES ────────────────────────────────

export const ingredientSchema = z.object({
  name: z.string().trim().min(2, "Nama bahan baku minimal 2 karakter").max(100),
  sku: emptyToNull(z.string().trim().max(40)),
  unitId: uuid,
  costPerUnit: money.default(0),
  minStock: money.default(0),
  initialStock: money.default(0),
  isActive: z.boolean().default(true),
});
export const ingredientUpdateSchema = ingredientSchema.partial().omit({ initialStock: true });

export const recipeSchema = z.object({
  name: z.string().trim().min(2).max(120).optional().default("Resep"),
  yieldQty: z.number().finite().positive("Hasil produksi harus > 0").default(1),
  notes: z.string().trim().max(1000).optional().default(""),
  isActive: z.boolean().default(true),
  items: z.array(z.object({
    ingredientId: uuid,
    quantity: z.number().finite().positive("Jumlah bahan harus > 0"),
    unitId: uuid,
  })).max(80),
});

export const stockInSchema = z.object({
  itemType: z.enum(["PRODUCT", "INGREDIENT"]),
  productId: uuid.nullish(),
  ingredientId: uuid.nullish(),
  quantity: z.number().finite().positive("Jumlah harus > 0"),
  unitCost: z.number().finite().min(0).optional(),
  notes: z.string().trim().max(300).optional(),
}).refine((d) => (d.itemType === "PRODUCT" ? Boolean(d.productId) : Boolean(d.ingredientId)), {
  message: "Produk/bahan baku wajib dipilih", path: ["productId"],
});

export const adjustmentSchema = z.object({
  itemType: z.enum(["PRODUCT", "INGREDIENT"]),
  productId: uuid.nullish(),
  ingredientId: uuid.nullish(),
  mode: z.enum(["delta", "set"]).default("delta"),
  quantity: z.number().finite(),
  movementType: z.enum(["ADJUSTMENT", "WASTE", "OPNAME", "RETURN"]).default("ADJUSTMENT"),
  reason: z.string().trim().min(3, "Alasan minimal 3 karakter").max(300),
}).refine((d) => (d.itemType === "PRODUCT" ? Boolean(d.productId) : Boolean(d.ingredientId)), {
  message: "Produk/bahan baku wajib dipilih", path: ["productId"],
});

export const purchaseSchema = z.object({
  supplierId: emptyToNull(uuid),
  purchaseDate: zWibDate,
  notes: z.string().trim().max(500).optional(),
  items: z.array(z.object({
    ingredientId: uuid,
    quantity: z.number().finite().positive("Jumlah harus > 0"),
    unitCost: z.number().finite().min(0, "Harga tidak boleh negatif"),
  })).min(1, "Minimal 1 item pembelian"),
});

export const supplierSchema = z.object({
  name: z.string().trim().min(2, "Nama supplier minimal 2 karakter").max(120),
  contactName: emptyToNull(z.string().trim().max(80)),
  phone: emptyToNull(zPhone),
  address: emptyToNull(z.string().trim().max(300)),
  notes: emptyToNull(z.string().trim().max(500)),
  isActive: z.boolean().default(true),
});

// ── ORDERS ─────────────────────────────────────────────────────────

export const orderItemInputSchema = z.object({
  productId: uuid,
  variantId: emptyToNull(uuid),
  quantity: z.number().int().min(1, "Jumlah minimal 1").max(50, "Jumlah maksimal 50"),
  notes: z.string().trim().max(200).optional(),
});

export const onlineOrderSchema = z.object({
  customerName: z.string().trim().min(2, "Nama minimal 2 karakter").max(80),
  customerPhone: zPhone,
  customerEmail: emptyToNull(z.string().trim().email("Email tidak valid").max(120)),
  address: z.string().trim().min(5, "Alamat minimal 5 karakter").max(400),
  zoneId: uuid,
  kecamatan: z.string().trim().min(2).max(80),
  village: z.string().trim().max(80).optional().default(""),
  landmark: z.string().trim().max(200).optional().default(""),
  lat: emptyToNull(z.number().finite().min(-90).max(90)),
  lng: emptyToNull(z.number().finite().min(-180).max(180)),
  notes: z.string().trim().max(500).optional().default(""),
  scheduleType: z.enum(["ASAP", "SCHEDULED"]).default("ASAP"),
  scheduledAt: z.string().optional().nullable(),
  paymentMethod: z.enum(["COD", "BANK_TRANSFER", "QRIS"]),
  voucherCode: z.string().trim().max(40).optional().nullable(),
  items: z.array(orderItemInputSchema).min(1, "Keranjang masih kosong").max(60),
}).superRefine((d, ctx) => {
  if (d.scheduleType === "SCHEDULED") {
    if (!d.scheduledAt) { ctx.addIssue({ code: "custom", message: "Waktu pengiriman wajib dipilih", path: ["scheduledAt"] }); return; }
    const t = new Date(d.scheduledAt);
    if (Number.isNaN(t.getTime())) { ctx.addIssue({ code: "custom", message: "Waktu pengiriman tidak valid", path: ["scheduledAt"] }); return; }
    if (t.getTime() < Date.now() - 5 * 60_000) { ctx.addIssue({ code: "custom", message: "Waktu pengiriman tidak boleh di masa lalu", path: ["scheduledAt"] }); }
  }
});

export const posOrderSchema = z.object({
  items: z.array(orderItemInputSchema).min(1, "Keranjang masih kosong").max(60),
  paymentMethod: z.enum(["CASH", "BANK_TRANSFER", "QRIS"]),
  receivedAmount: z.number().finite().min(0).optional(),
  discount: money.optional().default(0),
  voucherCode: z.string().trim().max(40).optional().nullable(),
  notes: z.string().trim().max(300).optional().default(""),
  customerName: z.string().trim().max(80).optional().default(""),
  customerPhone: z.string().trim().max(20).optional().default(""),
});

export const statusUpdateSchema = z.object({
  status: z.enum(["PENDING", "CONFIRMED", "PREPARING", "READY", "OUT_FOR_DELIVERY", "DELIVERED", "CANCELLED"]),
  note: z.string().trim().max(300).optional(),
});

export const cancelOrderSchema = z.object({
  reason: z.string().trim().min(3, "Alasan pembatalan minimal 3 karakter").max(300),
});

export const kitchenNotesSchema = z.object({ kitchenNotes: z.string().trim().max(300) });

// ── DELIVERY ───────────────────────────────────────────────────────

export const deliveryAssignSchema = z.object({
  courierId: emptyToNull(uuid),
  courierName: z.string().trim().max(80).optional(),
  notes: z.string().trim().max(300).optional(),
});

export const deliveryStatusSchema = z.object({
  status: z.enum(["ASSIGNED", "IN_TRANSIT", "DELIVERED", "FAILED"]),
  receiverName: z.string().trim().max(80).optional(),
  note: z.string().trim().max(300).optional(),
});

// ── PAYMENTS ───────────────────────────────────────────────────────

export const paymentVerifySchema = z.object({
  reference: z.string().trim().max(100).optional(),
  notes: z.string().trim().max(300).optional(),
  receivedAmount: z.number().finite().min(0).optional(),
});

export const paymentRejectSchema = z.object({ reason: z.string().trim().min(3).max(300) });
export const paymentRefundSchema = z.object({ reason: z.string().trim().min(3).max(300) });

// ── FINANCE ────────────────────────────────────────────────────────

export const expenseSchema = z.object({
  categoryId: uuid,
  date: zWibDate,
  description: z.string().trim().min(2, "Keterangan minimal 2 karakter").max(200),
  amount: z.number().finite().positive("Nominal harus lebih dari 0"),
  paymentMethod: z.string().trim().max(40).optional().nullable(),
  reference: z.string().trim().max(100).optional().nullable(),
});

export const expenseCategorySchema = z.object({
  name: z.string().trim().min(2).max(80),
  description: z.string().trim().max(300).optional().default(""),
  isActive: z.boolean().default(true),
});

// ── VOUCHERS ───────────────────────────────────────────────────────

export const voucherBaseSchema = z.object({
  code: z.string().trim().min(3, "Kode minimal 3 karakter").max(30).regex(/^[A-Za-z0-9_-]+$/, "Kode hanya boleh huruf, angka, - dan _"),
  name: z.string().trim().min(2, "Nama promo minimal 2 karakter").max(100),
  description: z.string().trim().max(300).optional().default(""),
  discountType: z.enum(["PERCENTAGE", "FIXED"]),
  discountValue: z.number().finite().positive("Nilai diskon harus > 0"),
  minPurchase: money.default(0),
  maxDiscount: optionalMoney,
  quota: z.number().int().min(1).nullable().optional(),
  startsAt: zWibDate.nullable().optional(),
  expiresAt: zWibDate.nullable().optional(),
  isActive: z.boolean().default(true),
});
export const voucherSchema = voucherBaseSchema.superRefine((d, ctx) => {
  if (d.discountType === "PERCENTAGE" && d.discountValue > 100) {
    ctx.addIssue({ code: "custom", message: "Diskon persen maksimal 100", path: ["discountValue"] });
  }
  if (d.startsAt && d.expiresAt && d.expiresAt <= d.startsAt) {
    ctx.addIssue({ code: "custom", message: "Tanggal berakhir harus setelah tanggal mulai", path: ["expiresAt"] });
  }
});

// ── SETTINGS & ZONES ───────────────────────────────────────────────

export const bankAccountSchema = z.object({
  bankName: z.string().trim().min(1).max(60),
  accountNumber: z.string().trim().min(4).max(40),
  accountHolder: z.string().trim().min(2).max(80),
});

export const settingsUpdateSchema = z.object({
  businessName: z.string().trim().min(2).max(100).optional(),
  tagline: z.string().trim().max(160).optional(),
  logoUrl: emptyToNull(z.string().trim().max(500)).optional(),
  bannerUrl: emptyToNull(z.string().trim().max(500)).optional(),
  address: z.string().trim().min(5).max(300).optional(),
  whatsappNumber: zPhone.optional(),
  contactEmail: emptyToNull(z.string().trim().email().max(120)).optional(),
  contactPhone: emptyToNull(zPhone).optional(),
  hoursOpen: z.string().regex(/^\d{2}:\d{2}$/, "Format jam HH:MM").optional(),
  hoursClose: z.string().regex(/^\d{2}:\d{2}$/, "Format jam HH:MM").optional(),
  storeStatusMode: z.enum(["AUTO", "OPEN", "CLOSED"]).optional(),
  operatingDays: z.array(z.number().int().min(0).max(6)).optional(),
  holidays: z.array(z.string().regex(/^\d{4}-\d{2}-\d{2}$/)).optional(),
  minOrder: money.optional(),
  deliveryRadiusKm: optionalMoney.optional(),
  cancellationPolicy: z.string().trim().max(1000).optional(),
  bankAccounts: z.array(bankAccountSchema).max(10).optional(),
  qrisInfo: z.object({
    enabled: z.boolean().default(false),
    merchantName: z.string().trim().max(100).optional().default(""),
    imageUrl: z.string().trim().max(500).optional().default(""),
    notes: z.string().trim().max(300).optional().default(""),
  }).optional(),
  socialMedia: z.object({
    instagram: z.string().trim().max(200).optional().default(""),
    facebook: z.string().trim().max(200).optional().default(""),
    tiktok: z.string().trim().max(200).optional().default(""),
  }).optional(),
});

export const zoneSchema = z.object({
  name: z.string().trim().min(2, "Nama zona minimal 2 karakter").max(80),
  kecamatan: z.string().trim().min(2, "Kecamatan wajib diisi").max(80),
  villages: z.array(z.string().trim().min(1).max(80)).max(100).optional().default([]),
  fee: money.default(0),
  minOrder: money.default(0),
  freeDeliveryMin: optionalMoney,
  isActive: z.boolean().default(true),
  sortOrder: z.number().int().min(0).max(999).default(0),
});

// ── CUSTOMERS, ADDRESSES, REVIEWS ──────────────────────────────────

export const customerCreateSchema = z.object({
  name: z.string().trim().min(2).max(80),
  phone: zPhone,
  email: emptyToNull(z.string().trim().email().max(120)),
  notes: z.string().trim().max(500).optional().default(""),
  isActive: z.boolean().default(true),
});
export const customerUpdateSchema = customerCreateSchema.partial();

export const addressSchema = z.object({
  label: z.string().trim().max(40).optional().default("Rumah"),
  recipientName: z.string().trim().min(2, "Nama penerima minimal 2 karakter").max(80),
  phone: zPhone,
  address: z.string().trim().min(5, "Alamat minimal 5 karakter").max(400),
  kecamatan: z.string().trim().min(2).max(80),
  village: z.string().trim().max(80).optional().default(""),
  landmark: z.string().trim().max(200).optional().default(""),
  lat: emptyToNull(z.number().finite().min(-90).max(90)),
  lng: emptyToNull(z.number().finite().min(-180).max(180)),
  isDefault: z.boolean().default(false),
});

export const reviewSchema = z.object({
  orderId: uuid,
  productId: uuid,
  token: z.string().max(120).optional(),
  rating: z.number().int().min(1, "Rating minimal 1").max(5, "Rating maksimal 5"),
  comment: z.string().trim().max(500).optional().default(""),
  customerName: z.string().trim().max(80).optional(),
});

export const voucherValidateSchema = z.object({
  code: z.string().trim().min(1, "Kode voucher wajib diisi").max(40),
  subtotal: z.number().finite().min(0),
});

// ── WHATSAPP ───────────────────────────────────────────────────────

export const whatsappSendSchema = z.object({
  phone: zPhone,
  message: z.string().trim().min(1, "Pesan wajib diisi").max(1000),
  templateKey: z.string().trim().max(60).optional().default("manual"),
});
