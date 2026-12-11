import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import { computeStandings, DEFAULT_RULES, type MatchResult, type StandingRow, type StandingsRules, type Tiebreaker } from "@/lib/engine";

type DB = SupabaseClient<Database>;
export type Tables = Database["public"]["Tables"];
export type CompetitionRow = Tables["competitions"]["Row"];
export type MatchRow = Tables["matches"]["Row"];
export type EntrantRow = Tables["entrants"]["Row"];
export type StageRow = Tables["stages"]["Row"];
export type SportRow = Tables["sports"]["Row"];

/** Competition rule blob stored in competitions.rules (all optional). */
export type CompetitionRules = {
  rounds?: number;
  groupCount?: number;
  qualifiersPerGroup?: number;
  playoffTeams?: number;
  playoffFormat?: "single_elimination" | "double_elimination";
  thirdPlaceMatch?: boolean;
  grandFinalReset?: boolean;
  matchMinutes?: number;
  restMinutes?: number;
  gapMinutes?: number;
  rosterMin?: number;
  rosterMax?: number;
  standings?: Partial<StandingsRules>;
  /** per-competition overrides merged over sports.config */
  scoringOverrides?: Record<string, unknown>;
};

export const FORMAT_LABELS: Record<Database["public"]["Enums"]["competition_format"], string> = {
  round_robin: "Round robin",
  single_elimination: "Single elimination",
  double_elimination: "Double elimination",
  groups_playoffs: "Group stage + playoffs",
  league_playoffs: "League + qualifying playoffs",
};

export const ENTRANT_TYPE_LABELS: Record<Database["public"]["Enums"]["entrant_type"], string> = {
  team: "Teams",
  singles: "Singles",
  doubles: "Doubles",
  mixed_doubles: "Mixed doubles",
};

export const TIEBREAKER_LABELS: Record<Tiebreaker, string> = {
  league_points: "League points",
  wins: "Wins",
  win_pct: "Win %",
  head_to_head: "Head-to-head",
  score_diff: "Score differential",
  score_for: "Score for",
  score_ratio: "Score ratio",
  secondary_diff: "Point differential (sets/games)",
  secondary_ratio: "Point ratio (sets/games)",
  fewest_forfeits: "Fewest forfeits",
};

export function competitionRules(c: Pick<CompetitionRow, "rules">): CompetitionRules {
  return (c.rules ?? {}) as CompetitionRules;
}

export function standingsRulesFor(sportKey: string, c: Pick<CompetitionRow, "rules">): StandingsRules {
  const base = DEFAULT_RULES[sportKey] ?? DEFAULT_RULES.custom;
  const o = competitionRules(c).standings ?? {};
  return { ...base, ...o, tiebreakers: o.tiebreakers?.length ? o.tiebreakers : base.tiebreakers };
}

/** Status values that represent an official, standings-counting result. */
export const OFFICIAL_STATUSES = ["finalized", "forfeit"] as const;

export function isOfficial(m: Pick<MatchRow, "status">) {
  return m.status === "finalized" || m.status === "forfeit";
}

/** Converts an official match row into the engine's MatchResult (null when not official). */
export function toMatchResult(m: MatchRow): MatchResult | null {
  if (!isOfficial(m) || !m.entrant1_id || !m.entrant2_id || m.score1 == null || m.score2 == null) return null;
  return {
    id: m.id,
    entrant1: m.entrant1_id,
    entrant2: m.entrant2_id,
    score1: m.score1,
    score2: m.score2,
    points1: m.points1 ?? undefined,
    points2: m.points2 ?? undefined,
    winner: m.is_draw ? null : m.winner_entrant_id,
    forfeitBy: m.forfeit_entrant_id,
  };
}

export type StandingsTable = { stageId: string; stageName: string; groupLabel: string | null; rows: (StandingRow & { name: string })[] };

/**
 * Standings for every round-robin / group stage of a competition, computed on read from
 * official results only (finalized or forfeit). Nothing is cached, so corrections are reflected immediately.
 */
export function buildStandings(
  sportKey: string,
  competition: CompetitionRow,
  stages: StageRow[],
  matches: MatchRow[],
  entrants: Pick<EntrantRow, "id" | "name" | "group_label" | "status">[],
): StandingsTable[] {
  const rules = standingsRulesFor(sportKey, competition);
  const names = new Map(entrants.map((e) => [e.id, e.name]));
  const out: StandingsTable[] = [];
  for (const st of stages.filter((s) => s.kind === "round_robin" || s.kind === "group").sort((a, b) => a.sequence - b.sequence)) {
    const stageMatches = matches.filter((m) => m.stage_id === st.id);
    const groups = new Map<string | null, Set<string>>();
    for (const m of stageMatches) {
      const g = m.group_label ?? null;
      if (!groups.has(g)) groups.set(g, new Set());
      for (const e of [m.entrant1_id, m.entrant2_id]) if (e) groups.get(g)!.add(e);
    }
    // entrants with a bye-only schedule still belong to their group
    if (st.kind === "group") {
      for (const e of entrants) if (e.group_label && e.status === "approved") {
        if (!groups.has(e.group_label)) groups.set(e.group_label, new Set());
        groups.get(e.group_label)!.add(e.id);
      }
    }
    for (const [g, ids] of [...groups.entries()].sort((a, b) => String(a[0]).localeCompare(String(b[0])))) {
      const results = stageMatches
        .filter((m) => (m.group_label ?? null) === g)
        .sort((a, b) => a.round - b.round || a.match_number - b.match_number)
        .map(toMatchResult)
        .filter((r): r is MatchResult => !!r);
      const rows = computeStandings([...ids], results, rules).map((r) => ({ ...r, name: names.get(r.entrantId) ?? "—" }));
      out.push({ stageId: st.id, stageName: st.name, groupLabel: g, rows });
    }
  }
  return out;
}

export type CompetitionBundle = Awaited<ReturnType<typeof loadCompetition>>;

/** Everything needed to render a competition: sport, divisions, stages, entrants and matches. */
export async function loadCompetition(supabase: DB, competitionId: string) {
  const { data: competition } = await supabase.from("competitions").select("*").eq("id", competitionId).maybeSingle();
  if (!competition) return null;
  const [sport, divisions, stages, entrants, matches, courts] = await Promise.all([
    supabase.from("sports").select("*").eq("id", competition.sport_id).single(),
    supabase.from("divisions").select("*").eq("competition_id", competitionId).order("sort_order"),
    supabase.from("stages").select("*").eq("competition_id", competitionId).order("sequence"),
    supabase.from("entrants").select("*").eq("competition_id", competitionId).order("seed", { nullsFirst: false }).order("name"),
    supabase.from("matches").select("*").eq("competition_id", competitionId).order("round").order("match_number"),
    supabase.from("courts").select("id, name, venue_id, venues(name)").eq("league_id", competition.league_id),
  ]);
  return {
    competition,
    sport: sport.data!,
    divisions: divisions.data ?? [],
    stages: stages.data ?? [],
    entrants: entrants.data ?? [],
    matches: matches.data ?? [],
    courts: (courts.data ?? []).map((c) => ({ id: c.id, name: c.name, venueName: (c.venues as { name: string } | null)?.name ?? "" })),
  };
}

export function standingsForBundle(b: NonNullable<CompetitionBundle>) {
  return buildStandings(b.sport.sport_key, b.competition, b.stages, b.matches, b.entrants);
}

/** Lightweight match listing with entrant names, used by schedules and dashboards. */
export const MATCH_LIST_SELECT =
  "*, e1:entrants!matches_entrant1_id_fkey(id, name, team_id), e2:entrants!matches_entrant2_id_fkey(id, name, team_id), court:courts(id, name, venue:venues(name)), competition:competitions(id, name, entrant_type), sport:sports(id, name, sport_key)" as const;

export type MatchListItem = MatchRow & {
  e1: { id: string; name: string; team_id: string | null } | null;
  e2: { id: string; name: string; team_id: string | null } | null;
  court: { id: string; name: string; venue: { name: string } | null } | null;
  competition: { id: string; name: string; entrant_type: string } | null;
  sport: { id: string; name: string; sport_key: string } | null;
};

export const STATUS_LABELS: Record<MatchRow["status"], string> = {
  scheduled: "Scheduled",
  in_progress: "Live",
  completed: "Awaiting confirmation",
  finalized: "Final",
  postponed: "Postponed",
  cancelled: "Cancelled",
  forfeit: "Forfeit",
  bye: "Bye",
};
