import { MessageCircle, Sparkles } from "lucide-react";
import { waLink } from "@/lib/format";

const AD_WA_NUMBER = "628315885166";
const AD_TEXT = "Butuh jasa pembuatan website atau aplikasi? Hubungi WA 08315885166";

export function PromoMarquee() {
  const href = waLink(AD_WA_NUMBER, "Halo, saya tertarik dengan jasa pembuatan website atau aplikasi.");

  return (
    <div className="no-print overflow-hidden bg-charcoal text-xs font-medium text-white">
      <a
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        className="block py-1.5 transition hover:bg-maroon-dark"
        aria-label={AD_TEXT}
      >
        <div className="animate-marquee">
          {[0, 1].map((dup) => (
            <div key={dup} className="flex shrink-0 items-center gap-8 pr-8">
              {[0, 1, 2].map((i) => (
                <span key={i} className="inline-flex items-center gap-2 whitespace-nowrap">
                  <Sparkles className="h-3.5 w-3.5 text-orange" />
                  <span>
                    Ingin membuat <strong className="text-orange">Website</strong> atau <strong className="text-orange">Aplikasi</strong>? Hubungi WA{" "}
                    <strong className="underline decoration-orange/70">08315885166</strong>
                  </span>
                  <span className="inline-flex items-center gap-1 rounded-full bg-[#25D366] px-2 py-0.5 text-[10px] font-bold text-white">
                    <MessageCircle className="h-3 w-3" /> Chat WA
                  </span>
                </span>
              ))}
            </div>
          ))}
        </div>
      </a>
    </div>
  );
}
