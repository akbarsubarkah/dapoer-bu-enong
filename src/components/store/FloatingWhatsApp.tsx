import { MessageCircle } from "lucide-react";
import { waLink } from "@/lib/format";

export function FloatingWhatsApp({ number }: { number: string }) {
  return (
    <a
      href={waLink(number, "Halo Dapoer Bu Enong, saya mau pesan / bertanya.")}
      target="_blank" rel="noopener noreferrer" aria-label="Chat WhatsApp"
      className="no-print fixed bottom-5 right-4 z-40 flex h-13 w-13 items-center justify-center rounded-full bg-[#25D366] text-white shadow-xl shadow-emerald-900/25 transition hover:scale-105 hover:bg-[#1fb457] sm:right-6"
      style={{ height: "3.25rem", width: "3.25rem" }}
    >
      <MessageCircle className="h-6 w-6" />
    </a>
  );
}
