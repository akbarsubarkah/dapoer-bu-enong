import type { ReactNode } from "react";
import { cn } from "@/lib/cn";
import { BADGE_CLASS, type BadgeTone } from "@/lib/constants";

export function Badge({ tone = "gray", children, className }: { tone?: BadgeTone; children: ReactNode; className?: string }) {
  return <span className={cn("badge", BADGE_CLASS[tone], className)}>{children}</span>;
}

export function Card({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn("card", className)}>{children}</div>;
}

export function Spinner({ className }: { className?: string }) {
  return (
    <span
      className={cn("inline-block h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent align-[-2px]", className)}
      aria-hidden
    />
  );
}

export function EmptyState({ icon, title, description, action }: { icon?: ReactNode; title: string; description?: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-line bg-cream/50 px-6 py-12 text-center">
      {icon ? <div className="mb-1 text-ink-soft/60">{icon}</div> : null}
      <p className="font-semibold text-ink">{title}</p>
      {description ? <p className="max-w-sm text-sm text-ink-soft">{description}</p> : null}
      {action ? <div className="mt-3">{action}</div> : null}
    </div>
  );
}

export function SectionHeading({ eyebrow, title, description, action, align = "left" }: {
  eyebrow?: string; title: string; description?: string; action?: ReactNode; align?: "left" | "center";
}) {
  return (
    <div className={cn("flex flex-wrap items-end justify-between gap-4", align === "center" && "flex-col items-center text-center")}>
      <div className={cn("max-w-2xl", align === "center" && "mx-auto")}>
        {eyebrow ? <p className="eyebrow mb-2 text-orange">{eyebrow}</p> : null}
        <h2 className="text-2xl font-black text-ink sm:text-3xl">{title}</h2>
        {description ? <p className="mt-2 text-sm leading-relaxed text-ink-soft sm:text-[15px]">{description}</p> : null}
      </div>
      {action ? <div>{action}</div> : null}
    </div>
  );
}

export function StatCard({ label, value, hint, icon, accent = "maroon" }: {
  label: string; value: ReactNode; hint?: ReactNode; icon?: ReactNode; accent?: "maroon" | "orange" | "green" | "blue" | "amber" | "rose";
}) {
  const accents: Record<string, string> = {
    maroon: "bg-maroon/10 text-maroon", orange: "bg-orange/15 text-orange-dark",
    green: "bg-emerald-100 text-emerald-700", blue: "bg-sky-100 text-sky-700",
    amber: "bg-amber-100 text-amber-700", rose: "bg-rose-100 text-rose-700",
  };
  return (
    <div className="card flex items-start gap-3 p-4">
      {icon ? <div className={cn("flex h-10 w-10 shrink-0 items-center justify-center rounded-xl", accents[accent])}>{icon}</div> : null}
      <div className="min-w-0">
        <p className="text-[11px] font-semibold uppercase tracking-wide text-ink-soft">{label}</p>
        <p className="mt-0.5 truncate font-display text-xl font-black text-ink sm:text-2xl">{value}</p>
        {hint ? <p className="mt-0.5 text-[11px] text-ink-soft">{hint}</p> : null}
      </div>
    </div>
  );
}
