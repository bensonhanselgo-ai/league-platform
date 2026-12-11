import Link from "next/link";
import { cache } from "react";
import { notFound } from "next/navigation";
import { CalendarClock, ChevronRight, ClipboardPen, MapPin, Whistle } from "lucide-react";
import { canManageSport, getLeagueContext } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { MATCH_LIST_SELECT, type MatchListItem } from "@/lib/data/competition";
import { loadScoringContext } from "@/lib/services/scoring";
import { replay } from "@/lib/sports";
import type { StatLine } from "@/lib/sports/types";
import { SiteHeader } from "@/components/shell/site-header";
import { BrandStyle } from "@/components/shell/brand-style";
import { Button } from "@/components/ui/button";
import { BoxScore } from "@/components/competition/box-score";
import { EventFeed } from "@/components/competition/event-feed";
import { LiveScore } from "@/components/competition/live-score";
import { SportIcon } from "@/components/league/sport-icon";
import { SponsorStrip } from "@/components/portal/sponsor-strip";
import { formatDateTime } from "@/lib/utils";

const UUID = /^[0-9a-f-]{36}$/i;

const loadMatch = cache(async (id: string) => {
  if (!UUID.test(id)) return null;
  const supabase = await createClient();
  const { data } = await supabase.from("matches").select(MATCH_LIST_SELECT).eq("id", id).maybeSingle();
  if (!data) return null;
  const match = data as unknown as MatchListItem;
  const { data: league } = await supabase.from("leagues").select("*").eq("id", match.league_id).maybeSingle();
  if (!league) return null;
  return { match, league };
});

export async function generateMetadata({ params }: PageProps<"/matches/[id]">) {
  const { id } = await params;
  const r = await loadMatch(id);
  if (!r) return { title: "Match not found" };
  const { match, league } = r;
  const vs = `${match.e1?.name ?? "TBD"} vs ${match.e2?.name ?? "TBD"}`;
  return { title: `${vs} · ${league.name}`, description: `${match.competition?.name ?? ""} ${match.label}`.trim() };
}

export default async function MatchCenterPage({ params }: PageProps<"/matches/[id]">) {
  const { id } = await params;
  const r = await loadMatch(id);
  if (!r) notFound();
  const { match, league } = r;
  const { access } = await getLeagueContext(league.slug);
  const supabase = await createClient();
  const tz = league.timezone;
  const base = `/l/${league.slug}`;
  const sportKey = match.sport?.sport_key ?? "custom";
  const entrantIds = [match.entrant1_id, match.entrant2_id].filter((x): x is string => !!x);
  const none = ["00000000-0000-0000-0000-000000000000"];

  const [ctx, { data: roster }, { data: officials }, { data: storedStats }, { data: entrantsTeam }] = await Promise.all([
    loadScoringContext(supabase, match.id),
    supabase.from("entrant_players").select("entrant_id, jersey_number, player:players(id, display_name, jersey_number)").in("entrant_id", entrantIds.length ? entrantIds : none),
    supabase.from("match_officials").select("role, official:officials(id, name, kind, user_id)").eq("match_id", match.id),
    supabase.from("player_match_stats").select("player_id, entrant_id, stats").eq("match_id", match.id),
    supabase.from("entrants").select("id, team_id").in("id", entrantIds.length ? entrantIds : none),
  ]);
  if (!ctx) notFound();

  const names: [string, string] = [match.e1?.name ?? "TBD", match.e2?.name ?? "TBD"];
  const players = (roster ?? [])
    .filter((x) => x.player)
    .map((x) => ({ id: x.player!.id, name: x.player!.display_name ?? "", jersey: x.jersey_number ?? x.player!.jersey_number ?? null }));
  // Stats may reference players whose public profile is hidden; keep them anonymous.
  const official = match.status === "finalized" || match.status === "forfeit";
  let statLines: StatLine[];
  if (official && (storedStats ?? []).length) {
    statLines = (storedStats ?? []).map((s) => ({ playerId: s.player_id, side: s.entrant_id === match.entrant1_id ? 1 : 2, stats: (s.stats ?? {}) as Record<string, number> }));
  } else {
    statLines = replay(sportKey, ctx.config, ctx.events.filter((e) => !e.voided)).playerStats;
  }
  const statsHidden = league.settings && (league.settings as { publicShowsPlayerStats?: boolean }).publicShowsPlayerStats === false && !access.isMember;

  const userId = access.user?.id;
  const assigned = !!userId && (officials ?? []).some((o) => o.official?.user_id === userId);
  const roleOk = access.roles.some((g) => (g.role === "scorekeeper" || g.role === "referee") && (!g.scope_sport_id || g.scope_sport_id === match.sport_id));
  const canScore = !!userId && ((access.isStaff && canManageSport(access, match.sport_id)) || roleOk || assigned) && ["scheduled", "in_progress", "completed", "postponed"].includes(match.status);

  let sponsors: { id: string; name: string; logo_url: string | null; website_url: string | null }[] = [];
  let sponsorLabel = "Match sponsor";
  if (league.sponsorship_enabled) {
    const { data: placements } = await supabase
      .from("sponsor_placements")
      .select("label, match_id, competition_id, sponsor:sponsors(id, name, logo_url, website_url)")
      .eq("league_id", league.id)
      .in("placement", ["scoreboard", "match"]);
    const relevant = (placements ?? []).filter((p) => p.sponsor && (!p.match_id || p.match_id === match.id) && (!p.competition_id || p.competition_id === match.competition_id));
    const ids = new Set(relevant.map((p) => p.sponsor!.id));
    sponsors = relevant.map((p) => p.sponsor!).filter((s, i, a) => a.findIndex((x) => x.id === s.id) === i);
    if (match.sponsor_id && !ids.has(match.sponsor_id)) {
      const { data: s } = await supabase.from("sponsors").select("id, name, logo_url, website_url").eq("id", match.sponsor_id).maybeSingle();
      if (s) sponsors.unshift(s);
    }
    sponsorLabel = relevant.find((p) => p.label)?.label ?? (sponsors.length > 1 ? "Match sponsors" : "Match sponsor");
  }

  const teamHref = (eid: string | null) => {
    const t = entrantsTeam?.find((e) => e.id === eid)?.team_id;
    return t ? `${base}/teams/${t}` : undefined;
  };
  const live = match.status === "in_progress";

  return (
    <BrandStyle primary={league.primary_color} secondary={league.secondary_color}>
      <SiteHeader />
      <main className="flex-1">
        <div className="border-b bg-card">
          <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3">
            <nav aria-label="Breadcrumb" className="flex min-w-0 items-center gap-1 text-sm text-muted-foreground">
              <Link href={base} className="truncate font-medium text-foreground hover:underline">
                {league.name}
              </Link>
              {match.competition && (
                <>
                  <ChevronRight className="size-3.5 shrink-0" />
                  <Link href={`${base}/competitions/${match.competition.id}`} className="flex items-center gap-1 truncate hover:underline">
                    <SportIcon sport={sportKey} className="size-3.5 text-brand" /> {match.competition.name}
                  </Link>
                </>
              )}
              {(match.label || match.group_label) && (
                <>
                  <ChevronRight className="size-3.5 shrink-0" />
                  <span className="truncate">{match.label || `Group ${match.group_label}`}</span>
                </>
              )}
            </nav>
            {canScore && (
              <Button asChild size="sm" variant="brand">
                <Link href={`/score/${match.id}`}>
                  <ClipboardPen /> Score this match
                </Link>
              </Button>
            )}
          </div>
        </div>

        <div className="mx-auto grid max-w-6xl gap-6 px-4 py-6 sm:py-8">
          <LiveScore
            matchId={match.id}
            initial={match}
            entrantNames={names}
            sportKey={sportKey}
            players={players}
            entrantHrefs={[teamHref(match.entrant1_id), teamHref(match.entrant2_id)]}
            tz={tz}
          />
          {sponsors.length > 0 && <SponsorStrip sponsors={sponsors} label={sponsorLabel} variant="inline" className="justify-center rounded-xl border bg-card px-4 py-3" />}

          <div className="grid gap-6 lg:grid-cols-[1fr_22rem]">
            <section className="min-w-0">
              <h2 className="mb-3 font-display text-xl font-semibold">Box score</h2>
              {statsHidden ? (
                <p className="rounded-xl border border-dashed px-4 py-8 text-center text-sm text-muted-foreground">Player statistics are shared with league members only.</p>
              ) : (
                <BoxScore
                  sportKey={sportKey}
                  config={ctx.config}
                  playerStats={statLines}
                  players={players}
                  entrantNames={names}
                  playerHref={(pid) => (players.some((p) => p.id === pid) ? `${base}/players/${pid}` : undefined)}
                  hideEmptyColumns={sportKey === "custom"}
                  layout="stack"
                />
              )}
              {!official && statLines.length > 0 && <p className="mt-2 text-xs text-muted-foreground">Unofficial — live stats until the result is confirmed.</p>}
            </section>

            <aside className="grid content-start gap-6">
              <section className="rounded-xl border bg-card p-4 text-sm">
                <h2 className="mb-3 font-semibold">Match info</h2>
                <dl className="grid gap-2.5">
                  <div className="flex gap-2">
                    <CalendarClock className="mt-0.5 size-4 shrink-0 text-brand" />
                    <dd>{match.scheduled_at ? formatDateTime(match.scheduled_at, tz) : "Time to be announced"}</dd>
                  </div>
                  {match.court && (
                    <div className="flex gap-2">
                      <MapPin className="mt-0.5 size-4 shrink-0 text-brand" />
                      <dd>
                        {match.court.venue?.name ? `${match.court.venue.name} · ` : ""}
                        {match.court.name}
                      </dd>
                    </div>
                  )}
                  {(officials ?? []).filter((o) => o.official).length > 0 && (
                    <div className="flex gap-2">
                      <Whistle className="mt-0.5 size-4 shrink-0 text-brand" />
                      <dd className="grid gap-0.5">
                        {(officials ?? [])
                          .filter((o) => o.official)
                          .map((o) => (
                            <span key={o.official!.id}>
                              {o.official!.name} <span className="text-muted-foreground">· {o.role.replace(/_/g, " ")}</span>
                            </span>
                          ))}
                      </dd>
                    </div>
                  )}
                  {match.notes && <p className="rounded-md bg-muted/60 px-3 py-2 text-muted-foreground">{match.notes}</p>}
                </dl>
              </section>
              <section>
                <h2 className="mb-3 font-display text-xl font-semibold">Play-by-play</h2>
                <EventFeed
                  matchId={match.id}
                  sportKey={sportKey}
                  config={ctx.config}
                  initialEvents={ctx.events}
                  players={players}
                  entrantNames={names}
                  refreshOnChange={live || match.status === "scheduled"}
                  className="max-h-[36rem] overflow-y-auto"
                />
              </section>
            </aside>
          </div>
        </div>
      </main>
    </BrandStyle>
  );
}
