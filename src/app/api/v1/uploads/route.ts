import type { NextRequest } from "next/server";
import { apiHandler, ok, ApiError, requireUser, getClientIp } from "@/lib/api";
import { saveUpload } from "@/lib/storage";
import { writeAudit } from "@/lib/audit";

export const dynamic = "force-dynamic";

export const POST = apiHandler(async (req: NextRequest) => {
  const session = await requireUser(["ADMIN"]);
  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    throw new ApiError("Gunakan multipart/form-data dengan field file.", 400, "INVALID_FORM");
  }
  const file = form.get("file");
  if (!(file instanceof File)) throw new ApiError("File wajib dipilih.", 422, "FILE_REQUIRED");
  const prefix = typeof form.get("prefix") === "string" ? String(form.get("prefix")) : "upload";
  const saved = await saveUpload(file, prefix);
  await writeAudit({ userId: session.id, userName: session.name, action: "UPLOAD_FILE", entity: "file", entityId: saved.key, ip: getClientIp(req) });
  return ok(saved, { status: 201 });
});
