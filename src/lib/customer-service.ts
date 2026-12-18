import { Prisma, type UserRole } from "@prisma/client";
import { prisma } from "./prisma";
import { ApiError } from "./errors";
import { normalizePhone } from "./format";
import { orderInclude } from "./order-service";

export async function getCustomerByUserId(userId: string) {
  return prisma.customer.findUnique({
    where: { userId },
    include: { user: { select: { id: true, name: true, email: true, phone: true, role: true } } },
  });
}

export async function getAccountOverview(userId: string) {
  const customer = await prisma.customer.findUnique({
    where: { userId },
    include: {
      user: { select: { id: true, name: true, email: true, phone: true } },
      addresses: { where: { deletedAt: null }, orderBy: [{ isDefault: "desc" }, { createdAt: "desc" }] },
      orders: {
        orderBy: { createdAt: "desc" }, take: 40,
        include: { items: true, payment: { select: { method: true, status: true } }, delivery: { select: { status: true, courierName: true } }, reviews: { select: { productId: true } } },
      },
    },
  });
  if (!customer) throw new ApiError("Profil pelanggan tidak ditemukan.", 404, "CUSTOMER_NOT_FOUND");
  return customer;
}

export async function updateCustomerProfile(userId: string, input: { name?: string; email?: string | null }) {
  const customer = await getCustomerByUserId(userId);
  if (!customer) throw new ApiError("Profil pelanggan tidak ditemukan.", 404, "CUSTOMER_NOT_FOUND");
  const name = input.name?.trim();
  if (name) {
    await prisma.user.update({ where: { id: userId }, data: { name } });
  }
  return prisma.customer.update({
    where: { id: customer.id },
    data: {
      ...(name ? { name } : {}),
      ...(input.email !== undefined ? { email: input.email || null } : {}),
    },
  });
}

export async function listCustomerAddresses(userId: string) {
  const customer = await getCustomerByUserId(userId);
  if (!customer) throw new ApiError("Profil pelanggan tidak ditemukan.", 404, "CUSTOMER_NOT_FOUND");
  return prisma.customerAddress.findMany({
    where: { customerId: customer.id, deletedAt: null },
    orderBy: [{ isDefault: "desc" }, { createdAt: "desc" }],
  });
}

async function requireCustomerId(userId: string): Promise<string> {
  const customer = await getCustomerByUserId(userId);
  if (!customer) throw new ApiError("Profil pelanggan tidak ditemukan.", 404, "CUSTOMER_NOT_FOUND");
  return customer.id;
}

export async function createCustomerAddress(userId: string, input: {
  label: string; recipientName: string; phone: string; address: string; kecamatan: string;
  village?: string; landmark?: string; lat?: number | null; lng?: number | null; isDefault?: boolean;
}) {
  const customerId = await requireCustomerId(userId);
  const count = await prisma.customerAddress.count({ where: { customerId, deletedAt: null } });
  const makeDefault = Boolean(input.isDefault) || count === 0;
  return prisma.$transaction(async (tx) => {
    if (makeDefault) await tx.customerAddress.updateMany({ where: { customerId, deletedAt: null }, data: { isDefault: false } });
    return tx.customerAddress.create({
      data: {
        customerId, label: input.label || "Rumah", recipientName: input.recipientName.trim(), phone: normalizePhone(input.phone),
        address: input.address.trim(), kecamatan: input.kecamatan.trim(), village: input.village?.trim() || null,
        landmark: input.landmark?.trim() || null, lat: input.lat ?? null, lng: input.lng ?? null, isDefault: makeDefault,
      },
    });
  });
}

export async function updateCustomerAddress(userId: string, addressId: string, input: Record<string, unknown>) {
  const customerId = await requireCustomerId(userId);
  const existing = await prisma.customerAddress.findFirst({ where: { id: addressId, customerId, deletedAt: null } });
  if (!existing) throw new ApiError("Alamat tidak ditemukan.", 404, "ADDRESS_NOT_FOUND");
  const data: Prisma.CustomerAddressUpdateInput = {};
  if (typeof input.label === "string") data.label = input.label;
  if (typeof input.recipientName === "string") data.recipientName = input.recipientName;
  if (typeof input.phone === "string") data.phone = normalizePhone(input.phone);
  if (typeof input.address === "string") data.address = input.address;
  if (typeof input.kecamatan === "string") data.kecamatan = input.kecamatan;
  if (typeof input.village === "string") data.village = input.village;
  if (typeof input.landmark === "string") data.landmark = input.landmark;
  if (typeof input.lat === "number" || input.lat === null) data.lat = input.lat as number | null;
  if (typeof input.lng === "number" || input.lng === null) data.lng = input.lng as number | null;
  const makeDefault = input.isDefault === true;
  return prisma.$transaction(async (tx) => {
    if (makeDefault) await tx.customerAddress.updateMany({ where: { customerId, deletedAt: null, id: { not: addressId } }, data: { isDefault: false } });
    return tx.customerAddress.update({
      where: { id: addressId },
      data: { ...data, ...(typeof input.isDefault === "boolean" ? { isDefault: input.isDefault } : {}) },
    });
  });
}

export async function deleteCustomerAddress(userId: string, addressId: string) {
  const customerId = await requireCustomerId(userId);
  const existing = await prisma.customerAddress.findFirst({ where: { id: addressId, customerId, deletedAt: null } });
  if (!existing) throw new ApiError("Alamat tidak ditemukan.", 404, "ADDRESS_NOT_FOUND");
  await prisma.customerAddress.update({ where: { id: addressId }, data: { deletedAt: new Date(), isDefault: false } });
  return { deleted: true };
}

export async function listCustomerOrders(userId: string) {
  const customerId = await requireCustomerId(userId);
  const orders = await prisma.order.findMany({
    where: { customerId },
    orderBy: { createdAt: "desc" }, take: 50,
    include: {
      items: true,
      payment: { select: { method: true, status: true } },
      delivery: { select: { status: true, courierName: true } },
      reviews: { select: { productId: true } },
    },
  });
  return orders;
}

export async function createReview(input: {
  orderId: string; productId: string; token?: string; rating: number; comment?: string; customerName?: string;
}, session?: { id: string; role: UserRole } | null) {
  const order = await prisma.order.findUnique({
    where: { id: input.orderId },
    include: { items: true, customer: true },
  });
  if (!order) throw new ApiError("Pesanan tidak ditemukan.", 404, "ORDER_NOT_FOUND");

  let authorized = false;
  if (session?.role === "CUSTOMER" && order.customer?.userId === session.id) authorized = true;
  if (input.token && order.guestToken && input.token === order.guestToken) authorized = true;
  if (!authorized) throw new ApiError("Anda tidak berhak memberi ulasan untuk pesanan ini.", 403, "FORBIDDEN");
  if (order.status !== "DELIVERED") throw new ApiError("Ulasan hanya dapat diberikan untuk pesanan yang sudah selesai.", 409, "ORDER_NOT_DELIVERED");
  if (!order.items.some((i) => i.productId === input.productId)) throw new ApiError("Produk tidak ada dalam pesanan ini.", 422, "PRODUCT_NOT_IN_ORDER");

  const existing = await prisma.review.findFirst({ where: { orderId: order.id, productId: input.productId } });
  if (existing) throw new ApiError("Anda sudah memberi ulasan untuk produk ini pada pesanan tersebut.", 409, "ALREADY_REVIEWED");

  const review = await prisma.$transaction(async (tx) => {
    const created = await tx.review.create({
      data: {
        productId: input.productId, orderId: order.id, customerId: order.customerId,
        customerName: (input.customerName?.trim() || order.customerName).slice(0, 80),
        rating: input.rating, comment: input.comment?.trim() || null,
      },
    });
    const agg = await tx.review.aggregate({
      where: { productId: input.productId, isPublished: true },
      _avg: { rating: true }, _count: { _all: true },
    });
    await tx.product.update({
      where: { id: input.productId },
      data: {
        ratingAvg: Math.round((agg._avg.rating || 0) * 100) / 100,
        ratingCount: agg._count._all,
      },
    });
    return created;
  });
  return review;
}

export async function listAdminCustomers(args: { search?: string; page?: number; limit?: number } = {}) {
  const page = Math.max(1, args.page || 1);
  const limit = Math.min(100, Math.max(1, args.limit || 20));
  const where: Prisma.CustomerWhereInput = { deletedAt: null };
  if (args.search?.trim()) {
    where.OR = [
      { name: { contains: args.search.trim(), mode: "insensitive" } },
      { phone: { contains: args.search.trim() } },
      { email: { contains: args.search.trim(), mode: "insensitive" } },
    ];
  }
  const [total, items] = await Promise.all([
    prisma.customer.count({ where }),
    prisma.customer.findMany({
      where, orderBy: { createdAt: "desc" }, skip: (page - 1) * limit, take: limit,
      include: {
        user: { select: { id: true, email: true, role: true, lastLoginAt: true } },
        addresses: { where: { deletedAt: null }, select: { id: true, label: true, address: true, kecamatan: true, isDefault: true } },
        _count: { select: { orders: true } },
      },
    }),
  ]);
  return { total, page, limit, items };
}

export async function getAdminCustomerDetail(id: string) {
  const customer = await prisma.customer.findUnique({
    where: { id },
    include: {
      user: { select: { id: true, email: true, role: true, lastLoginAt: true } },
      addresses: { where: { deletedAt: null }, orderBy: { isDefault: "desc" } },
      orders: { orderBy: { createdAt: "desc" }, take: 25, include: orderInclude },
    },
  });
  if (!customer) throw new ApiError("Pelanggan tidak ditemukan.", 404, "CUSTOMER_NOT_FOUND");
  return customer;
}
