/**
 * Helpers shared by every sport module. Everything here is pure; the few functions that mutate
 * their arguments are only ever handed objects freshly created inside a single `reduce` run.
 */
import { z } from "zod";
import type { MatchState, ScoringEvent, Segment, Side, StatLine } from "./types";

/** The part of an event that `validateEvent` receives. */
export type EventInput = Pick<ScoringEvent, "type" | "side" | "playerId" | "value" | "payload">;

export const otherSide = (side: Side): Side => (side === 1 ? 2 : 1);
export const sideIndex = (side: Side): 0 | 1 => (side === 1 ? 0 : 1);
export const isSide = (value: unknown): value is Side => value === 1 || value === 2;

/** Non-voided events in replay order. The sort is stable, so equal `seq` keeps input order. */
export function activeEvents(events: readonly ScoringEvent[]): ScoringEvent[] {
  return events.filter((e) => !e.voided).sort((a, b) => a.seq - b.seq);
}

export function newSegment(label: string): Segment {
  return { label, score: [0, 0], complete: false, winner: null };
}

export function emptyState(segments: Segment[]): MatchState {
  return {
    status: "not_started",
    score: [0, 0],
    totals: [0, 0],
    segments,
    currentSegment: 0,
    winner: null,
    isDraw: false,
    server: null,
    extra: {},
  };
}

/** Side that is ahead, or null when level. */
export function leaderOf(score: readonly [number, number]): Side | null {
  if (score[0] === score[1]) return null;
  return score[0] > score[1] ? 1 : 2;
}

export function sumSegments(segments: readonly Segment[]): [number, number] {
  return segments.reduce<[number, number]>((acc, s) => [acc[0] + s.score[0], acc[1] + s.score[1]], [0, 0]);
}

export interface SegmentRule {
  /** points needed to win the set/game */
  target: number;
  /** required margin at or beyond the target */
  winBy: number;
  /** hard cap: the first side to reach it wins regardless of margin */
  cap: number | null;
}

/** Winner of a set/game under target / win-by / cap rules, or null while it is still open. */
export function targetWinner(score: readonly [number, number], rule: SegmentRule): Side | null {
  const leader = leaderOf(score);
  if (leader === null) return null;
  const high = Math.max(score[0], score[1]);
  const low = Math.min(score[0], score[1]);
  if (rule.cap !== null && high >= rule.cap) return leader;
  return high >= rule.target && high - low >= rule.winBy ? leader : null;
}

export type SegmentOutcome =
  | { kind: "open" }
  | { kind: "segment_won"; winner: Side }
  | { kind: "match_won"; winner: Side };

/**
 * Best-of-N bookkeeping for set sports. If the current segment has been won it is closed, the
 * primary score (segments won) is bumped and either the match completes or the next segment is
 * opened. Mutates `state`.
 */
export function settleSegment(
  state: MatchState,
  rule: SegmentRule,
  segmentsToWin: number,
  labelFor: (segmentNumber: number) => string,
): SegmentOutcome {
  const segment = state.segments[state.currentSegment];
  const winner = targetWinner(segment.score, rule);
  if (winner === null) return { kind: "open" };
  segment.complete = true;
  segment.winner = winner;
  state.score[sideIndex(winner)] += 1;
  if (state.score[sideIndex(winner)] >= segmentsToWin) {
    state.status = "complete";
    state.winner = winner;
    return { kind: "match_won", winner };
  }
  state.segments.push(newSegment(labelFor(state.segments.length + 1)));
  state.currentSegment = state.segments.length - 1;
  return { kind: "segment_won", winner };
}

/** Service court from the server's own score: even → right, odd → left. */
export const courtForScore = (score: number): "right" | "left" => (score % 2 === 0 ? "right" : "left");

// ---------------------------------------------------------------------------------------------
// Statistics accumulator
// ---------------------------------------------------------------------------------------------

export interface StatBook {
  playerKeys: readonly string[];
  players: Map<string, StatLine>;
  teams: [Record<string, number>, Record<string, number>];
}

const zeroed = (keys: readonly string[]): Record<string, number> =>
  Object.fromEntries(keys.map((k) => [k, 0]));

export function createStatBook(playerKeys: readonly string[], teamKeys: readonly string[]): StatBook {
  return { playerKeys, players: new Map(), teams: [zeroed(teamKeys), zeroed(teamKeys)] };
}

/** No-op when `playerId` is null (team-credited event). A player keeps the side first seen. */
export function addPlayerStat(book: StatBook, side: Side, playerId: string | null, key: string, amount = 1): void {
  if (playerId === null) return;
  let line = book.players.get(playerId);
  if (!line) {
    line = { playerId, side, stats: zeroed(book.playerKeys) };
    book.players.set(playerId, line);
  }
  line.stats[key] = (line.stats[key] ?? 0) + amount;
}

export function addTeamStat(book: StatBook, side: Side, key: string, amount = 1): void {
  const team = book.teams[sideIndex(side)];
  team[key] = (team[key] ?? 0) + amount;
}

/** Credit the team and, when known, the player. */
export function addStat(book: StatBook, side: Side, playerId: string | null, key: string, amount = 1): void {
  addTeamStat(book, side, key, amount);
  addPlayerStat(book, side, playerId, key, amount);
}

export const statLines = (book: StatBook): StatLine[] => [...book.players.values()];

// ---------------------------------------------------------------------------------------------
// Config parsing. Every field recovers to its default on its own, so one bad value never
// discards the rest of an organizer's configuration.
// ---------------------------------------------------------------------------------------------

/** Admin forms tend to submit numbers as strings ("25", select values); accept those too. */
const numeric = (value: unknown): unknown =>
  typeof value === "string" && value.trim() !== "" && Number.isFinite(Number(value)) ? Number(value) : value;
/** As `numeric`, and a cleared input ("") means "none". */
const numericOrNull = (value: unknown): unknown => (value === "" ? null : numeric(value));

export const intField = (fallback: number, min: number, max: number) =>
  z.preprocess(numeric, z.number().int().min(min).max(max)).catch(fallback);

export const nullableIntField = (fallback: number | null, min: number, max: number) =>
  z.preprocess(numericOrNull, z.number().int().min(min).max(max).nullable()).catch(fallback);

export const boolField = (fallback: boolean) => z.boolean().catch(fallback);

export const enumField = <const T extends readonly [string, ...string[]]>(values: T, fallback: T[number]) =>
  z.enum(values).catch(fallback);

/** Best-of counts supported by the set sports. */
export const bestOfField = (fallback: 1 | 3 | 5) =>
  z.preprocess(numeric, z.union([z.literal(1), z.literal(3), z.literal(5)])).catch(fallback);

export const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** Never throws: non-object input is treated as `{}` so every field falls back to its default. */
export function parseConfigWith<T>(schema: z.ZodType<T>, raw: unknown): T {
  const result = schema.safeParse(isRecord(raw) ? raw : {});
  return result.success ? result.data : schema.parse({});
}

export function payloadString(payload: Record<string, unknown> | null | undefined, key: string): string | null {
  const value = payload?.[key];
  return typeof value === "string" && value.length > 0 ? value : null;
}

export const majority = (bestOf: number): number => Math.floor(bestOf / 2) + 1;
