import type {
  DeliveryStatus, DiscountType, KitchenTicketStatus, MovementType, NotificationType,
  OrderSource, OrderStatus, PaymentMethod, PaymentStatus, PurchaseStatus, UserRole, FulfillmentType,
} from "@prisma/client";

export const APP_NAME = "Dapoer Bu Enong";
export const APP_TAGLINE = "Masakan Rumahan, Rasa Istimewa.";

export type BadgeTone = "amber" | "blue" | "violet" | "teal" | "green" | "red" | "gray" | "orange" | "maroon";

export const BADGE_CLASS: Record<BadgeTone, string> = {
  amber: "bg-amber-50 text-amber-700 border-amber-200",
  orange: "bg-orange-50 text-orange-700 border-orange-200",
  blue: "bg-sky-50 text-sky-700 border-sky-200",
  violet: "bg-violet-50 text-violet-700 border-violet-200",
  teal: "bg-teal-50 text-teal-700 border-teal-200",
  green: "bg-emerald-50 text-emerald-700 border-emerald-200",
  red: "bg-rose-50 text-rose-700 border-rose-200",
  gray: "bg-stone-100 text-stone-600 border-stone-200",
  maroon: "bg-[#8a2b33]/10 text-[#8a2b33] border-[#8a2b33]/20",
};

export const ORDER_STATUSES: OrderStatus[] = [
  "PENDING", "CONFIRMED", "PREPARING", "READY", "OUT_FOR_DELIVERY", "DELIVERED", "CANCELLED",
];

export const ORDER_STATUS_META: Record<OrderStatus, { label: string; short: string; tone: BadgeTone; description: string }> = {
  PENDING: { label: "Menunggu Konfirmasi", short: "Baru", tone: "amber", description: "Pesanan diterima dan menunggu konfirmasi admin." },
  CONFIRMED: { label: "Dikonfirmasi", short: "Dikonfirmasi", tone: "blue", description: "Pesanan dikonfirmasi dan stok telah dicatat." },
  PREPARING: { label: "Sedang Disiapkan", short: "Diproses", tone: "violet", description: "Dapur sedang menyiapkan pesanan Anda." },
  READY: { label: "Siap Diambil / Dikirim", short: "Siap", tone: "teal", description: "Pesanan siap diantar atau diambil." },
  OUT_FOR_DELIVERY: { label: "Dalam Pengiriman", short: "Dikirim", tone: "orange", description: "Pesanan sedang dalam perjalanan." },
  DELIVERED: { label: "Selesai", short: "Selesai", tone: "green", description: "Pesanan telah diterima pelanggan." },
  CANCELLED: { label: "Dibatalkan", short: "Dibatalkan", tone: "red", description: "Pesanan dibatalkan." },
};

export const TRACKING_STEPS: { status: OrderStatus; label: string }[] = [
  { status: "PENDING", label: "Dipesan" },
  { status: "CONFIRMED", label: "Dikonfirmasi" },
  { status: "PREPARING", label: "Diproses" },
  { status: "READY", label: "Siap" },
  { status: "OUT_FOR_DELIVERY", label: "Dikirim" },
  { status: "DELIVERED", label: "Selesai" },
];

export const ORDER_SOURCE_LABEL: Record<OrderSource, string> = { ONLINE: "Online", POS: "POS" };
export const FULFILLMENT_LABEL: Record<FulfillmentType, string> = { DELIVERY: "Diantar", PICKUP: "Diambil Sendiri" };

export const PAYMENT_METHOD_LABEL: Record<PaymentMethod, string> = {
  COD: "COD (Bayar di Tempat)",
  BANK_TRANSFER: "Transfer Bank",
  QRIS: "QRIS",
  CASH: "Tunai",
};
export const PAYMENT_METHOD_SHORT: Record<PaymentMethod, string> = {
  COD: "COD", BANK_TRANSFER: "Transfer", QRIS: "QRIS", CASH: "Tunai",
};

export const PAYMENT_STATUS_META: Record<PaymentStatus, { label: string; tone: BadgeTone }> = {
  PENDING: { label: "Belum Dibayar", tone: "gray" },
  WAITING_VERIFICATION: { label: "Menunggu Verifikasi", tone: "amber" },
  PAID: { label: "Lunas", tone: "green" },
  FAILED: { label: "Ditolak", tone: "red" },
  REFUNDED: { label: "Dikembalikan", tone: "violet" },
};

export const DELIVERY_STATUS_META: Record<DeliveryStatus, { label: string; tone: BadgeTone }> = {
  PENDING: { label: "Belum Ditugaskan", tone: "gray" },
  ASSIGNED: { label: "Kurir Ditugaskan", tone: "blue" },
  IN_TRANSIT: { label: "Sedang Dikirim", tone: "orange" },
  DELIVERED: { label: "Terkirim", tone: "green" },
  FAILED: { label: "Gagal Kirim", tone: "red" },
};

export const DELIVERY_FLOW: DeliveryStatus[] = ["PENDING", "ASSIGNED", "IN_TRANSIT", "DELIVERED"];

export const TICKET_STATUS_META: Record<KitchenTicketStatus, { label: string; tone: BadgeTone }> = {
  WAITING: { label: "Menunggu", tone: "amber" },
  PREPARING: { label: "Disiapkan", tone: "violet" },
  READY: { label: "Siap", tone: "teal" },
  COMPLETED: { label: "Selesai", tone: "green" },
  CANCELLED: { label: "Batal", tone: "red" },
};

export const MOVEMENT_LABEL: Record<MovementType, string> = {
  INITIAL: "Stok Awal", IN: "Stok Masuk", OUT: "Stok Keluar", ADJUSTMENT: "Penyesuaian",
  SALE: "Penjualan", SALE_REVERT: "Pembatalan Penjualan", PURCHASE: "Pembelian",
  WASTE: "Waste / Terbuang", OPNAME: "Stock Opname", RETURN: "Retur",
};

export const ROLE_LABEL: Record<UserRole, string> = {
  ADMIN: "Admin", CASHIER: "Kasir", KITCHEN: "Dapur", COURIER: "Kurir", CUSTOMER: "Pelanggan",
};

export const NOTIFICATION_TYPE_META: Record<NotificationType, { label: string; tone: BadgeTone }> = {
  ORDER_NEW: { label: "Pesanan Baru", tone: "amber" },
  ORDER_STATUS: { label: "Status Pesanan", tone: "blue" },
  PAYMENT: { label: "Pembayaran", tone: "green" },
  LOW_STOCK: { label: "Stok Menipis", tone: "orange" },
  OUT_OF_STOCK: { label: "Stok Habis", tone: "red" },
  CANCEL: { label: "Pembatalan", tone: "red" },
  SYSTEM: { label: "Sistem", tone: "gray" },
};

export const DISCOUNT_TYPE_LABEL: Record<DiscountType, string> = { PERCENTAGE: "Persen (%)", FIXED: "Nominal (Rp)" };
export const PURCHASE_STATUS_LABEL: Record<PurchaseStatus, string> = { RECEIVED: "Diterima", CANCELLED: "Dibatalkan" };

export const DAY_NAMES = ["Minggu", "Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu"];
export const DAY_ORDER = [1, 2, 3, 4, 5, 6, 0];

export const KECAMATAN_PANDEGLANG = [
  "Jiput", "Pandeglang", "Carita", "Labuan", "Pagelaran", "Panimbang", "Patia", "Sukaresmi",
  "Cimanuk", "Mekarjaya", "Menes", "Saketi", "Bojong", "Picung", "Sindangresmi", "Angsana",
  "Banjar", "Cadasari", "Cigeulis", "Cikedal", "Cipeucang", "Cisata", "Karangtanjung", "Koroncong",
  "Mandalawangi", "Munjul", "Pulosari", "Sobang", "Teluk Pandeglang",
];

export const DEFAULT_EXPENSE_CATEGORIES = [
  "Bahan Baku", "Kemasan", "Operasional", "Gas & Listrik", "Transportasi", "Gaji", "Sewa", "Lain-lain",
];
