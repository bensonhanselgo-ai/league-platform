import Link from "next/link";
import { Lock, Medal } from "lucide-react";
import { getLeagueContext } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { formatStat } from "@/components/competition/format";
import { SportIcon } from "@/components/league/sport-icon";
import { Avatar, EmptyState } from "@/components/ui/misc";
import { portalMetadata } from "@/components/portal/metadata";
import { aggregateStats, fmtAvg, leagueCompetitions, recordedColumns, type StatRow } from "@/components/portal/queries";
import { LinkTabs, PortalPage } from "@/components/portal/ui";
import { cn } from "@/lib/utils";

export async function generateMetadata({ params }: PageProps<"/l/[slug]/leaders">) {
  return portalMetadata(params, "Stat leaders");
}

const UUID = /^[0-9a-f-]{36}$/i;
const MIN_OPTIONS = [1, 2, 3, 5, 8];

export default async function LeadersPage({ params, searchParams }: PageProps<"/l/[slug]/leaders">) {
  const { slug } = await params;
  const sp = await searchParams;
  const { league, settings, access, sports } = await getLeagueContext(slug);
  const base = `/l/${league.slug}`;

  if (settings.publicShowsPlayerStats === false && !access.isMember) {
    return (
      <PortalPage title="Stat leaders">
        <EmptyState icon={<Lock />} title="Player statistics are private" description="This league shares player statistics with its members only." />
      </PortalPage>
    );
  }

  const competitions = await leagueCompetitions(league.id);
  const sportsWithComps = sports.filter((s) => competitions.some((c) => c.sport_id === s.id));
  if (!sportsWithComps.length) {
    return (
      <PortalPage title="Stat leaders">
        <EmptyState icon={<Medal />} title="No statistics yet" description="Leaderboards appear once games are played and confirmed." />
      </PortalPage>
    );
  }
  const sportId = typeof sp.sport === "string" && sportsWithComps.some((s) => s.id === sp.sport) ? sp.sport : sportsWithComps[0].id;
  const sport = sportsWithComps.find((s) => s.id === sportId)!;
  const sportComps = competitions.filter((c) => c.sport_id === sportId);
  const compId = typeof sp.competition === "string" && UUID.test(sp.competition) && sportComps.some((c) => c.id === sp.competition) ? sp.competition : undefined;
  const minParam = Number(typeof sp.min === "string" ? sp.min : 1);
  const minGames = Number.isFinite(minParam) && minParam > 0 ? Math.min(Math.floor(minParam), 50) : 1;

  const supabase = await createClient();
  let q = supabase.from("player_match_stats").select("match_id, player_id, entrant_id, competition_id, sport_id, stats").eq("league_id", league.id).eq("sport_id", sportId);
  if (compId) q = q.eq("competition_id", compId);
  const { data } = await q;
  const all = aggregateStats((data ?? []) as StatRow[]);
  const eligible = all.filter((a) => a.games >= minGames);
  const comp = compId ? competitions.find((c) => c.id === compId) : sportComps[0];
  const columns = recordedColumns(sport.sport_key, { ...((sport.config ?? {}) as object), ...(((comp?.rules as { scoringOverrides?: object } | null)?.scoringOverrides ?? {}) as object) }, all);

  const playerIds = [...new Set(eligible.map((a) => a.playerId))];
  const entrantIds = [...new Set(eligible.flatMap((a) => [...a.entrantIds]))];
  const none = ["00000000-0000-0000-0000-000000000000"];
  const [{ data: players }, { data: entrants }] = await Promise.all([
    supabase.from("players").select("id, display_name, photo_url, jersey_number").in("id", playerIds.length ? playerIds : none),
    supabase.from("entrants").select("id, name").in("id", entrantIds.length ? entrantIds : none),
  ]);
  const playerById = new Map((players ?? []).map((p) => [p.id, p]));
  const entrantName = new Map((entrants ?? []).map((e) => [e.id, e.name]));
  // Only players with a visible public profile are ranked.
  const ranked = eligible.filter((a) => playerById.has(a.playerId));

  const qs = (over: Record<string, string | undefined>) => {
    const p = new URLSearchParams();
    const merged = { sport: sportId, competition: compId, min: minGames > 1 ? String(minGames) : undefined, ...over };
    for (const [k, v] of Object.entries(merged)) if (v) p.set(k, v);
    return `?${p}`;
  };

  return (
    <PortalPage title="Stat leaders" description="Per-game averages from confirmed results.">
      <LinkTabs
        className="mb-3"
        active={sportId}
        items={sportsWithComps.map((s) => ({
          key: s.id,
          href: qs({ sport: s.id, competition: undefined }),
          label: (
            <>
              <SportIcon sport={s.sport_key} className="size-4" /> {s.name}
            </>
          ),
        }))}
      />
      <div className="mb-6 flex flex-wrap items-center gap-3">
        <LinkTabs
          active={compId ?? "all"}
          items={[{ key: "all", href: qs({ competition: undefined }), label: "All competitions" }, ...sportComps.map((c) => ({ key: c.id, href: qs({ competition: c.id }), label: c.name }))]}
        />
        <div className="flex items-center gap-1 text-sm">
          <span className="mr-1 text-muted-foreground">Min. games</span>
          {MIN_OPTIONS.map((n) => (
            <Link
              key={n}
              href={qs({ min: n > 1 ? String(n) : undefined })}
              scroll={false}
              className={cn("inline-flex size-8 items-center justify-center rounded-md border font-score text-sm font-semibold", n === minGames ? "border-brand bg-brand text-brand-fg" : "bg-card hover:bg-muted")}
            >
              {n}
            </Link>
          ))}
        </div>
      </div>

      {!columns.length || !ranked.length ? (
        <EmptyState icon={<Medal />} title="No leaders yet" description={all.length && !ranked.length ? "No player has reached the minimum number of games." : "Leaderboards appear once games with player stats are confirmed."} />
      ) : (
        <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
          {columns.map((col) => {
            const top = ranked
              .map((a) => ({ a, avg: (a.totals[col.key] ?? 0) / a.games, total: a.totals[col.key] ?? 0 }))
              .filter((x) => x.total > 0)
              .sort((x, y) => y.avg - x.avg || y.total - x.total)
              .slice(0, 10);
            if (!top.length) return null;
            return (
              <section key={col.key} className="overflow-hidden rounded-xl border bg-card">
                <div className="flex items-baseline justify-between border-b px-4 py-3">
                  <h2 className="font-display text-lg font-semibold">{col.label}</h2>
                  <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">{col.abbr} / game</span>
                </div>
                <ol>
                  {top.map(({ a, avg, total }, i) => {
                    const p = playerById.get(a.playerId)!;
                    const team = [...a.entrantIds].map((id) => entrantName.get(id)).filter(Boolean).join(", ");
                    return (
                      <li key={a.playerId} className={cn("flex items-center gap-3 px-4 py-2.5", i === 0 && "bg-brand/6")}>
                        <span className={cn("w-5 text-center font-score text-base font-bold", i === 0 ? "text-brand" : "text-muted-foreground")}>{i + 1}</span>
                        <Avatar name={p.display_name ?? ""} src={p.photo_url} size={i === 0 ? 40 : 32} />
                        <div className="min-w-0 flex-1">
                          <Link href={`${base}/players/${p.id}`} className={cn("block truncate hover:underline", i === 0 ? "font-semibold" : "text-sm font-medium")}>
                            {p.display_name}
                          </Link>
                          <div className="truncate text-xs text-muted-foreground">
                            {team} · {a.games} GP · {formatStat(total)} total
                          </div>
                        </div>
                        <span className={cn("font-score font-bold tabular-nums", i === 0 ? "text-3xl" : "text-xl")}>{fmtAvg(avg)}</span>
                      </li>
                    );
                  })}
                </ol>
              </section>
            );
          })}
        </div>
      )}
    </PortalPage>
  );
}
