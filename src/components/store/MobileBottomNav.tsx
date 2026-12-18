"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Home, PackageSearch, ShoppingBag, UtensilsCrossed } from "lucide-react";
import { useCart } from "./CartContext";
import { cn } from "@/lib/cn";

const TABS = [
  { href: "/", label: "Beranda", icon: Home, exact: true },
  { href: "/menu", label: "Menu", icon: UtensilsCrossed, exact: false },
  { href: "/cart", label: "Keranjang", icon: ShoppingBag, exact: true, badge: true },
  { href: "/track", label: "Lacak", icon: PackageSearch, exact: false },
];

export function MobileBottomNav() {
  const pathname = usePathname();
  const { count, ready } = useCart();

  return (
    <nav
      aria-label="Navigasi mobile"
      className="no-print fixed inset-x-0 bottom-0 z-40 border-t border-line bg-paper/95 backdrop-blur md:hidden"
      style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
    >
      <div className="grid grid-cols-4">
        {TABS.map((t) => {
          const active = t.exact
            ? pathname === t.href
            : pathname === t.href || pathname.startsWith(t.href + "/");
          return (
            <Link
              key={t.href}
              href={t.href}
              className={cn(
                "relative flex flex-col items-center justify-center gap-0.5 py-2 text-[10.5px] font-semibold transition",
                active ? "text-maroon" : "text-ink-soft hover:text-maroon"
              )}
            >
              <span className="relative">
                <t.icon className={cn("h-5 w-5", active && "stroke-[2.4]")} />
                {t.badge && ready && count > 0 ? (
                  <span className="absolute -right-2 -top-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-orange px-1 text-[9px] font-bold text-white">
                    {count > 99 ? "99+" : count}
                  </span>
                ) : null}
              </span>
              <span>{t.label}</span>
              {active ? <span className="absolute top-0 h-0.5 w-8 rounded-full bg-maroon" /> : null}
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
