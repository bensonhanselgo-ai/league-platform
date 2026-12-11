import { cn } from "@/lib/utils";
import { LogoTile } from "./ui";

export type SponsorLite = { id: string; name: string; logo_url: string | null; website_url: string | null; tier?: string };

function SponsorLink({ s, children, className }: { s: SponsorLite; children: React.ReactNode; className?: string }) {
  return s.website_url ? (
    <a href={s.website_url} target="_blank" rel="noopener noreferrer sponsored" className={className}>
      {children}
    </a>
  ) : (
    <span className={className}>{children}</span>
  );
}

/** A row of sponsor logos with an optional label ("Presented by", "Scoreboard partner"). */
export function SponsorStrip({ sponsors, label, variant = "default", className }: { sponsors: SponsorLite[]; label?: string; variant?: "default" | "inline"; className?: string }) {
  if (!sponsors.length) return null;
  if (variant === "inline") {
    return (
      <div className={cn("flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-muted-foreground", className)}>
        {label && <span className="font-semibold uppercase tracking-[0.14em]">{label}</span>}
        {sponsors.map((s) => (
          <SponsorLink key={s.id} s={s} className="inline-flex items-center gap-2 font-medium text-foreground hover:underline">
            <LogoTile name={s.name} src={s.logo_url} size={28} />
            {s.name}
          </SponsorLink>
        ))}
      </div>
    );
  }
  return (
    <div className={cn("rounded-xl border bg-card px-4 py-4 sm:px-6", className)}>
      {label && <div className="mb-3 text-center text-[11px] font-semibold uppercase tracking-[0.18em] text-muted-foreground">{label}</div>}
      <div className="flex flex-wrap items-center justify-center gap-x-8 gap-y-4">
        {sponsors.map((s) => (
          <SponsorLink key={s.id} s={s} className="group flex items-center gap-3">
            <LogoTile name={s.name} src={s.logo_url} size={48} className="transition-transform group-hover:scale-105" />
            <span className="font-display text-lg font-semibold">{s.name}</span>
          </SponsorLink>
        ))}
      </div>
    </div>
  );
}
