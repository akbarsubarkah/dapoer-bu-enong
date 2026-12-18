import type { Metadata, Viewport } from "next";
import { Fraunces, Plus_Jakarta_Sans } from "next/font/google";
import "./globals.css";
import { Toaster } from "@/components/ui/toast";
import { BackgroundMusic } from "@/components/store/BackgroundMusic";

const jakarta = Plus_Jakarta_Sans({ subsets: ["latin"], variable: "--font-jakarta", display: "swap" });
const fraunces = Fraunces({ subsets: ["latin"], variable: "--font-fraunces", display: "swap" });

const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3200";

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: {
    default: "Dapoer Bu Enong — Masakan Rumahan, Rasa Istimewa. | Jiput, Pandeglang",
    template: "%s · Dapoer Bu Enong",
  },
  description:
    "Dapoer Bu Enong: pesan makanan rumahan, cemilan, gorengan, dan paket hemat online di Jiput, Kabupaten Pandeglang, Banten. Delivery sendiri, bayar COD, transfer bank, atau QRIS.",
  keywords: [
    "Dapoer Bu Enong", "makanan Jiput", "kuliner Pandeglang", "pesan makanan online Pandeglang",
    "cemilan Jiput", "gorengan Pandeglang", "nasi uduk Jiput", "ayam goreng Pandeglang", "delivery makanan Jiput",
  ],
  authors: [{ name: "Dapoer Bu Enong" }],
  openGraph: {
    type: "website", locale: "id_ID", siteName: "Dapoer Bu Enong",
    title: "Dapoer Bu Enong — Masakan Rumahan, Rasa Istimewa.",
    description: "Masakan rumahan & cemilan khas Jiput, Pandeglang. Pesan online, diantar langsung ke rumah Anda.",
    images: [{ url: "/images/logo.jpg", width: 1024, height: 1024, alt: "Logo Dapoer Bu Enong" }],
  },
  twitter: {
    card: "summary",
    images: ["/images/logo.jpg"],
  },
  robots: { index: true, follow: true },
  icons: {
    icon: "/images/logo.jpg",
    apple: "/images/logo.jpg",
  },
  appleWebApp: {
    capable: true,
    title: "Dapoer Bu Enong",
    statusBarStyle: "default",
  },
};

export const viewport: Viewport = {
  themeColor: "#7b232b",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="id" className={`${jakarta.variable} ${fraunces.variable}`}>
      <body>
        {children}
        <BackgroundMusic />
        <Toaster />
      </body>
    </html>
  );
}
