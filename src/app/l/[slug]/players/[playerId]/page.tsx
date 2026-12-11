import Link from "next/link";
import { notFound } from "next/navigation";
import { BarChart3, Lock } from "lucide-react";
import { getLeagueContext } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { formatStat } from "@/components/competition/format";
import { SportIcon } from "@/components/league/sport-icon";
import { Avatar, EmptyState } from "@/components/ui/misc";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { aggregateStats, findLeague, fmtAvg, leagueCompetitions, leagueUsesBatches, listMatches, recordedColumns, type StatRow } from "@/components/portal/queries";
import { SectionHeader } from "@/components/portal/ui";
import { formatDate } from "@/lib/utils";
import { cn } from "@/lib/utils";

const UUID = /^[0-9a-f-]{36}$/i;
// Public profile columns only. Contact details live in player_contacts and are never read here.
const PUBLIC_COLUMNS = "id, league_id, first_name, last_name, display_name, photo_url, jersey_number, position, graduation_batch, bio" as const;

export async function generateMetadata({ params }: PageProps<"/l/[slug]/players/[playerId]">) {
  const { slug, playerId } = await params;
  const league = await findLeague(slug);
  if (!league || !UUID.test(playerId)) return { title: "Player not found" };
  const supabase = await createClient();
  const { data } = await supabase.from("players").select("display_name").eq("id", playerId).eq("league_id", league.id).maybeSingle();
  return { title: data ? `${data.display_name} · ${league.name}` : "Player not found" };
}

export default async function PlayerPage({ params }: PageProps<"/l/[slug]/players/[playerId]">) {
  const { slug, playerId } = await params;
  const { league, settings, access } = await getLeagueContext(slug);
  if (!UUID.test(playerId)) notFound();
  const supabase = await createClient();
  const { data: player } = await supabase.from("players").select(PUBLIC_COLUMNS).eq("id", playerId).eq("league_id", league.id).maybeSingle();
  if (!player) notFound();
  const base = `/l/${league.slug}`;
  const tz = league.timezone;

  const [{ data: memberships }, { data: statRows }, competitions, usesBatches] = await Promise.all([
    supabase.from("entrant_players").select("jersey_number, is_captain, competition_id, entrant:entrants(id, name, team_id, status)").eq("player_id", player.id),
    supabase.from("player_match_stats").select("match_id, player_id, entrant_id, competition_id, sport_id, stats").eq("player_id", player.id),
    leagueCompetitions(league.id),
    leagueUsesBatches(league.id),
  ]);
  const compById = new Map(competitions.map((c) => [c.id, c]));
  const rows = (statRows ?? []) as StatRow[];
  const matches = await listMatches(league.id, { matchIds: rows.map((r) => r.match_id) });
  const matchById = new Map(matches.map((m) => [m.id, m]));
  const aggs = aggregateStats(rows);
  const sportsById = new Map(competitions.filter((c) => c.sport).map((c) => [c.sport!.id, c.sport!]));
  const statsPrivate = settings.publicShowsPlayerStats === false && !access.isMember;
  const entries = (memberships ?? []).filter((m) => m.entrant && compById.has(m.competition_id));
  const sportsPlayed = [...new Map(entries.map((m) => compById.get(m.competition_id)!.sport).filter(Boolean).map((s) => [s!.id, s!])).values()];

  return (
    <div className="mx-auto grid w-full max-w-7xl gap-10 px-4 py-8 sm:py-10">
      <div>
        <Link href={`${base}/players`} className="text-sm text-muted-foreground hover:text-foreground">
          ← All players
        </Link>
        <div className="mt-4 flex flex-col gap-5 sm:flex-row sm:items-center">
          <Avatar name={player.display_name ?? ""} src={player.photo_url} size={112} className="ring-4 ring-brand/30" />
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
              {player.jersey_number && <span className="font-score text-2xl font-bold text-brand">#{player.jersey_number}</span>}
              {player.position && <span>{player.position}</span>}
              {usesBatches && player.graduation_batch && <span className="rounded-full bg-muted px-2 py-0.5 text-xs font-medium">Batch {player.graduation_batch}</span>}
            </div>
            <h1 className="font-display text-3xl font-semibold tracking-tight sm:text-5xl">{player.display_name}</h1>
            <div className="mt-2 flex flex-wrap gap-2">
              {sportsPlayed.map((s) => (
                <span key={s.id} className="inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium">
                  <SportIcon sport={s.sport_key} className="size-3.5 text-brand" /> {s.name}
                </span>
              ))}
            </div>
          </div>
        </div>
        {player.bio && <p className="mt-5 max-w-2xl text-sm whitespace-pre-line text-muted-foreground">{player.bio}</p>}
      </div>

      {entries.length > 0 && (
        <section>
          <SectionHeader title="Teams" />
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {entries.map((m) => {
              const c = compById.get(m.competition_id)!;
              const e = m.entrant!;
              const inner = (
                <>
                  <SportIcon sport={c.sport?.sport_key ?? "custom"} className="size-5 shrink-0 text-brand" />
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-semibold">
                      {e.name}
                      {m.is_captain && <span className="ml-1.5 rounded bg-brand/10 px-1 text-[10px] font-bold text-brand">C</span>}
                    </div>
                    <div className="truncate text-xs text-muted-foreground">{c.name}</div>
                  </div>
                  {(m.jersey_number ?? player.jersey_number) && <span className="font-score text-lg font-bold text-muted-foreground">#{m.jersey_number ?? player.jersey_number}</span>}
                </>
              );
              return e.team_id ? (
                <Link key={e.id} href={`${base}/teams/${e.team_id}`} className="flex items-center gap-3 rounded-xl border bg-card p-3 hover:shadow-md">
                  {inner}
                </Link>
              ) : (
                <Link key={e.id} href={`${base}/competitions/${c.id}`} className="flex items-center gap-3 rounded-xl border bg-card p-3 hover:shadow-md">
                  {inner}
                </Link>
              );
            })}
          </div>
        </section>
      )}

      {statsPrivate ? (
        <EmptyState icon={<Lock />} title="Statistics are private" description="This league shares player statistics with its members only." />
      ) : aggs.length === 0 ? (
        <EmptyState icon={<BarChart3 />} title="No statistics yet" description="Stats appear after this player's games are confirmed." />
      ) : (
        aggs.map((a) => {
          const sport = sportsById.get(a.sportId);
          const key = sport?.sport_key ?? "custom";
          const cols = recordedColumns(key, sport?.config ?? {}, [a], "box");
          const highlights = recordedColumns(key, sport?.config ?? {}, [a], "leaderboard");
          const log = rows
            .filter((r) => r.sport_id === a.sportId)
            .map((r) => ({ r, m: matchById.get(r.match_id) }))
            .sort((x, y) => (y.m?.scheduled_at ?? "").localeCompare(x.m?.scheduled_at ?? ""));
          return (
            <section key={a.sportId} className="grid gap-5">
              <SectionHeader
                title={
                  <span className="inline-flex items-center gap-2">
                    <SportIcon sport={key} className="size-5 text-brand" /> {sport?.name ?? "Stats"}
                  </span>
                }
                eyebrow={`${a.games} game${a.games === 1 ? "" : "s"}`}
              />
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
                {(highlights.length ? highlights : cols).slice(0, 6).map((c) => (
                  <div key={c.key} className="rounded-xl border bg-card p-4">
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground" title={c.label}>
                      {c.abbr} / game
                    </div>
                    <div className="mt-1 font-score text-3xl leading-none font-bold">{fmtAvg((a.totals[c.key] ?? 0) / a.games)}</div>
                    <div className="mt-1 text-xs text-muted-foreground">{formatStat(a.totals[c.key] ?? 0)} total</div>
                  </div>
                ))}
              </div>
              <div className="overflow-hidden rounded-xl border bg-card">
                <div className="border-b px-4 py-2.5 text-sm font-semibold">Game log</div>
                <Table className="text-[13px]">
                  <THead>
                    <TR className="hover:bg-transparent">
                      <TH>Date</TH>
                      <TH>Opponent</TH>
                      <TH>Result</TH>
                      {cols.map((c) => (
                        <TH key={c.key} className="text-right" title={c.label}>
                          {c.abbr}
                        </TH>
                      ))}
                    </TR>
                  </THead>
                  <TBody>
                    {log.map(({ r, m }) => {
                      const side = m ? (m.entrant1_id === r.entrant_id ? 1 : 2) : 1;
                      const opp = m ? (side === 1 ? m.e2?.name : m.e1?.name) : null;
                      const won = m?.winner_entrant_id === r.entrant_id;
                      const s = m && m.score1 != null && m.score2 != null ? (side === 1 ? `${m.score1}–${m.score2}` : `${m.score2}–${m.score1}`) : "";
                      return (
                        <TR key={r.match_id}>
                          <TD className="text-muted-foreground">{m?.scheduled_at ? formatDate(m.scheduled_at, tz) : "—"}</TD>
                          <TD className="max-w-[10rem] truncate font-medium">
                            <Link href={`/matches/${r.match_id}`} className="hover:underline">
                              {opp ? `vs ${opp}` : "Match"}
                            </Link>
                          </TD>
                          <TD>
                            {m?.winner_entrant_id || m?.is_draw ? (
                              <span className={cn("font-semibold", won ? "text-[oklch(0.42_0.12_150)]" : m?.is_draw ? "text-muted-foreground" : "text-destructive")}>
                                {m?.is_draw ? "D" : won ? "W" : "L"} <span className="font-score">{s}</span>
                              </span>
                            ) : (
                              <span className="font-score">{s}</span>
                            )}
                          </TD>
                          {cols.map((c) => (
                            <TD key={c.key} className="text-right font-score text-sm">
                              {formatStat(r.stats?.[c.key] ?? 0)}
                            </TD>
                          ))}
                        </TR>
                      );
                    })}
                    <TR className="bg-muted/50 font-semibold hover:bg-muted/50">
                      <TD colSpan={3} className="text-xs uppercase tracking-wide">
                        Totals
                      </TD>
                      {cols.map((c) => (
                        <TD key={c.key} className="text-right font-score text-sm">
                          {formatStat(a.totals[c.key] ?? 0)}
                        </TD>
                      ))}
                    </TR>
                  </TBody>
                </Table>
              </div>
            </section>
          );
        })
      )}
    </div>
  );
}
