import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { SignJWT, jwtVerify } from "jose";
import bcrypt from "bcryptjs";
import type { UserRole } from "@prisma/client";
import { prisma } from "./prisma";
import { isStaffRole } from "./permissions";

export const SESSION_COOKIE = process.env.SESSION_COOKIE_NAME || "dbe_session";
export const SESSION_MAX_AGE = 60 * 60 * 24 * 7;

export type SessionUser = {
  id: string;
  email: string;
  name: string;
  role: UserRole;
  phone?: string;
};

function secretKey(): Uint8Array {
  const secret = process.env.SESSION_SECRET || "dev-secret-please-change-0123456789abcdef";
  return new TextEncoder().encode(secret);
}

export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, 10);
}

export async function verifyPassword(password: string, hash: string): Promise<boolean> {
  return bcrypt.compare(password, hash);
}

export async function createSession(user: SessionUser): Promise<void> {
  const token = await new SignJWT({
    email: user.email,
    name: user.name,
    role: user.role,
    phone: user.phone ?? "",
  })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(user.id)
    .setIssuedAt()
    .setExpirationTime("7d")
    .sign(secretKey());

  const isHttps = (process.env.NEXT_PUBLIC_SITE_URL || "").startsWith("https://");
  const store = await cookies();
  store.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: isHttps,
    path: "/",
    maxAge: SESSION_MAX_AGE,
  });
}

export async function destroySession(): Promise<void> {
  const store = await cookies();
  store.delete(SESSION_COOKIE);
}

export const getSession = cache(async (): Promise<SessionUser | null> => {
  try {
    const token = (await cookies()).get(SESSION_COOKIE)?.value;
    if (!token) return null;
    const { payload } = await jwtVerify(token, secretKey());
    if (!payload.sub || !payload.role) return null;
    return {
      id: payload.sub,
      email: String(payload.email || ""),
      name: String(payload.name || ""),
      role: payload.role as UserRole,
      phone: payload.phone ? String(payload.phone) : undefined,
    };
  } catch {
    return null;
  }
});

export async function authenticate(email: string, password: string): Promise<SessionUser | null> {
  const user = await prisma.user.findUnique({ where: { email: email.trim().toLowerCase() } });
  if (!user || !user.isActive || user.deletedAt) return null;
  const valid = await verifyPassword(password, user.passwordHash);
  if (!valid) return null;
  await prisma.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });
  return { id: user.id, email: user.email, name: user.name, role: user.role, phone: user.phone ?? undefined };
}

export async function requireStaff(): Promise<SessionUser> {
  const session = await getSession();
  if (!session || !isStaffRole(session.role)) redirect("/admin/login");
  return session;
}

export async function requireAdmin(): Promise<SessionUser> {
  const session = await getSession();
  if (!session || session.role !== "ADMIN") redirect("/admin/login");
  return session;
}

export async function requireCustomer(): Promise<SessionUser> {
  const session = await getSession();
  if (!session || session.role !== "CUSTOMER") redirect("/login?next=/account");
  return session;
}
