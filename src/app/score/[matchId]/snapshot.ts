import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import { loadScoringContext, type ScoringContext } from "@/lib/services/scoring";
import { getSportModule, hasSecondaryScore, replay } from "@/lib/sports";
import type { ConsoleMatch, ConsoleSide, ConsoleSnapshot, MatchStatus, RosterPlayer } from "@/components/scoring/types";

type DB = SupabaseClient<Database>;

export function snapshotFromContext(ctx: ScoringContext): ConsoleSnapshot {
  const m = ctx.match;
  const active = ctx.events.filter((e) => !e.voided);
  const r = replay(ctx.sportKey, ctx.config, active);
  return {
    version: m.version,
    status: m.status as MatchStatus,
    state: ctx.state,
    events: ctx.events,
    playerStats: r.playerStats,
    lock: { userId: m.scoring_lock_user_id, expiresAt: m.scoring_lock_expires_at },
    result: {
      score1: m.score1,
      score2: m.score2,
      points1: m.points1,
      points2: m.points2,
      winnerEntrantId: m.winner_entrant_id,
      forfeitEntrantId: m.forfeit_entrant_id,
      isDraw: m.is_draw,
      finalizedAt: m.finalized_at,
    },
    serverNow: Date.now(),
  };
}

export async function loadSnapshot(supabase: DB, matchId: string): Promise<ConsoleSnapshot | null> {
  const ctx = await loadScoringContext(supabase, matchId);
  return ctx ? snapshotFromContext(ctx) : null;
}

type RosterRow = {
  entrant_id: string;
  jersey_number: string | null;
  is_captain: boolean;
  players: { id: string; first_name: string; last_name: string; jersey_number: string | null; position: string | null } | null;
};

const jerseySort = (a: RosterPlayer, b: RosterPlayer) => {
  const na = a.jersey != null && /^\d+$/.test(a.jersey) ? Number(a.jersey) : Number.POSITIVE_INFINITY;
  const nb = b.jersey != null && /^\d+$/.test(b.jersey) ? Number(b.jersey) : Number.POSITIVE_INFINITY;
  return na - nb || a.name.localeCompare(b.name);
};

/** Static match data for the console. Returns null when the match is not visible (RLS). */
export async function loadConsoleMatch(supabase: DB, ctx: ScoringContext): Promise<ConsoleMatch | null> {
  const m = ctx.match;
  if (!m.entrant1_id || !m.entrant2_id) return null;
  const entrantIds = [m.entrant1_id, m.entrant2_id];
  const [{ data: league }, { data: comp }, { data: sport }, { data: entrants }, { data: roster }, { data: court }, { data: mo }] =
    await Promise.all([
      supabase.from("leagues").select("name, slug, timezone, primary_color, secondary_color").eq("id", m.league_id).single(),
      supabase.from("competitions").select("name, entrant_type").eq("id", m.competition_id).single(),
      supabase.from("sports").select("name, sport_key").eq("id", m.sport_id).single(),
      supabase.from("entrants").select("id, name, team_id, teams(short_name, primary_color)").in("id", entrantIds),
      supabase
        .from("entrant_players")
        .select("entrant_id, jersey_number, is_captain, players(id, first_name, last_name, jersey_number, position)")
        .in("entrant_id", entrantIds),
      m.court_id ? supabase.from("courts").select("name, venues(name)").eq("id", m.court_id).maybeSingle() : Promise.resolve({ data: null }),
      supabase.from("match_officials").select("role, officials(name, kind)").eq("match_id", m.id),
    ]);
  if (!league || !comp) return null;

  const sideFor = (side: 1 | 2, entrantId: string): ConsoleSide => {
    const e = (entrants ?? []).find((x) => x.id === entrantId);
    const team = (e?.teams ?? null) as { short_name: string | null; primary_color: string | null } | null;
    const players = ((roster ?? []) as unknown as RosterRow[])
      .filter((r) => r.entrant_id === entrantId && r.players)
      .map((r) => {
        const p = r.players!;
        return {
          id: p.id,
          name: `${p.first_name} ${p.last_name}`.trim(),
          firstName: p.first_name,
          lastName: p.last_name,
          jersey: r.jersey_number ?? p.jersey_number ?? null,
          position: p.position,
          isCaptain: r.is_captain,
        } satisfies RosterPlayer;
      })
      .sort(jerseySort);
    const name = e?.name ?? `Side ${side}`;
    return {
      side,
      entrantId,
      name,
      shortName: team?.short_name || name,
      color: team?.primary_color ?? null,
      players,
    };
  };

  const sportModule = getSportModule(ctx.sportKey);
  const courtRow = court as { name: string; venues: { name: string } | null } | null;
  return {
    id: m.id,
    label: m.label || `Round ${m.round} · Match ${m.match_number}`,
    leagueName: league.name,
    leagueSlug: league.slug,
    competitionName: comp.name,
    sportName: sport?.name ?? sportModule.name,
    sportKey: ctx.sportKey,
    entrantType: comp.entrant_type,
    scheduledAt: m.scheduled_at,
    timezone: league.timezone || "Asia/Manila",
    courtName: courtRow?.name ?? null,
    venueName: courtRow?.venues?.name ?? null,
    officials: ((mo ?? []) as unknown as { role: string; officials: { name: string; kind: string } | null }[])
      .filter((o) => o.officials)
      .map((o) => ({ name: o.officials!.name, kind: o.officials!.kind, role: o.role })),
    sides: [sideFor(1, m.entrant1_id), sideFor(2, m.entrant2_id)],
    config: ctx.config,
    eventTypes: sportModule.eventTypes(ctx.config),
    statColumns: sportModule.statColumns(ctx.config),
    leaderboardColumns: sportModule.leaderboardStats(ctx.config),
    hasSecondaryScore: hasSecondaryScore(ctx.sportKey, ctx.config),
    primaryColor: league.primary_color,
    secondaryColor: league.secondary_color,
  };
}
