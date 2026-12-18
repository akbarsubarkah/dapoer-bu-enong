import type { Metadata } from "next";
import { PackageSearch } from "lucide-react";
import { authorizeTrackingOrder } from "@/lib/payment-service";
import { getPublicSettings } from "@/lib/settings";
import { plain } from "@/lib/serialize";
import { TrackingView } from "@/components/store/TrackingView";
import { TrackLookupForm } from "@/components/store/TrackLookupForm";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Lacak Pesanan" };

export default async function TrackOrderPage({
  params, searchParams,
}: {
  params: Promise<{ orderNumber: string }>;
  searchParams: Promise<{ token?: string; new?: string }>;
}) {
  const { orderNumber } = await params;
  const sp = await searchParams;
  const token = sp.token || "";

  try {
    const order = await authorizeTrackingOrder(orderNumber, token || null, null);
    const settings = await getPublicSettings();
    const safe = plain(order) as Record<string, unknown>;
    delete safe.guestToken;
    return (
      <TrackingView
        initialOrder={safe as never}
        token={token}
        isNew={sp.new === "1"}
        businessName={settings.businessName}
        instructions={{
          bankAccounts: settings.bankAccounts,
          qrisInfo: settings.qrisInfo,
          whatsappNumber: settings.whatsappNumber,
        }}
      />
    );
  } catch {
    return (
      <div className="wrap py-12">
        <div className="mx-auto max-w-lg rounded-[2rem] border border-line bg-white p-7 shadow-sm sm:p-9">
          <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-cream text-maroon"><PackageSearch className="h-7 w-7" /></div>
          <h1 className="mt-5 font-display text-2xl font-black text-ink">Pesanan tidak dapat diakses</h1>
          <p className="mt-2 text-sm leading-relaxed text-ink-soft">
            Nomor pesanan <strong className="font-mono">{orderNumber}</strong> tidak ditemukan atau token pelacakan tidak valid. Periksa kembali link dari WhatsApp Anda, atau masukkan nomor &amp; token secara manual.
          </p>
          <div className="mt-5"><TrackLookupForm defaultOrderNumber={orderNumber} defaultToken={token} /></div>
          <p className="mt-4 text-xs text-ink-soft">
            Belum punya token? Hubungi admin melalui WhatsApp untuk mendapatkan link pelacakan.
          </p>
        </div>
      </div>
    );
  }
}
