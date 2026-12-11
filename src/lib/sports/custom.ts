/**
 * Organizer-defined sport. Nothing here assumes any particular game: the organizer picks the
 * structure (one segment, fixed periods, or best-of sets), the scoring unit and the stats.
 */
import { z } from "zod";
import type { EventTypeDef, MatchState, ScoringEvent, Side, SportModule, StatColumn } from "./types";
import {
  type EventInput,
  type SegmentRule,
  type StatBook,
  activeEvents,
  addStat,
  boolField,
  createStatBook,
  emptyState,
  enumField,
  intField,
  isRecord,
  isSide,
  leaderOf,
  majority,
  newSegment,
  nullableIntField,
  parseConfigWith,
  payloadString,
  sideIndex,
  statLines,
  sumSegments,
  targetWinner,
} from "./shared";

export interface CustomStatCategory {
  key: string;
  label: string;
  abbr: string;
}

export interface CustomConfig {
  sportName: string;
  /** what one unit of score is called: "point", "goal", "run"… */
  scoringUnit: string;
  structure: "single" | "periods" | "sets";
  /** number of periods, or best-of count for sets (always 1 for "single") */
  segments: number;
  segmentLabel: string;
  /** sets: points to win a set. single/periods: optional total that ends the match. */
  targetScore: number | null;
  /** margin required when winning by reaching `targetScore` */
  winBy: number;
  allowDraw: boolean;
  /** quick-add button values in the scoring console */
  scoreValues: number[];
  statCategories: CustomStatCategory[];
  forfeitScore: number;
}

/** Reserved for the score itself; organizer categories may not reuse it. */
const SCORE_STAT_KEY = "pts";
const DEFAULT_SET_TARGET = 21;
const DEFAULT_SEGMENTS = { single: 1, periods: 2, sets: 3 } as const;
const DEFAULT_SEGMENT_LABEL = { single: "Match", periods: "Period", sets: "Set" } as const;

const textField = (fallback: string, max: number) => z.string().trim().min(1).max(max).catch(fallback);

const rawSchema = z.object({
  sportName: textField("Custom sport", 60),
  scoringUnit: textField("point", 30),
  structure: enumField(["single", "periods", "sets"], "periods"),
  segments: nullableIntField(null, 1, 99),
  segmentLabel: z.string().trim().min(1).max(30).nullable().catch(null),
  targetScore: nullableIntField(null, 1, 100000),
  winBy: intField(1, 1, 99),
  allowDraw: boolField(true),
  scoreValues: z.array(z.unknown()).catch([]),
  statCategories: z.array(z.unknown()).catch([]),
  forfeitScore: intField(1, 0, 100000),
});

/** Keeps the well-formed categories; label/abbr fall back to the key. */
function cleanCategories(raw: unknown[]): CustomStatCategory[] {
  const seen = new Set<string>([SCORE_STAT_KEY]);
  const categories: CustomStatCategory[] = [];
  for (const item of raw) {
    if (!isRecord(item)) continue;
    const key = payloadString(item, "key")?.trim();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    const label = payloadString(item, "label")?.trim() || key;
    const abbr = payloadString(item, "abbr")?.trim() || label.slice(0, 3).toUpperCase();
    categories.push({ key, label, abbr });
  }
  return categories;
}

function cleanScoreValues(raw: unknown[]): number[] {
  const values = raw.filter((v): v is number => typeof v === "number" && Number.isFinite(v) && v !== 0);
  const unique = [...new Set(values)].slice(0, 12);
  return unique.length > 0 ? unique : [1];
}

function parseConfig(raw: unknown): CustomConfig {
  const base = parseConfigWith(rawSchema, raw);
  const { structure } = base;
  return {
    sportName: base.sportName,
    scoringUnit: base.scoringUnit,
    structure,
    // Default: 2 periods; a best-of needs an odd default, so sets default to best of 3.
    segments: structure === "single" ? 1 : (base.segments ?? DEFAULT_SEGMENTS[structure]),
    segmentLabel: base.segmentLabel ?? DEFAULT_SEGMENT_LABEL[structure],
    // Sets cannot end without a target.
    targetScore: base.targetScore ?? (structure === "sets" ? DEFAULT_SET_TARGET : null),
    winBy: base.winBy,
    allowDraw: base.allowDraw,
    scoreValues: cleanScoreValues(base.scoreValues),
    statCategories: cleanCategories(base.statCategories),
    forfeitScore: base.forfeitScore,
  };
}

/** True when the primary score counts sets won and raw points are the secondary score. */
export const customHasSecondary = (config: CustomConfig): boolean => config.structure === "sets";

export type CustomExtra = {
  structure: CustomConfig["structure"];
  /** Sets needed to win (sets structure only). */
  setsToWin: number | null;
};

export const customExtra = (state: MatchState): CustomExtra => state.extra as CustomExtra;

const setsToWin = (config: CustomConfig): number => majority(config.segments);
const segmentLabel = (config: CustomConfig, n: number): string =>
  config.structure === "single" ? config.segmentLabel : `${config.segmentLabel} ${n}`;
const setRule = (config: CustomConfig): SegmentRule => ({
  target: config.targetScore ?? DEFAULT_SET_TARGET,
  winBy: config.winBy,
  cap: null,
});

const capitalize = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);
const pluralize = (word: string): string => (/(s|x|z|ch|sh)$/i.test(word) ? `${word}es` : `${word}s`);

function scoreColumn(config: CustomConfig): StatColumn {
  const unit = config.scoringUnit;
  const abbr = unit.toLowerCase() === "point" ? "PTS" : unit.replace(/\s+/g, "").slice(0, 3).toUpperCase();
  return { key: SCORE_STAT_KEY, label: capitalize(pluralize(unit)), abbr };
}

const statColumns = (config: CustomConfig): StatColumn[] => [scoreColumn(config), ...config.statCategories];
const statKeys = (config: CustomConfig): string[] => statColumns(config).map((c) => c.key);

function eventTypes(config: CustomConfig): EventTypeDef[] {
  const unit = capitalize(config.scoringUnit);
  const types: EventTypeDef[] = [
    { type: "score", label: unit, abbr: scoreColumn(config).abbr, scope: "player", scores: true, group: "scoring" },
  ];
  if (config.statCategories.length > 0) {
    types.push({ type: "stat", label: "Stat", abbr: "STAT", scope: "player", scores: false, group: "stat" });
  }
  if (config.structure === "periods") {
    const label = `End ${config.segmentLabel.toLowerCase()}`;
    types.push({ type: "segment_end", label, abbr: "END", scope: "match", scores: false, group: "flow" });
  }
  if (config.structure !== "sets") {
    types.push({ type: "match_end", label: "End match", abbr: "FINAL", scope: "match", scores: false, group: "flow" });
  }
  return types;
}

function initialExtra(config: CustomConfig): CustomExtra {
  return { structure: config.structure, setsToWin: config.structure === "sets" ? setsToWin(config) : null };
}

function initialState(config: CustomConfig): MatchState {
  // Periods are all known up front; sets are opened one at a time as the match unfolds.
  const count = config.structure === "periods" ? config.segments : 1;
  const segments = Array.from({ length: count }, (_, i) => newSegment(segmentLabel(config, i + 1)));
  return { ...emptyState(segments), extra: initialExtra(config) };
}

interface Run {
  state: MatchState;
  book: StatBook;
}

const scoreValue = (value: number | null): number => (value === null ? 1 : value);
const isUsableValue = (value: number): boolean => Number.isFinite(value) && value !== 0;
const matchTotals = (state: MatchState): [number, number] => sumSegments(state.segments);

function completeMatch(state: MatchState, winner: Side | null): void {
  const segment = state.segments[state.currentSegment];
  if (!segment.complete) {
    segment.complete = true;
    segment.winner = leaderOf(segment.score);
  }
  state.status = "complete";
  state.winner = winner;
  state.isDraw = winner === null;
}

/** Sets structure: close the set if won, then finish the match or open the next set. */
function settleSet(config: CustomConfig, state: MatchState): void {
  const segment = state.segments[state.currentSegment];
  const winner = targetWinner(segment.score, setRule(config));
  if (winner === null) return;
  segment.complete = true;
  segment.winner = winner;
  state.score[sideIndex(winner)] += 1;
  if (state.score[sideIndex(winner)] >= setsToWin(config)) return completeMatch(state, winner);
  // An even "best of" can run out of sets level (e.g. 1-1 in a two-set match): that is a draw
  // when draws are allowed, otherwise a deciding set is added.
  const outOfSets = state.segments.length >= config.segments;
  if (outOfSets && state.score[0] === state.score[1] && config.allowDraw) return completeMatch(state, null);
  state.segments.push(newSegment(segmentLabel(config, state.segments.length + 1)));
  state.currentSegment = state.segments.length - 1;
}

function applyScore(config: CustomConfig, run: Run, side: Side, event: ScoringEvent): void {
  const { state, book } = run;
  const segment = state.segments[state.currentSegment];
  const value = scoreValue(event.value);
  // A closed final segment means the match is waiting for `match_end`.
  if (segment.complete || !isUsableValue(value)) return;
  const i = sideIndex(side);
  // Negative values are corrections; they can never take a segment below zero.
  const applied = Math.max(value, -segment.score[i]);
  if (applied === 0) return;
  segment.score[i] += applied;
  addStat(book, side, event.playerId, SCORE_STAT_KEY, applied);
  state.status = "in_progress";

  if (config.structure === "sets") return settleSet(config, state);
  if (config.targetScore === null) return;
  // Optional race-to-target for single/periods structures, on the match total.
  const winner = targetWinner(matchTotals(state), { target: config.targetScore, winBy: config.winBy, cap: null });
  if (winner !== null) completeMatch(state, winner);
}

function endSegment(config: CustomConfig, state: MatchState): void {
  if (config.structure !== "periods") return; // sets close themselves; "single" has no breaks
  const segment = state.segments[state.currentSegment];
  if (segment.complete) return;
  state.status = "in_progress";
  segment.complete = true;
  segment.winner = leaderOf(segment.score);
  if (state.currentSegment === state.segments.length - 1) {
    const tied = leaderOf(matchTotals(state)) === null;
    // Decided (or a permitted draw): wait for `match_end`. Otherwise play an extra segment.
    if (!tied || config.allowDraw) return;
    state.segments.push(newSegment(`Extra ${state.segments.length - config.segments + 1}`));
  }
  state.currentSegment += 1;
}

function endMatch(config: CustomConfig, state: MatchState): void {
  if (config.structure === "sets") return; // sets matches complete themselves
  const winner = leaderOf(matchTotals(state));
  if (winner === null && !config.allowDraw) return;
  completeMatch(state, winner);
}

function applyEvent(config: CustomConfig, run: Run, event: ScoringEvent): void {
  const { state, book } = run;
  const side = isSide(event.side) ? event.side : null;
  if (event.type === "stat") {
    // Stats stay editable after the final whistle.
    const key = payloadString(event.payload, "key");
    const value = scoreValue(event.value);
    if (side === null || key === null || !Number.isFinite(value)) return;
    if (!config.statCategories.some((c) => c.key === key)) return;
    addStat(book, side, event.playerId, key, value);
    if (state.status === "not_started") state.status = "in_progress";
    return;
  }
  if (state.status === "complete") return;
  if (event.type === "score" && side !== null) applyScore(config, run, side, event);
  else if (event.type === "segment_end") endSegment(config, state);
  else if (event.type === "match_end") endMatch(config, state);
}

function replay(config: CustomConfig, events: ScoringEvent[]): Run {
  const run: Run = { state: initialState(config), book: createStatBook(statKeys(config), statKeys(config)) };
  for (const event of activeEvents(events)) applyEvent(config, run, event);
  const totals = matchTotals(run.state);
  run.state.totals = totals;
  if (config.structure !== "sets") run.state.score = [totals[0], totals[1]];
  return run;
}

function validateScore(state: MatchState, side: Side, event: EventInput): string | null {
  const value = scoreValue(event.value);
  if (!isUsableValue(value)) return "Score value must be a non-zero number";
  const segment = state.segments[state.currentSegment];
  if (segment.complete) return "The last segment has ended — end the match or undo the segment end";
  if (segment.score[sideIndex(side)] + value < 0) return "A correction cannot take the score below zero";
  return null;
}

function validateEvent(config: CustomConfig, state: MatchState, event: EventInput): string | null {
  const side = isSide(event.side) ? event.side : null;
  switch (event.type) {
    case "stat": {
      if (side === null) return "This event needs a side";
      const key = payloadString(event.payload, "key");
      if (key === null || !config.statCategories.some((c) => c.key === key)) return "Unknown stat category";
      return Number.isFinite(scoreValue(event.value)) ? null : "Stat value must be a number";
    }
    case "score":
      if (state.status === "complete") return "The match is already complete";
      return side === null ? "This event needs a side" : validateScore(state, side, event);
    case "segment_end":
      if (state.status === "complete") return "The match is already complete";
      if (config.structure === "sets") return "Sets end automatically";
      if (config.structure === "single") return "This sport has no segments to end";
      return state.segments[state.currentSegment].complete ? "The segment has already ended" : null;
    case "match_end":
      if (state.status === "complete") return "The match is already complete";
      if (config.structure === "sets") return "The match ends automatically when the sets are won";
      return leaderOf(sumSegments(state.segments)) === null && !config.allowDraw
        ? "The match is tied and draws are not allowed"
        : null;
    default:
      return `Unknown event "${event.type}"`;
  }
}

function forfeitScore(config: CustomConfig): { score: [number, number]; points?: [number, number] } {
  if (config.structure !== "sets") return { score: [config.forfeitScore, 0] };
  const sets = setsToWin(config);
  return { score: [sets, 0], points: [sets * setRule(config).target, 0] };
}

export const custom: SportModule<CustomConfig> = {
  key: "custom",
  name: "Custom sport",
  scoreLabel: "PTS",
  // Depends on the config; use `customHasSecondary(config)` / `resultFromState` instead.
  hasSecondaryScore: false,
  defaultConfig: parseConfig({}),
  parseConfig,
  eventTypes,
  initialState,
  reduce: (config, events) => replay(config, events).state,
  validateEvent,
  playerStats: (config, events) => statLines(replay(config, events).book),
  teamStats: (config, events) => replay(config, events).book.teams,
  statColumns,
  leaderboardStats: statColumns,
  forfeitScore,
};
