import { redirect } from "next/navigation";

// Website publik tidak memerlukan login/akun pelanggan. Login hanya untuk staf di /admin/login.
export default function Page() {
  redirect("/");
}
