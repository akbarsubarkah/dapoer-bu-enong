import type { NextRequest } from "next/server";
import { apiHandler, ok, ApiError, requirePermission } from "@/lib/api";
import { saveUpload } from "@/lib/storage";
import { addDeliveryProof } from "@/lib/delivery-service";
import { plain } from "@/lib/serialize";

export const dynamic = "force-dynamic";

export const POST = apiHandler(async (req: NextRequest, ctx: { params: Promise<{ id: string }> }) => {
  const session = await requirePermission("deliveries.write");
  const { id } = await ctx.params;
  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    throw new ApiError("Gunakan multipart/form-data dengan field file.", 400, "INVALID_FORM");
  }
  const file = form.get("file");
  if (!(file instanceof File)) throw new ApiError("Foto bukti pengiriman wajib diunggah.", 422, "FILE_REQUIRED");
  const note = typeof form.get("note") === "string" ? String(form.get("note")) : undefined;
  const receiverName = typeof form.get("receiverName") === "string" ? String(form.get("receiverName")) : undefined;
  const saved = await saveUpload(file, "delivery-proof");
  const proof = await addDeliveryProof({
    deliveryId: id, imageUrl: saved.url, note, receiverName,
    actor: { id: session.id, name: session.name, role: session.role },
  });
  return ok(plain(proof), { status: 201 });
});
