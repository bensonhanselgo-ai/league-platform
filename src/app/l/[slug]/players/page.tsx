import Link from "next/link";
import { Lock, Search, UserRound } from "lucide-react";
import { getLeagueContext } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Avatar, EmptyState } from "@/components/ui/misc";
import { SportIcon } from "@/components/league/sport-icon";
import { portalMetadata } from "@/components/portal/metadata";
import { leagueCompetitions, leagueUsesBatches } from "@/components/portal/queries";
import { PortalPage } from "@/components/portal/ui";

export async function generateMetadata({ params }: PageProps<"/l/[slug]/players">) {
  return portalMetadata(params, "Players");
}

const LIMIT = 120;

export default async function PlayersPage({ params, searchParams }: PageProps<"/l/[slug]/players">) {
  const { slug } = await params;
  const { q } = await searchParams;
  const query = typeof q === "string" ? q.trim().slice(0, 60) : "";
  const { league, settings, access } = await getLeagueContext(slug);
  const base = `/l/${league.slug}`;

  if (settings.publicShowsRosters === false && !access.isMember) {
    return (
      <PortalPage title="Players">
        <EmptyState icon={<Lock />} title="Player profiles are private" description="This league shares rosters with its members only." />
      </PortalPage>
    );
  }

  const supabase = await createClient();
  let req = supabase.from("players").select("id, display_name, photo_url, jersey_number, position, graduation_batch").eq("league_id", league.id).order("last_name").order("first_name").limit(LIMIT);
  if (query) {
    const safe = query.replace(/[%_,()]/g, " ");
    req = req.or(`first_name.ilike.%${safe}%,last_name.ilike.%${safe}%,display_name.ilike.%${safe}%`);
  }
  const [{ data: players }, competitions, usesBatches] = await Promise.all([req, leagueCompetitions(league.id), leagueUsesBatches(league.id)]);
  const ids = (players ?? []).map((p) => p.id);
  const { data: memberships } = await supabase
    .from("entrant_players")
    .select("player_id, competition_id, entrant:entrants(name, team_id)")
    .in("player_id", ids.length ? ids : ["00000000-0000-0000-0000-000000000000"]);
  const compById = new Map(competitions.map((c) => [c.id, c]));

  return (
    <PortalPage title="Players" description={players?.length ? `${players.length}${players.length === LIMIT ? "+" : ""} players${query ? ` matching “${query}”` : ""}` : undefined}>
      <form className="mb-6 flex max-w-md gap-2" role="search">
        <Input name="q" defaultValue={query} placeholder="Search by name" aria-label="Search players" />
        <Button type="submit" variant="outline" size="icon" aria-label="Search">
          <Search />
        </Button>
      </form>
      {!players?.length ? (
        <EmptyState icon={<UserRound />} title={query ? "No players found" : "No public player profiles yet"} description={query ? "Try a different name." : undefined} />
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {players.map((p) => {
            const mine = (memberships ?? []).filter((m) => m.player_id === p.id);
            const teams = [...new Set(mine.map((m) => m.entrant?.name).filter(Boolean))];
            const sports = [...new Map(mine.map((m) => compById.get(m.competition_id)?.sport).filter((s) => !!s).map((s) => [s!.id, s!])).values()];
            return (
              <Link key={p.id} href={`${base}/players/${p.id}`} className="group flex items-center gap-3 rounded-xl border bg-card p-3 transition-all hover:-translate-y-px hover:shadow-md">
                <Avatar name={p.display_name ?? ""} src={p.photo_url} size={48} />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="truncate font-semibold group-hover:underline">{p.display_name}</span>
                    {p.jersey_number && <span className="font-score text-sm text-muted-foreground">#{p.jersey_number}</span>}
                  </div>
                  <div className="truncate text-xs text-muted-foreground">
                    {[teams.join(", "), p.position, usesBatches && p.graduation_batch ? `Batch ${p.graduation_batch}` : null].filter(Boolean).join(" · ") || " "}
                  </div>
                </div>
                <div className="flex gap-1 text-muted-foreground">
                  {sports.map((s) => (
                    <SportIcon key={s.id} sport={s.sport_key} className="size-4" title={s.name} />
                  ))}
                </div>
              </Link>
            );
          })}
        </div>
      )}
    </PortalPage>
  );
}
