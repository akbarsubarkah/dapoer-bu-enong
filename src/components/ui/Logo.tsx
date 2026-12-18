import { cn } from "@/lib/cn";

export function LogoMark({ size = 40, className }: { size?: number; className?: string }) {
  return (
    <img
      src="/images/logo.jpg"
      alt="Logo Dapoer Bu Enong"
      width={size}
      height={size}
      style={{ width: size, height: size }}
      className={cn("shrink-0 rounded-full object-cover", className)}
    />
  );
}

export function Logo({ size = 40, light = false, compact = false, className }: { size?: number; light?: boolean; compact?: boolean; className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-2.5", className)}>
      <LogoMark size={size} />
      {!compact ? (
        <span className="leading-[1.05]">
          <span className={cn("block font-display text-[19px] font-black", light ? "text-orange" : "text-maroon")}>Dapoer</span>
          <span className={cn("block font-display text-[19px] font-black", light ? "text-white" : "text-ink")}>Bu Enong</span>
        </span>
      ) : null}
    </span>
  );
}
