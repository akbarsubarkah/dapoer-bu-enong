import { z } from "zod";
import type { NextRequest } from "next/server";
import { apiHandler, ok, readJson, rateLimit, getClientIp, ApiError } from "@/lib/api";
import { loginSchema } from "@/lib/validation";
import { authenticate, createSession } from "@/lib/auth";
import { isStaffRole } from "@/lib/permissions";
import { writeAudit } from "@/lib/audit";

export const dynamic = "force-dynamic";

const schema = loginSchema.extend({ staffOnly: z.boolean().optional() });

export const POST = apiHandler(async (req: NextRequest) => {
  const limit = Number(process.env.RATE_LIMIT_LOGIN_PER_MIN || 10);
  const rl = rateLimit(`login:${getClientIp(req)}`, Number.isFinite(limit) ? limit : 10, 60_000);
  if (!rl.allowed) throw new ApiError(`Terlalu banyak percobaan masuk. Coba lagi dalam ${rl.retryAfter} detik.`, 429, "RATE_LIMITED");

  const body = await readJson(req, schema);
  const user = await authenticate(body.email, body.password);
  if (!user) throw new ApiError("Email atau kata sandi salah.", 401, "INVALID_CREDENTIALS");
  if (!isStaffRole(user.role)) {
    throw new ApiError("Login hanya untuk staf Dapoer Bu Enong. Website publik tidak memerlukan akun — silakan pesan sebagai tamu.", 403, "STAFF_ONLY");
  }
  await createSession(user);
  await writeAudit({ userId: user.id, userName: user.name, action: "LOGIN", entity: "user", entityId: user.id, ip: getClientIp(req) });
  return ok({ user, redirectTo: "/admin" });
});
