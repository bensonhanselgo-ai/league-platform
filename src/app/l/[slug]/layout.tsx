import Link from "next/link";
import { MapPin, Settings2, Shield } from "lucide-react";
import { SiteHeader } from "@/components/shell/site-header";
import { BrandStyle } from "@/components/shell/brand-style";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { SportIcon } from "@/components/league/sport-icon";
import { PortalNav, type PortalNavItem } from "@/components/portal/portal-nav";
import { findLeague, hasEliminationStages } from "@/components/portal/queries";
import { getLeagueContext } from "@/lib/auth";
import { initials } from "@/lib/utils";

export default async function LeaguePortalLayout({ children, params }: LayoutProps<"/l/[slug]">) {
  const { slug } = await params;
  const found = await findLeague(slug);
  // Private / unknown league: let the page throw notFound() so /l/[slug]/not-found.tsx renders.
  if (!found) {
    return (
      <>
        <SiteHeader />
        <main className="flex flex-1 flex-col">{children}</main>
      </>
    );
  }
  const { league, settings, access, sports } = await getLeagueContext(slug);
  const base = `/l/${league.slug}`;
  const showBrackets = await hasEliminationStages(league.id);

  const nav: PortalNavItem[] = [
    { href: base, label: "Home" },
    { href: `${base}/schedule`, label: "Schedule" },
    { href: `${base}/standings`, label: "Standings" },
    ...(showBrackets ? [{ href: `${base}/brackets`, label: "Brackets" }] : []),
    { href: `${base}/teams`, label: "Teams" },
    ...(settings.publicShowsRosters !== false ? [{ href: `${base}/players`, label: "Players" }] : []),
    { href: `${base}/leaders`, label: "Leaders" },
    { href: `${base}/announcements`, label: "News" },
    ...(league.sponsorship_enabled ? [{ href: `${base}/sponsors`, label: "Sponsors" }] : []),
    { href: `${base}/about`, label: "About" },
  ];

  return (
    <BrandStyle primary={league.primary_color} secondary={league.secondary_color}>
      <SiteHeader />
      <header className="relative overflow-hidden bg-brand text-brand-fg">
        {league.cover_url ? (
          <>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={league.cover_url} alt="" className="absolute inset-0 size-full object-cover" />
            <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/45 to-black/20" />
          </>
        ) : (
          <div
            className="absolute inset-0 opacity-90"
            style={{
              background: `radial-gradient(120% 90% at 100% 0%, color-mix(in oklab, var(--brand-2) 55%, transparent) 0%, transparent 55%), linear-gradient(135deg, var(--brand) 0%, color-mix(in oklab, var(--brand) 82%, black) 100%)`,
            }}
          />
        )}
        <div className="absolute inset-x-0 bottom-0 h-1 bg-brand-2" aria-hidden />
        <div className={`relative mx-auto flex max-w-7xl flex-col gap-5 px-4 py-8 sm:flex-row sm:items-end sm:justify-between sm:py-12 ${league.cover_url ? "text-white" : ""}`}>
          <div className="flex items-center gap-4 sm:gap-5">
            <div className="flex size-16 shrink-0 items-center justify-center overflow-hidden rounded-2xl border-4 border-white/20 bg-white/10 font-display text-2xl font-bold shadow-xl backdrop-blur sm:size-24 sm:text-3xl">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {league.logo_url ? <img src={league.logo_url} alt="" className="size-full bg-white object-contain" /> : initials(league.name)}
            </div>
            <div className="min-w-0">
              <div className="mb-1.5 flex flex-wrap items-center gap-2">
                <Badge className="border-white/25 bg-white/15 text-current backdrop-blur" variant="outline">
                  {league.category_label}
                </Badge>
                {sports.length > 0 && (
                  <span className="flex items-center gap-1.5 opacity-80">
                    {sports.map((s) => (
                      <SportIcon key={s.id} sport={s.sport_key} className="size-4" title={s.name} />
                    ))}
                  </span>
                )}
              </div>
              <h1 className="font-display text-2xl leading-tight font-semibold tracking-tight sm:text-4xl lg:text-5xl">{league.name}</h1>
              {(league.location || league.organizer_name) && (
                <p className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm opacity-80">
                  {league.location && (
                    <span className="inline-flex items-center gap-1">
                      <MapPin className="size-3.5" /> {league.location}
                    </span>
                  )}
                  {league.organizer_name && <span>by {league.organizer_name}</span>}
                </p>
              )}
            </div>
          </div>
          {(access.isStaff || access.isCaptain) && (
            <div className="flex flex-wrap gap-2">
              {access.isCaptain && access.captainTeamIds[0] && (
                <Button asChild variant="outline" size="sm" className="border-white/30 bg-white/10 text-current backdrop-blur hover:bg-white/20">
                  <Link href={`/team/${access.captainTeamIds[0]}`}>
                    <Shield /> My team
                  </Link>
                </Button>
              )}
              {access.isStaff && (
                <Button asChild size="sm" className="bg-white text-slate-900 hover:bg-white/90">
                  <Link href={`/manage/${league.slug}`}>
                    <Settings2 /> Manage
                  </Link>
                </Button>
              )}
            </div>
          )}
        </div>
      </header>
      <PortalNav items={nav} base={base} />
      <main className="flex flex-1 flex-col">{children}</main>
      <footer className="border-t bg-card">
        <div className="mx-auto flex max-w-7xl flex-col gap-2 px-4 py-6 text-sm text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
          <span>
            © {new Date().getFullYear()} {league.organizer_name || league.name}
          </span>
          <Link href="/" className="hover:text-foreground">
            Powered by <span className="font-display font-semibold text-foreground">Courtside</span>
          </Link>
        </div>
      </footer>
    </BrandStyle>
  );
}
