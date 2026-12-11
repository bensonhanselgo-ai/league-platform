import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "@/lib/supabase/database.types";
import { getSportModule, replay, resultFromState, type MatchState, type ScoringEvent, type Side } from "@/lib/sports";

type DB = SupabaseClient<Database>;
type MatchRow = Database["public"]["Tables"]["matches"]["Row"];
type EventRow = Database["public"]["Tables"]["scoring_events"]["Row"];

export type ServiceResult<T = undefined> = { ok: true; data: T } | { ok: false; error: string };

export function toScoringEvent(e: EventRow): ScoringEvent {
  return {
    id: e.id,
    seq: e.seq,
    side: (e.side as Side | null) ?? null,
    playerId: e.player_id,
    type: e.type,
    value: e.value == null ? null : Number(e.value),
    period: e.period,
    clockSeconds: e.clock_seconds,
    payload: (e.payload ?? {}) as Record<string, unknown>,
    voided: e.voided,
  };
}

/** Effective scoring config: sport defaults ← sports.config ← competition.rules.scoringOverrides. */
export function effectiveConfig(sportConfig: Json, competitionRules: Json): Record<string, unknown> {
  const base = (sportConfig && typeof sportConfig === "object" && !Array.isArray(sportConfig) ? sportConfig : {}) as Record<string, unknown>;
  const rules = (competitionRules && typeof competitionRules === "object" && !Array.isArray(competitionRules) ? competitionRules : {}) as Record<string, unknown>;
  const o = (rules.scoringOverrides ?? {}) as Record<string, unknown>;
  const merged = { ...base, ...o };
  // badminton/pickleball format follows the competition's entrant type unless explicitly set
  return merged;
}

export type ScoringContext = {
  match: MatchRow;
  sportKey: string;
  config: unknown;
  events: ScoringEvent[];
  state: MatchState;
};

export async function loadScoringContext(supabase: DB, matchId: string): Promise<ScoringContext | null> {
  const { data: match } = await supabase.from("matches").select("*").eq("id", matchId).maybeSingle();
  if (!match) return null;
  const [{ data: sport }, { data: comp }, { data: events }] = await Promise.all([
    supabase.from("sports").select("sport_key, config").eq("id", match.sport_id).single(),
    supabase.from("competitions").select("rules, entrant_type").eq("id", match.competition_id).single(),
    supabase.from("scoring_events").select("*").eq("match_id", matchId).order("seq"),
  ]);
  const sportKey = sport?.sport_key ?? "custom";
  const raw = effectiveConfig(sport?.config ?? {}, comp?.rules ?? {});
  if ((sportKey === "badminton" || sportKey === "pickleball") && raw.format == null && comp?.entrant_type && comp.entrant_type !== "team") {
    raw.format = comp.entrant_type;
  }
  const evs = (events ?? []).map(toScoringEvent);
  const r = replay(sportKey, raw, evs.filter((e) => !e.voided));
  return { match, sportKey, config: r.config, events: evs, state: r.state };
}

function liveStateJson(sportKey: string, state: MatchState): Json {
  return { sport: sportKey, ...state } as unknown as Json;
}

export type NewEvent = {
  type: string;
  side: Side | null;
  playerId: string | null;
  value?: number | null;
  period?: number | null;
  clockSeconds?: number | null;
  payload?: Record<string, unknown>;
};

/**
 * Validates an event against the replayed state, then persists it with optimistic concurrency.
 * The database re-checks permission, scoring lock, roster membership and player clearance.
 */
export async function addEvent(supabase: DB, matchId: string, expectedVersion: number, ev: NewEvent): Promise<ServiceResult<{ version: number; state: MatchState }>> {
  const ctx = await loadScoringContext(supabase, matchId);
  if (!ctx) return { ok: false, error: "Match not found" };
  if (ctx.match.version !== expectedVersion) return { ok: false, error: "The match was updated by someone else. Refresh to continue." };
  const sport = getSportModule(ctx.sportKey);
  const candidate = { type: ev.type, side: ev.side, playerId: ev.playerId, value: ev.value ?? null, payload: ev.payload ?? {} };
  const invalid = sport.validateEvent(ctx.config, ctx.state, candidate);
  if (invalid) return { ok: false, error: invalid };

  const period = ev.period ?? ctx.state.currentSegment + 1;
  const nextSeq = (ctx.events.at(-1)?.seq ?? 0) + 1;
  const newEvent: ScoringEvent = { id: "pending", seq: nextSeq, side: ev.side, playerId: ev.playerId, type: ev.type, value: ev.value ?? null, period, clockSeconds: ev.clockSeconds ?? null, payload: ev.payload ?? {}, voided: false };
  const nextState = sport.reduce(ctx.config, [...ctx.events.filter((e) => !e.voided), newEvent]);
  const status = nextState.status === "complete" ? "completed" : "in_progress";

  const { data, error } = await supabase.rpc("add_scoring_event", {
    p_match: matchId,
    p_expected_version: expectedVersion,
    p_side: ev.side as number,
    p_player: ev.playerId as string,
    p_type: ev.type,
    p_value: (ev.value ?? null) as number,
    p_period: period,
    p_clock: (ev.clockSeconds ?? null) as number,
    p_payload: (ev.payload ?? {}) as Json,
    p_live_state: liveStateJson(ctx.sportKey, nextState),
    p_status: status,
  });
  if (error) return { ok: false, error: error.message };
  return { ok: true, data: { version: (data as { version: number }).version, state: nextState } };
}

export async function voidEvent(supabase: DB, matchId: string, expectedVersion: number, eventId: string | "last", reason: string): Promise<ServiceResult<{ version: number }>> {
  const ctx = await loadScoringContext(supabase, matchId);
  if (!ctx) return { ok: false, error: "Match not found" };
  const active = ctx.events.filter((e) => !e.voided);
  const target = eventId === "last" ? active.at(-1) : active.find((e) => e.id === eventId);
  if (!target) return { ok: false, error: "Nothing to undo" };
  const nextState = getSportModule(ctx.sportKey).reduce(ctx.config, active.filter((e) => e.id !== target.id));
  const status = nextState.status === "complete" ? "completed" : active.length > 1 ? "in_progress" : "in_progress";
  const { data, error } = await supabase.rpc("void_scoring_event", {
    p_match: matchId,
    p_event: target.id,
    p_expected_version: expectedVersion,
    p_reason: reason,
    p_live_state: liveStateJson(ctx.sportKey, nextState),
    p_status: status,
  });
  if (error) return { ok: false, error: error.message };
  return { ok: true, data: { version: (data as { version: number }).version } };
}

/** Player and team stat rows, attributed to the entrant on that side. */
async function statPayload(ctx: ScoringContext) {
  const r = replay(ctx.sportKey, ctx.config, ctx.events.filter((e) => !e.voided));
  const entrant = (side: number) => (side === 1 ? ctx.match.entrant1_id : ctx.match.entrant2_id);
  const players = r.playerStats.map((p) => ({ player_id: p.playerId, entrant_id: entrant(p.side), stats: p.stats }));
  return { players: players as unknown as Json, teams: r.teamStats as unknown as Json };
}

/**
 * Official confirmation. The result is derived from the event log (never typed by hand),
 * then committed together with stats and bracket progression in one transaction.
 */
export async function finalizeMatch(supabase: DB, matchId: string, expectedVersion: number): Promise<ServiceResult> {
  const ctx = await loadScoringContext(supabase, matchId);
  if (!ctx) return { ok: false, error: "Match not found" };
  if (ctx.state.status !== "complete") return { ok: false, error: "The match is not complete yet. Finish the game in the scoring console first." };
  const res = resultFromState(ctx.sportKey, ctx.config, ctx.state);
  const stats = await statPayload(ctx);
  const { error } = await supabase.rpc("finalize_match", {
    p_match: matchId,
    p_expected_version: expectedVersion,
    p_score1: res.score[0],
    p_score2: res.score[1],
    p_points1: (res.points?.[0] ?? null) as number,
    p_points2: (res.points?.[1] ?? null) as number,
    p_winner_side: (ctx.state.winner ?? 0) as number,
    p_is_draw: ctx.state.isDraw,
    p_player_stats: stats.players,
    p_team_stats: stats.teams,
  });
  if (error) return { ok: false, error: error.message };
  return { ok: true, data: undefined };
}

/** Records a forfeit using the sport's configured forfeit score. */
export async function recordForfeit(supabase: DB, matchId: string, forfeitSide: 1 | 2, reason: string): Promise<ServiceResult> {
  const ctx = await loadScoringContext(supabase, matchId);
  if (!ctx) return { ok: false, error: "Match not found" };
  const f = getSportModule(ctx.sportKey).forfeitScore(ctx.config);
  // forfeitScore is expressed with the winner as side 1
  const flip = <T,>(pair: [T, T]): [T, T] => (forfeitSide === 1 ? [pair[1], pair[0]] : pair);
  const score = flip(f.score);
  const points = f.points ? flip(f.points) : null;
  const { error } = await supabase.rpc("record_forfeit", {
    p_match: matchId,
    p_forfeit_side: forfeitSide,
    p_score1: score[0],
    p_score2: score[1],
    p_points1: (points?.[0] ?? null) as number,
    p_points2: (points?.[1] ?? null) as number,
    p_reason: reason,
  });
  if (error) return { ok: false, error: error.message };
  return { ok: true, data: undefined };
}

/** Official correction with explicit scores (organizer only, reason required, fully audited). */
export async function correctResult(
  supabase: DB,
  matchId: string,
  input: { score1: number; score2: number; points1: number | null; points2: number | null; reason: string },
): Promise<ServiceResult> {
  const isDraw = input.score1 === input.score2;
  const { error } = await supabase.rpc("correct_result", {
    p_match: matchId,
    p_score1: input.score1,
    p_score2: input.score2,
    p_points1: input.points1 as number,
    p_points2: input.points2 as number,
    p_winner_side: isDraw ? 0 : input.score1 > input.score2 ? 1 : 2,
    p_is_draw: isDraw,
    p_reason: input.reason,
  });
  if (error) return { ok: false, error: error.message };
  return { ok: true, data: undefined };
}
