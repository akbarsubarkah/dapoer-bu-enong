import { getPublicSettings } from "@/lib/settings";
import { listPublicCategories } from "@/lib/catalog";
import { CartProvider } from "@/components/store/CartContext";
import { StoreHeader } from "@/components/store/StoreHeader";
import { StoreFooter } from "@/components/store/StoreFooter";
import { PromoMarquee } from "@/components/store/PromoMarquee";
import { MobileBottomNav } from "@/components/store/MobileBottomNav";

export const dynamic = "force-dynamic";

export default async function StoreLayout({ children }: { children: React.ReactNode }) {
  const [settings, categories] = await Promise.all([getPublicSettings(), listPublicCategories()]);
  return (
    <CartProvider>
      <div className="flex min-h-screen flex-col pb-16 md:pb-0">
        <PromoMarquee />
        <StoreHeader
          settings={{ address: settings.address, isOpenNow: settings.isOpenNow, hoursOpen: settings.hoursOpen, hoursClose: settings.hoursClose }}
          categories={categories}
        />
        <main className="flex-1">{children}</main>
        <StoreFooter settings={settings} />
        <PromoMarquee />
        <MobileBottomNav />
      </div>
    </CartProvider>
  );
}
