import "server-only";
import { cache } from "react";
import { createClient } from "@/lib/supabase/server";
import { loadCompetition, MATCH_LIST_SELECT, standingsForBundle, type MatchListItem } from "@/lib/data/competition";
import { getSportModule } from "@/lib/sports";
import type { StatColumn } from "@/lib/sports/types";

/** Non-throwing league lookup (RLS decides visibility). */
export const findLeague = cache(async (slug: string) => {
  const supabase = await createClient();
  const { data } = await supabase.from("leagues").select("*").eq("slug", slug).maybeSingle();
  return data;
});

export const leagueCompetitions = cache(async (leagueId: string) => {
  const supabase = await createClient();
  const { data } = await supabase
    .from("competitions")
    .select("*, sport:sports(id, name, sport_key, config, sort_order)")
    .eq("league_id", leagueId)
    .neq("status", "draft")
    .order("created_at");
  return (data ?? []).sort((a, b) => (a.sport?.sort_order ?? 0) - (b.sport?.sort_order ?? 0));
});

export type PortalCompetition = Awaited<ReturnType<typeof leagueCompetitions>>[number];

export const leagueStages = cache(async (leagueId: string) => {
  const supabase = await createClient();
  const { data } = await supabase.from("stages").select("*").eq("league_id", leagueId).order("sequence");
  return data ?? [];
});

export const hasEliminationStages = async (leagueId: string) =>
  (await leagueStages(leagueId)).some((s) => s.kind === "single_elimination" || s.kind === "double_elimination");

/** Matches with names for lists. Filters are applied server-side; byes are excluded. */
export async function listMatches(
  leagueId: string,
  opts: {
    statuses?: string[];
    sportId?: string;
    competitionId?: string;
    courtIds?: string[];
    from?: string;
    to?: string;
    order?: "asc" | "desc";
    orderBy?: "scheduled_at" | "finalized_at" | "updated_at";
    limit?: number;
    upcomingOnly?: boolean;
    entrantIds?: string[];
    matchIds?: string[];
  } = {},
): Promise<MatchListItem[]> {
  const supabase = await createClient();
  let q = supabase.from("matches").select(MATCH_LIST_SELECT).eq("league_id", leagueId).neq("status", "bye");
  if (opts.statuses?.length) q = q.in("status", opts.statuses as MatchListItem["status"][]);
  if (opts.sportId) q = q.eq("sport_id", opts.sportId);
  if (opts.competitionId) q = q.eq("competition_id", opts.competitionId);
  if (opts.courtIds) q = q.in("court_id", opts.courtIds.length ? opts.courtIds : ["00000000-0000-0000-0000-000000000000"]);
  if (opts.from) q = q.gte("scheduled_at", opts.from);
  if (opts.to) q = q.lt("scheduled_at", opts.to);
  if (opts.entrantIds) {
    const ids = opts.entrantIds.length ? opts.entrantIds.join(",") : "00000000-0000-0000-0000-000000000000";
    q = q.or(`entrant1_id.in.(${ids}),entrant2_id.in.(${ids})`);
  }
  if (opts.matchIds) q = q.in("id", opts.matchIds.length ? opts.matchIds : ["00000000-0000-0000-0000-000000000000"]);
  q = q.order(opts.orderBy ?? "scheduled_at", { ascending: (opts.order ?? "asc") === "asc", nullsFirst: false }).order("round").order("match_number");
  if (opts.limit) q = q.limit(opts.limit);
  const { data } = await q;
  return (data ?? []) as unknown as MatchListItem[];
}

export const leagueSponsors = cache(async (leagueId: string, enabled: boolean) => {
  if (!enabled) return { sponsors: [], placements: [] };
  const supabase = await createClient();
  const [{ data: sponsors }, { data: placements }] = await Promise.all([
    supabase.from("sponsors").select("*").eq("league_id", leagueId).eq("active", true).order("sort_order").order("name"),
    supabase.from("sponsor_placements").select("*").eq("league_id", leagueId),
  ]);
  return { sponsors: sponsors ?? [], placements: placements ?? [] };
});

export type SponsorRow = Awaited<ReturnType<typeof leagueSponsors>>["sponsors"][number];

export const TIER_ORDER = ["title", "presenting", "gold", "silver", "bronze", "partner", "media"] as const;
export const TIER_LABELS: Record<string, string> = {
  title: "Title sponsor",
  presenting: "Presenting sponsors",
  gold: "Gold sponsors",
  silver: "Silver sponsors",
  bronze: "Bronze sponsors",
  partner: "Partners",
  media: "Media partners",
};

/** Whether batch / alumni information is relevant to this league. */
export const leagueUsesBatches = cache(async (leagueId: string) => {
  const supabase = await createClient();
  const { data } = await supabase.from("eligibility_rules").select("id").eq("league_id", leagueId).eq("enabled", true).in("kind", ["alumni", "graduation_batch"]).limit(1);
  return (data ?? []).length > 0;
});

/* ---------------- player statistics ---------------- */

export type StatRow = { match_id: string; player_id: string; entrant_id: string; competition_id: string; sport_id: string; stats: Record<string, number> };

export type PlayerAggregate = {
  playerId: string;
  sportId: string;
  games: number;
  totals: Record<string, number>;
  entrantIds: Set<string>;
};

export function aggregateStats(rows: StatRow[]): PlayerAggregate[] {
  const map = new Map<string, PlayerAggregate>();
  for (const r of rows) {
    const k = `${r.player_id}:${r.sport_id}`;
    let a = map.get(k);
    if (!a) {
      a = { playerId: r.player_id, sportId: r.sport_id, games: 0, totals: {}, entrantIds: new Set() };
      map.set(k, a);
    }
    a.games += 1;
    a.entrantIds.add(r.entrant_id);
    for (const [key, v] of Object.entries(r.stats ?? {})) if (typeof v === "number") a.totals[key] = (a.totals[key] ?? 0) + v;
  }
  return [...map.values()];
}

/** Leaderboard columns of a sport that were actually recorded in the given aggregates. */
export function recordedColumns(sportKey: string, rawConfig: unknown, aggs: PlayerAggregate[], kind: "leaderboard" | "box" = "leaderboard"): StatColumn[] {
  const sport = getSportModule(sportKey);
  const config = sport.parseConfig(rawConfig);
  const cols = kind === "leaderboard" ? sport.leaderboardStats(config) : sport.statColumns(config);
  return cols.filter((c) => aggs.some((a) => (a.totals[c.key] ?? 0) !== 0));
}

export const perGame = (total: number, games: number) => (games ? total / games : 0);
export const fmtAvg = (n: number) => (Math.round(n * 10) / 10).toFixed(1);

/** Competition bundle + computed standings (official results only). */
export const competitionBundle = cache(async (competitionId: string) => {
  const supabase = await createClient();
  const bundle = await loadCompetition(supabase, competitionId);
  if (!bundle) return null;
  return { bundle, tables: standingsForBundle(bundle) };
});

export const leagueAnnouncements = cache(async (leagueId: string, limit?: number) => {
  const supabase = await createClient();
  let q = supabase
    .from("announcements")
    .select("*, sport:sports(name), competition:competitions(name)")
    .eq("league_id", leagueId)
    .not("published_at", "is", null)
    .lte("published_at", new Date().toISOString())
    .order("pinned", { ascending: false })
    .order("published_at", { ascending: false });
  if (limit) q = q.limit(limit);
  const { data } = await q;
  return data ?? [];
});

/** ISO timestamp `hours` before now (kept out of render bodies for the purity lint). */
export function isoHoursAgo(hours: number) {
  return new Date(Date.now() - hours * 3_600_000).toISOString();
}
