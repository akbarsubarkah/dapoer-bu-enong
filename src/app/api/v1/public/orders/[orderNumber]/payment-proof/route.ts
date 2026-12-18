import type { NextRequest } from "next/server";
import { apiHandler, ok, ApiError } from "@/lib/api";
import { getSession } from "@/lib/auth";
import { uploadPaymentProof } from "@/lib/payment-service";

export const dynamic = "force-dynamic";

export const POST = apiHandler(async (req: NextRequest, ctx: { params: Promise<{ orderNumber: string }> }) => {
  const { orderNumber } = await ctx.params;
  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    throw new ApiError("Gunakan multipart/form-data dengan field file.", 400, "INVALID_FORM");
  }
  const file = form.get("file");
  if (!(file instanceof File)) throw new ApiError("File bukti pembayaran wajib diunggah.", 422, "FILE_REQUIRED");
  const note = typeof form.get("note") === "string" ? String(form.get("note")) : undefined;
  const token = (typeof form.get("token") === "string" && String(form.get("token"))) || req.nextUrl.searchParams.get("token");
  const session = await getSession();

  const order = await uploadPaymentProof({ orderNumber, token, session, file, note });
  const payment = order.payment;
  return ok({
    orderNumber: order.orderNumber, status: order.status, paymentStatus: order.paymentStatus,
    payment: payment ? { status: payment.status, method: payment.method, proofs: payment.proofs.length } : null,
  });
});
