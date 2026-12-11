import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { cn, initials } from "@/lib/utils";

/** Section heading used across portal pages. */
export function SectionHeader({ title, href, linkLabel = "View all", eyebrow, className }: { title: React.ReactNode; href?: string; linkLabel?: string; eyebrow?: string; className?: string }) {
  return (
    <div className={cn("mb-4 flex items-end justify-between gap-3", className)}>
      <div>
        {eyebrow && <div className="mb-0.5 text-[11px] font-semibold uppercase tracking-[0.16em] text-brand">{eyebrow}</div>}
        <h2 className="font-display text-xl font-semibold sm:text-2xl">{title}</h2>
      </div>
      {href && (
        <Link href={href} className="inline-flex shrink-0 items-center gap-1 text-sm font-medium text-muted-foreground hover:text-foreground">
          {linkLabel} <ArrowRight className="size-3.5" />
        </Link>
      )}
    </div>
  );
}

/** Server-rendered pill tabs driven by links (shareable URLs). */
export function LinkTabs({ items, active, className }: { items: { key: string; label: React.ReactNode; href: string }[]; active: string; className?: string }) {
  if (items.length <= 1) return null;
  return (
    <div className={cn("-mx-4 overflow-x-auto px-4 [scrollbar-width:none]", className)}>
      <div className="inline-flex gap-1 rounded-lg bg-muted p-1">
        {items.map((it) => (
          <Link
            key={it.key}
            href={it.href}
            scroll={false}
            aria-current={it.key === active ? "page" : undefined}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium whitespace-nowrap text-muted-foreground transition-all hover:text-foreground",
              it.key === active && "bg-card text-foreground shadow-sm",
            )}
          >
            {it.label}
          </Link>
        ))}
      </div>
    </div>
  );
}

export function PortalPage({ title, description, actions, children }: { title: React.ReactNode; description?: React.ReactNode; actions?: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="mx-auto w-full max-w-7xl px-4 py-8 sm:py-10">
      <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0">
          <h1 className="font-display text-3xl font-semibold tracking-tight sm:text-4xl">{title}</h1>
          {description && <p className="mt-1.5 text-sm text-muted-foreground">{description}</p>}
        </div>
        {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
      </div>
      {children}
    </div>
  );
}

/** Logo tile with an initials fallback. */
export function LogoTile({ name, src, color, size = 44, className }: { name: string; src?: string | null; color?: string | null; size?: number; className?: string }) {
  return (
    <span
      className={cn("inline-flex shrink-0 items-center justify-center overflow-hidden rounded-lg border bg-muted font-score font-bold", className)}
      style={{ width: size, height: size, fontSize: size * 0.36, background: !src && color ? color : undefined, color: !src && color ? "#fff" : undefined }}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {src ? <img src={src} alt="" className="size-full object-contain p-0.5" /> : initials(name) || "?"}
    </span>
  );
}
