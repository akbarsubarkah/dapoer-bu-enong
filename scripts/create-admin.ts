/**
 * Membuat / memperbarui akun ADMIN produksi.
 * Pemakaian:
 *   npx tsx scripts/create-admin.ts --email admin@domain.id --password "RahasiaKuat123!" --name "Nama Admin"
 * atau lewat env: ADMIN_EMAIL, ADMIN_PASSWORD, ADMIN_NAME
 */
import { PrismaClient, UserRole } from "@prisma/client";
import bcrypt from "bcryptjs";

const prisma = new PrismaClient();

function arg(flag: string): string | undefined {
  const i = process.argv.indexOf(flag);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

async function main() {
  const email = (arg("--email") || process.env.ADMIN_EMAIL || "").trim().toLowerCase();
  const password = arg("--password") || process.env.ADMIN_PASSWORD || "";
  const name = (arg("--name") || process.env.ADMIN_NAME || "Admin Dapoer").trim();
  const phone = (arg("--phone") || process.env.ADMIN_PHONE || "").trim() || null;

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    console.error("Email admin tidak valid. Gunakan --email atau ADMIN_EMAIL.");
    process.exit(1);
  }
  if (password.length < 8) {
    console.error("Kata sandi minimal 8 karakter. Gunakan --password atau ADMIN_PASSWORD.");
    process.exit(1);
  }

  const passwordHash = await bcrypt.hash(password, 10);
  const user = await prisma.user.upsert({
    where: { email },
    update: { name, phone, passwordHash, role: UserRole.ADMIN, isActive: true, deletedAt: null },
    create: { email, name, phone, passwordHash, role: UserRole.ADMIN, isActive: true },
  });
  console.log(`✅ Admin siap: ${user.email} (${user.name}) — role ${user.role}`);
}

main()
  .catch((e) => { console.error(e); process.exit(1); })
  .finally(() => prisma.$disconnect());
