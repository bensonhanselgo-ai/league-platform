"use client";
import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  CalendarDays, ClipboardCheck, ExternalLink, FileSignature, Gavel, LayoutDashboard, Map, Megaphone, Menu, ScrollText,
  Settings, Shield, Trophy, User, Users, X, Handshake, ChevronLeft,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";

const ICONS = {
  overview: LayoutDashboard,
  competitions: Trophy,
  schedule: CalendarDays,
  teams: Users,
  players: User,
  eligibility: ClipboardCheck,
  venues: Map,
  officials: Gavel,
  documents: FileSignature,
  announcements: Megaphone,
  sponsors: Handshake,
  roles: Shield,
  settings: Settings,
  audit: ScrollText,
} as const;

export type ConsoleNavItem = { key: keyof typeof ICONS; label: string; href: string; badge?: number };

export type ConsoleLeague = { slug: string; name: string; logoUrl: string | null; status: string; categoryLabel: string };

function NavList({ items, onNavigate }: { items: ConsoleNavItem[]; onNavigate?: () => void }) {
  const pathname = usePathname();
  return (
    <ul className="grid gap-0.5">
      {items.map((it) => {
        const Icon = ICONS[it.key];
        const active = it.key === "overview" ? pathname === it.href : pathname === it.href || pathname.startsWith(it.href + "/");
        return (
          <li key={it.key}>
            <Link
              href={it.href}
              onClick={onNavigate}
              aria-current={active ? "page" : undefined}
              className={cn(
                "flex h-10 items-center gap-3 rounded-lg px-3 text-sm transition-colors",
                active ? "bg-brand font-medium text-brand-fg shadow-sm" : "text-muted-foreground hover:bg-muted hover:text-foreground",
              )}
            >
              <Icon className="size-4 shrink-0" />
              <span className="flex-1 truncate">{it.label}</span>
              {it.badge ? (
                <span className={cn("rounded-full px-1.5 text-[11px] font-semibold", active ? "bg-white/20" : "bg-warning/25 text-foreground")}>{it.badge}</span>
              ) : null}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

function LeagueHeader({ league }: { league: ConsoleLeague }) {
  return (
    <div className="flex items-center gap-3">
      <span className="flex size-10 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-brand font-display font-semibold text-brand-fg">
        {league.logoUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={league.logoUrl} alt="" className="size-full object-cover" />
        ) : (
          league.name.slice(0, 1).toUpperCase()
        )}
      </span>
      <div className="min-w-0">
        <div className="truncate font-display font-semibold leading-tight">{league.name}</div>
        <div className="truncate text-xs text-muted-foreground">
          {league.categoryLabel}
          {league.status !== "published" ? ` · ${league.status}` : ""}
        </div>
      </div>
    </div>
  );
}

function Footer({ league }: { league: ConsoleLeague }) {
  return (
    <div className="grid gap-1 border-t pt-3 text-sm">
      <Link href={`/l/${league.slug}`} className="flex h-9 items-center gap-2 rounded-lg px-3 text-muted-foreground hover:bg-muted hover:text-foreground" target="_blank">
        <ExternalLink className="size-4" /> Public portal
      </Link>
      <Link href="/manage" className="flex h-9 items-center gap-2 rounded-lg px-3 text-muted-foreground hover:bg-muted hover:text-foreground">
        <ChevronLeft className="size-4" /> All my leagues
      </Link>
    </div>
  );
}

/** Branded organizer-console navigation: sticky sidebar on desktop, slide-in drawer on mobile. */
export function ConsoleNav({ league, items, scopeNote }: { league: ConsoleLeague; items: ConsoleNavItem[]; scopeNote?: string }) {
  const [open, setOpen] = React.useState(false);
  const pathname = usePathname();
  const current = items.find((it) => (it.key === "overview" ? pathname === it.href : pathname.startsWith(it.href)));

  React.useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
  }, [open]);

  return (
    <>
      {/* mobile bar */}
      <div className="sticky top-14 z-30 flex items-center gap-3 border-b bg-background/95 px-4 py-2 backdrop-blur lg:hidden">
        <Button variant="outline" size="icon-sm" aria-label="Open console menu" aria-expanded={open} onClick={() => setOpen(true)}>
          <Menu />
        </Button>
        <div className="min-w-0 flex-1">
          <div className="truncate text-sm font-semibold">{league.name}</div>
          <div className="truncate text-xs text-muted-foreground">{current?.label ?? "Organizer console"}</div>
        </div>
      </div>

      {/* desktop sidebar */}
      <aside className="hidden w-64 shrink-0 border-r bg-card/60 lg:block">
        <div className="sticky top-14 flex h-[calc(100vh-3.5rem)] flex-col gap-4 overflow-y-auto p-4">
          <LeagueHeader league={league} />
          {scopeNote ? <p className="rounded-md bg-muted px-2 py-1 text-xs text-muted-foreground">{scopeNote}</p> : null}
          <nav aria-label="Organizer console" className="flex-1">
            <NavList items={items} />
          </nav>
          <Footer league={league} />
        </div>
      </aside>

      {/* mobile drawer */}
      {open ? (
        <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true" aria-label="Organizer console menu">
          <div className="absolute inset-0 bg-black/40" onClick={() => setOpen(false)} />
          <div className="absolute inset-y-0 left-0 flex w-[85%] max-w-xs flex-col gap-4 overflow-y-auto bg-card p-4 shadow-xl">
            <div className="flex items-start justify-between gap-2">
              <LeagueHeader league={league} />
              <Button variant="ghost" size="icon-sm" aria-label="Close menu" onClick={() => setOpen(false)}>
                <X />
              </Button>
            </div>
            {scopeNote ? <p className="rounded-md bg-muted px-2 py-1 text-xs text-muted-foreground">{scopeNote}</p> : null}
            <nav aria-label="Organizer console" className="flex-1">
              <NavList items={items} onNavigate={() => setOpen(false)} />
            </nav>
            <Footer league={league} />
          </div>
        </div>
      ) : null}
    </>
  );
}
