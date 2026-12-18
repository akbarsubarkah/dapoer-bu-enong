import { NextRequest, NextResponse } from "next/server";
import { z, ZodError } from "zod";
import type { UserRole } from "@prisma/client";
import { getSession, type SessionUser } from "./auth";
import { can, type Permission } from "./permissions";
import { prisma } from "./prisma";
import { ApiError, isHttpError } from "./errors";

export { ApiError };

export type ApiMeta = Record<string, unknown>;

export function ok<T>(data: T, init?: { status?: number; meta?: ApiMeta; headers?: HeadersInit }): NextResponse {
  return NextResponse.json(
    { success: true, data, ...(init?.meta ? { meta: init.meta } : {}) },
    { status: init?.status ?? 200, headers: init?.headers }
  );
}

export function fail(message: string, status = 400, code?: string, details?: unknown): NextResponse {
  return NextResponse.json({ success: false, error: { message, ...(code ? { code } : {}), ...(details !== undefined ? { details } : {}) } }, { status });
}

type Handler<Ctx> = (req: NextRequest, ctx: Ctx) => Promise<Response>;

export function apiHandler<Ctx = unknown>(fn: Handler<Ctx>): Handler<Ctx> {
  return async (req, ctx) => {
    try {
      enforceSameOrigin(req);
      return await fn(req, ctx);
    } catch (e) {
      return errorResponse(e, req);
    }
  };
}

export function errorResponse(e: unknown, req?: NextRequest): NextResponse {
  if (e instanceof ZodError) {
    const details = e.issues.map((i) => ({ path: i.path.join("."), message: i.message }));
    return fail("Data yang dikirim tidak valid.", 422, "VALIDATION_ERROR", details);
  }
  if (isHttpError(e)) {
    return fail(e.message, e.status, e.code, e.details);
  }
  const err = e as { code?: string; meta?: { target?: unknown }; message?: string };
  if (err?.code === "P2002") {
    return fail("Data dengan nilai unik yang sama sudah ada.", 409, "CONFLICT", err.meta?.target);
  }
  if (err?.code === "P2025") {
    return fail("Data tidak ditemukan.", 404, "NOT_FOUND");
  }
  if (err?.code === "P2003") {
    return fail("Data masih digunakan oleh data lain.", 409, "FOREIGN_KEY_CONSTRAINT");
  }
  if (e instanceof SyntaxError) {
    return fail("Format JSON tidak valid.", 400, "INVALID_JSON");
  }
  console.error("[api] unhandled error", req ? `${req.method} ${req.nextUrl.pathname}` : "", e);
  return fail("Terjadi kesalahan pada server.", 500, "INTERNAL_ERROR");
}

export async function readJson<S extends z.ZodTypeAny>(req: NextRequest, schema: S): Promise<z.output<S>> {
  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    throw new ApiError("Format JSON tidak valid.", 400, "INVALID_JSON");
  }
  return schema.parse(raw) as z.output<S>;
}

export function getSessionUser(): Promise<SessionUser | null> {
  return getSession();
}

export async function requireUser(roles?: UserRole[]): Promise<SessionUser> {
  const session = await getSession();
  if (!session) throw new ApiError("Silakan masuk terlebih dahulu.", 401, "UNAUTHENTICATED");
  if (roles && roles.length > 0 && !roles.includes(session.role)) {
    throw new ApiError("Anda tidak memiliki akses untuk tindakan ini.", 403, "FORBIDDEN");
  }
  return session;
}

export async function requirePermission(permission: Permission): Promise<SessionUser> {
  const session = await getSession();
  if (!session) throw new ApiError("Silakan masuk terlebih dahulu.", 401, "UNAUTHENTICATED");
  if (!can(session.role, permission)) throw new ApiError("Anda tidak memiliki akses untuk tindakan ini.", 403, "FORBIDDEN");
  return session;
}

export function getClientIp(req: NextRequest): string {
  return (
    req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    req.headers.get("x-real-ip") ||
    "127.0.0.1"
  );
}

const g = globalThis as unknown as { __dbeRate?: Map<string, { count: number; resetAt: number }> };
function rateStore() {
  if (!g.__dbeRate) g.__dbeRate = new Map();
  return g.__dbeRate;
}

export function rateLimit(key: string, limit: number, windowMs = 60_000): { allowed: boolean; retryAfter: number } {
  const store = rateStore();
  const now = Date.now();
  if (store.size > 5000) {
    for (const [k, v] of store) if (v.resetAt < now) store.delete(k);
  }
  const cur = store.get(key);
  if (!cur || cur.resetAt <= now) {
    store.set(key, { count: 1, resetAt: now + windowMs });
    return { allowed: true, retryAfter: 0 };
  }
  cur.count++;
  if (cur.count > limit) return { allowed: false, retryAfter: Math.ceil((cur.resetAt - now) / 1000) };
  return { allowed: true, retryAfter: 0 };
}

export function enforceRateLimit(req: NextRequest, bucket: string, limit: number, windowMs = 60_000): void {
  const res = rateLimit(`${bucket}:${getClientIp(req)}`, limit, windowMs);
  if (!res.allowed) {
    throw new ApiError(`Terlalu banyak permintaan. Coba lagi dalam ${res.retryAfter} detik.`, 429, "RATE_LIMITED");
  }
}

export function parsePagination(sp: URLSearchParams, defaultLimit = 20, maxLimit = 100): { page: number; limit: number; skip: number; take: number } {
  const page = Math.max(1, Number.parseInt(sp.get("page") || "1", 10) || 1);
  const limit = Math.min(maxLimit, Math.max(1, Number.parseInt(sp.get("limit") || String(defaultLimit), 10) || defaultLimit));
  return { page, limit, skip: (page - 1) * limit, take: limit };
}

export function pageMeta(total: number, page: number, limit: number): ApiMeta {
  return { total, page, limit, totalPages: Math.max(1, Math.ceil(total / limit)) };
}

export function getIdempotencyKey(req: NextRequest): string | null {
  const key = req.headers.get("idempotency-key") || req.headers.get("x-idempotency-key");
  if (!key) return null;
  const trimmed = key.trim();
  if (!/^[A-Za-z0-9._:-]{8,120}$/.test(trimmed)) {
    throw new ApiError("Idempotency-Key tidak valid (8-120 karakter alfanumerik).", 400, "INVALID_IDEMPOTENCY_KEY");
  }
  return trimmed;
}

export async function handleIdempotent<T>(args: {
  key: string | null;
  scope: string;
  requestHash?: string;
  run: () => Promise<T>;
}): Promise<{ data: T; replayed: boolean }> {
  if (!args.key) return { data: await args.run(), replayed: false };
  const fullKey = `${args.scope}:${args.key}`;
  const existing = await prisma.idempotencyKey.findUnique({ where: { key: fullKey } });
  if (existing) {
    if (args.requestHash && existing.requestHash && existing.requestHash !== args.requestHash) {
      throw new ApiError("Idempotency-Key sudah dipakai untuk permintaan yang berbeda.", 409, "IDEMPOTENCY_CONFLICT");
    }
    return { data: JSON.parse(JSON.stringify(existing.response)) as T, replayed: true };
  }
  const data = await args.run();
  const serialized = JSON.parse(JSON.stringify(data));
  try {
    await prisma.idempotencyKey.create({
      data: {
        key: fullKey,
        scope: args.scope,
        requestHash: args.requestHash ?? null,
        statusCode: 200,
        response: serialized,
        expiresAt: new Date(Date.now() + 7 * 24 * 3600 * 1000),
      },
    });
  } catch (e) {
    const code = (e as { code?: string })?.code;
    if (code === "P2002") {
      const again = await prisma.idempotencyKey.findUnique({ where: { key: fullKey } });
      if (again) return { data: JSON.parse(JSON.stringify(again.response)) as T, replayed: true };
    }
    throw e;
  }
  return { data, replayed: false };
}

/** Proteksi CSRF sederhana: tolak Origin lintas situs untuk request yang mengubah data. */
export function enforceSameOrigin(req: NextRequest): void {
  if (!req || req.method === "GET" || req.method === "HEAD" || req.method === "OPTIONS") return;
  const origin = req.headers.get("origin");
  if (!origin) return;
  try {
    const originHost = new URL(origin).host;
    const allowed = new Set<string>();
    const host = req.headers.get("host");
    const fwdHost = req.headers.get("x-forwarded-host");
    if (host) allowed.add(host);
    if (fwdHost) allowed.add(fwdHost);
    try {
      const site = new URL(process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3200");
      allowed.add(site.host);
    } catch { /* ignore */ }
    if (!allowed.has(originHost)) {
      throw new ApiError("Permintaan lintas situs ditolak.", 403, "CSRF_REJECTED");
    }
  } catch (e) {
    if (e instanceof ApiError) throw e;
  }
}

export { parseRange } from "./format";
