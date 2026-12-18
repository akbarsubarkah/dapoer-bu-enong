import { apiHandler, ApiError } from "@/lib/api";

export const dynamic = "force-dynamic";

// Registrasi akun pelanggan dinonaktifkan: website publik sepenuhnya tamu (guest checkout),
// login hanya untuk staf di /admin/login.
export const POST = apiHandler(async () => {
  throw new ApiError(
    "Pendaftaran akun dinonaktifkan. Website publik tidak memerlukan login — silakan langsung pesan sebagai tamu.",
    403,
    "REGISTRATION_DISABLED"
  );
});
