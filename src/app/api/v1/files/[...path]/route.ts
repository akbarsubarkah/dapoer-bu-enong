import type { NextRequest } from "next/server";
import { apiHandler, ApiError } from "@/lib/api";
import { readUpload } from "@/lib/storage";

export const dynamic = "force-dynamic";

export const GET = apiHandler(async (_req: NextRequest, ctx: { params: Promise<{ path: string[] }> }) => {
  const { path: parts } = await ctx.params;
  const key = (parts || []).join("/");
  const file = await readUpload(key);
  if (!file) throw new ApiError("File tidak ditemukan.", 404, "FILE_NOT_FOUND");
  return new Response(new Uint8Array(file.buffer), {
    status: 200,
    headers: {
      "Content-Type": file.mime,
      "Content-Length": String(file.buffer.length),
      "Cache-Control": "public, max-age=31536000, immutable",
      "X-Content-Type-Options": "nosniff",
    },
  });
});
