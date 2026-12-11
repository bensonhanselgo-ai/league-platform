import Link from "next/link";
import { notFound } from "next/navigation";
import { Lock, Users } from "lucide-react";
import { getLeagueContext } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { MatchCard } from "@/components/competition/match-card";
import { formatStat } from "@/components/competition/format";
import { SportIcon } from "@/components/league/sport-icon";
import { Avatar, EmptyState } from "@/components/ui/misc";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { findLeague, leagueCompetitions, leagueUsesBatches, listMatches } from "@/components/portal/queries";
import { LogoTile, SectionHeader } from "@/components/portal/ui";
import { getSportModule } from "@/lib/sports";

const UUID = /^[0-9a-f-]{36}$/i;
const humanize = (s: string) => s.replace(/_/g, " ").replace(/^\w/, (c) => c.toUpperCase());

export async function generateMetadata({ params }: PageProps<"/l/[slug]/teams/[teamId]">) {
  const { slug, teamId } = await params;
  const league = await findLeague(slug);
  if (!league || !UUID.test(teamId)) return { title: "Team not found" };
  const supabase = await createClient();
  const { data } = await supabase.from("teams").select("name").eq("id", teamId).eq("league_id", league.id).maybeSingle();
  return { title: data ? `${data.name} · ${league.name}` : "Team not found" };
}

export default async function TeamPage({ params }: PageProps<"/l/[slug]/teams/[teamId]">) {
  const { slug, teamId } = await params;
  const { league, settings, access } = await getLeagueContext(slug);
  if (!UUID.test(teamId)) notFound();
  const supabase = await createClient();
  const { data: team } = await supabase.from("teams").select("id, name, short_name, logo_url, primary_color, graduation_batch, affiliation").eq("id", teamId).eq("league_id", league.id).maybeSingle();
  if (!team) notFound();
  const base = `/l/${league.slug}`;
  const tz = league.timezone;

  const [{ data: entrants }, competitions, usesBatches] = await Promise.all([
    supabase.from("entrants").select("id, name, competition_id, status, group_label, seed").eq("team_id", team.id).in("status", ["approved", "pending"]),
    leagueCompetitions(league.id),
    leagueUsesBatches(league.id),
  ]);
  const compById = new Map(competitions.map((c) => [c.id, c]));
  const myEntrants = (entrants ?? []).filter((e) => compById.has(e.competition_id));
  const entrantIds = myEntrants.map((e) => e.id);

  const [{ data: roster }, matches, { data: teamStats }] = await Promise.all([
    supabase
      .from("entrant_players")
      .select("entrant_id, jersey_number, is_captain, player:players(id, display_name, jersey_number, position, photo_url)")
      .in("entrant_id", entrantIds.length ? entrantIds : ["00000000-0000-0000-0000-000000000000"]),
    listMatches(league.id, { entrantIds }),
    supabase.from("team_match_stats").select("match_id, entrant_id, stats").in("entrant_id", entrantIds.length ? entrantIds : ["00000000-0000-0000-0000-000000000000"]),
  ]);

  const official = matches.filter((m) => m.status === "finalized" || m.status === "forfeit");
  const upcoming = matches.filter((m) => m.status === "scheduled" || m.status === "in_progress" || m.status === "postponed");
  const record = (eid: string) => {
    const ms = official.filter((m) => m.entrant1_id === eid || m.entrant2_id === eid);
    const w = ms.filter((m) => m.winner_entrant_id === eid).length;
    const d = ms.filter((m) => m.is_draw).length;
    return { p: ms.length, w, d, l: ms.length - w - d };
  };
  const rosterVisible = settings.publicShowsRosters !== false || access.isMember;
  const isMine = access.captainTeamIds.includes(team.id);

  return (
    <div className="mx-auto grid w-full max-w-7xl gap-10 px-4 py-8 sm:py-10">
      <div>
        <Link href={`${base}/teams`} className="text-sm text-muted-foreground hover:text-foreground">
          ← All teams
        </Link>
        <div className="mt-3 flex items-center gap-4">
          <LogoTile name={team.short_name || team.name} src={team.logo_url} color={team.primary_color ?? league.primary_color} size={72} className="rounded-2xl" />
          <div>
            <h1 className="font-display text-3xl font-semibold tracking-tight sm:text-4xl">{team.name}</h1>
            <p className="mt-1 text-sm text-muted-foreground">
              {[usesBatches && team.graduation_batch ? `Batch ${team.graduation_batch}` : null, team.affiliation].filter(Boolean).join(" · ")}
            </p>
            {isMine && (
              <Link href={`/team/${team.id}`} className="mt-2 inline-block text-sm font-medium text-brand hover:underline">
                Manage my team →
              </Link>
            )}
          </div>
        </div>
      </div>

      {myEntrants.length > 0 && (
        <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {myEntrants.map((e) => {
            const c = compById.get(e.competition_id)!;
            const r = record(e.id);
            return (
              <Link key={e.id} href={`${base}/competitions/${c.id}`} className="rounded-xl border bg-card p-4 transition-shadow hover:shadow-md">
                <div className="flex items-center gap-2 text-sm font-medium">
                  <SportIcon sport={c.sport?.sport_key ?? "custom"} className="size-4 text-brand" /> {c.name}
                </div>
                <div className="mt-2 flex items-baseline gap-4">
                  <span className="font-score text-3xl font-bold">
                    {r.w}–{r.l}
                    {r.d ? `–${r.d}` : ""}
                  </span>
                  <span className="text-xs text-muted-foreground">
                    {r.p} played{e.group_label ? ` · Group ${e.group_label}` : ""}
                    {e.status === "pending" ? " · registration pending" : ""}
                  </span>
                </div>
              </Link>
            );
          })}
        </section>
      )}

      <div className="grid gap-10 lg:grid-cols-[1fr_22rem]">
        <div className="grid min-w-0 content-start gap-10">
          {upcoming.length > 0 && (
            <section>
              <SectionHeader title="Upcoming" />
              <div className="grid gap-3 sm:grid-cols-2">
                {upcoming.slice(0, 6).map((m) => (
                  <MatchCard key={m.id} match={m} tz={tz} showCompetition highlightEntrantIds={entrantIds} />
                ))}
              </div>
            </section>
          )}
          <section>
            <SectionHeader title="Results" />
            {official.length ? (
              <div className="grid gap-3 sm:grid-cols-2">
                {[...official].reverse().map((m) => (
                  <MatchCard key={m.id} match={m} tz={tz} showCompetition highlightEntrantIds={entrantIds} />
                ))}
              </div>
            ) : (
              <EmptyState title="No results yet" />
            )}
          </section>

          {myEntrants.map((e) => {
            const c = compById.get(e.competition_id)!;
            const rows = (teamStats ?? []).filter((s) => s.entrant_id === e.id);
            if (!rows.length) return null;
            const totals: Record<string, number> = {};
            for (const r of rows) for (const [k, v] of Object.entries((r.stats ?? {}) as Record<string, unknown>)) if (typeof v === "number") totals[k] = (totals[k] ?? 0) + v;
            const sport = getSportModule(c.sport?.sport_key ?? "custom");
            const cols = sport.statColumns(sport.parseConfig(c.sport?.config ?? {}));
            const label = (k: string) => cols.find((x) => x.key === k)?.label ?? humanize(k);
            const keys = Object.keys(totals).filter((k) => totals[k] !== 0);
            if (!keys.length) return null;
            return (
              <section key={e.id}>
                <SectionHeader title={`Team totals · ${c.name}`} />
                <div className="overflow-hidden rounded-xl border bg-card">
                  <Table>
                    <THead>
                      <TR className="hover:bg-transparent">
                        <TH>Stat</TH>
                        <TH className="text-right">Total</TH>
                        <TH className="text-right">Per game</TH>
                      </TR>
                    </THead>
                    <TBody>
                      {keys.map((k) => (
                        <TR key={k}>
                          <TD className="font-medium">{label(k)}</TD>
                          <TD className="text-right font-score text-base">{formatStat(totals[k])}</TD>
                          <TD className="text-right font-score text-base text-muted-foreground">{(totals[k] / rows.length).toFixed(1)}</TD>
                        </TR>
                      ))}
                    </TBody>
                  </Table>
                  <p className="border-t px-4 py-2 text-xs text-muted-foreground">{rows.length} games with recorded stats</p>
                </div>
              </section>
            );
          })}
        </div>

        <aside className="grid content-start gap-6">
          {myEntrants.map((e) => {
            const c = compById.get(e.competition_id)!;
            const players = (roster ?? []).filter((r) => r.entrant_id === e.id && r.player);
            return (
              <section key={e.id} className="rounded-xl border bg-card">
                <h2 className="flex items-center gap-2 border-b px-4 py-3 font-semibold">
                  <Users className="size-4 text-brand" /> Roster
                  <span className="truncate text-sm font-normal text-muted-foreground">· {c.name}</span>
                </h2>
                {!rosterVisible ? (
                  <p className="flex items-center gap-2 px-4 py-6 text-sm text-muted-foreground">
                    <Lock className="size-4" /> Rosters are visible to league members only.
                  </p>
                ) : players.length === 0 ? (
                  <p className="px-4 py-6 text-sm text-muted-foreground">No public roster yet.</p>
                ) : (
                  <ul className="divide-y">
                    {players
                      .sort((a, b) => Number(a.jersey_number ?? a.player!.jersey_number ?? 999) - Number(b.jersey_number ?? b.player!.jersey_number ?? 999))
                      .map((r) => {
                        const p = r.player!;
                        const jersey = r.jersey_number ?? p.jersey_number;
                        return (
                          <li key={p.id}>
                            <Link href={`${base}/players/${p.id}`} className="flex items-center gap-3 px-4 py-2.5 hover:bg-muted/50">
                              <span className="w-8 text-right font-score text-lg font-bold text-muted-foreground">{jersey ?? ""}</span>
                              <Avatar name={p.display_name ?? ""} src={p.photo_url} size={32} />
                              <div className="min-w-0 flex-1">
                                <div className="truncate text-sm font-medium">
                                  {p.display_name}
                                  {r.is_captain && <span className="ml-1.5 rounded bg-brand/10 px-1 text-[10px] font-bold text-brand">C</span>}
                                </div>
                                {p.position && <div className="truncate text-xs text-muted-foreground">{p.position}</div>}
                              </div>
                            </Link>
                          </li>
                        );
                      })}
                  </ul>
                )}
              </section>
            );
          })}
        </aside>
      </div>
    </div>
  );
}
