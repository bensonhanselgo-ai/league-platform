import { z } from "zod";
import type { EventTypeDef, MatchState, ScoringEvent, Side, SportModule, StatColumn } from "./types";
import {
  type EventInput,
  type StatBook,
  activeEvents,
  addStat,
  addTeamStat,
  boolField,
  createStatBook,
  emptyState,
  intField,
  isSide,
  leaderOf,
  newSegment,
  parseConfigWith,
  payloadString,
  sideIndex,
  statLines,
  sumSegments,
} from "./shared";

const configSchema = z.object({
  /** regulation periods (4 quarters, or 2 halves) */
  periods: intField(4, 1, 12),
  periodMinutes: intField(10, 1, 120),
  overtimeMinutes: intField(5, 1, 60),
  /** personal fouls to foul out */
  foulLimit: intField(5, 1, 20),
  /** team fouls in a period at which the opponent is in the bonus */
  teamFoulBonus: intField(5, 1, 20),
  timeoutsPerGame: intField(5, 0, 50),
  allowDraw: boolField(false),
  forfeitScore: intField(20, 0, 999),
});

export type BasketballConfig = z.infer<typeof configSchema>;

export type BasketballClock = { running: boolean; seconds: number; at: string | null };

export type BasketballExtra = {
  /** Team fouls in the CURRENT period (overtime continues the last regulation period's count). */
  teamFouls: [number, number];
  timeoutsUsed: [number, number];
  /** `seconds` = seconds remaining as of `at`; while `running` the UI counts down from there. */
  clock: BasketballClock;
  /** Personal fouls per player (count towards `foulLimit`). */
  playerFouls: Record<string, number>;
  /** Technical fouls per player; tracked apart, they do not count towards fouling out. */
  technicalFouls: Record<string, number>;
  onCourt: [string[], string[]];
};

/** Typed view of `state.extra` for a basketball match state. */
export const basketballExtra = (state: MatchState): BasketballExtra => state.extra as BasketballExtra;

const POINTS: Readonly<Record<string, number>> = { fg2_made: 2, fg3_made: 3, ft_made: 1 };

/**
 * Box score effect of each player event. Field goal attempts/makes include three-pointers and
 * `reb` is always oreb + dreb, because both are incremented together here.
 */
const STAT_EFFECTS: Readonly<Record<string, readonly (readonly [string, number])[]>> = {
  fg2_made: [["pts", 2], ["fgm", 1], ["fga", 1]],
  fg3_made: [["pts", 3], ["fgm", 1], ["fga", 1], ["fg3m", 1], ["fg3a", 1]],
  ft_made: [["pts", 1], ["ftm", 1], ["fta", 1]],
  fg2_miss: [["fga", 1]],
  fg3_miss: [["fga", 1], ["fg3a", 1]],
  ft_miss: [["fta", 1]],
  reb_off: [["oreb", 1], ["reb", 1]],
  reb_def: [["dreb", 1], ["reb", 1]],
  assist: [["ast", 1]],
  steal: [["stl", 1]],
  block: [["blk", 1]],
  turnover: [["tov", 1]],
};

const STAT_COLUMNS: StatColumn[] = [
  { key: "pts", label: "Points", abbr: "PTS" },
  { key: "fgm", label: "Field goals made", abbr: "FGM" },
  { key: "fga", label: "Field goals attempted", abbr: "FGA" },
  { key: "fg3m", label: "Three-pointers made", abbr: "3PM" },
  { key: "fg3a", label: "Three-pointers attempted", abbr: "3PA" },
  { key: "ftm", label: "Free throws made", abbr: "FTM" },
  { key: "fta", label: "Free throws attempted", abbr: "FTA" },
  { key: "oreb", label: "Offensive rebounds", abbr: "OREB" },
  { key: "dreb", label: "Defensive rebounds", abbr: "DREB" },
  { key: "reb", label: "Rebounds", abbr: "REB" },
  { key: "ast", label: "Assists", abbr: "AST" },
  { key: "stl", label: "Steals", abbr: "STL" },
  { key: "blk", label: "Blocks", abbr: "BLK" },
  { key: "tov", label: "Turnovers", abbr: "TO" },
  { key: "pf", label: "Personal fouls", abbr: "PF" },
];
const PLAYER_KEYS = STAT_COLUMNS.map((c) => c.key);
const TEAM_KEYS = [...PLAYER_KEYS, "tf", "timeouts"];
const LEADERBOARD_KEYS = ["pts", "reb", "ast", "stl", "blk", "fg3m"];

const EVENT_TYPES: EventTypeDef[] = [
  { type: "fg2_made", label: "2-pointer made", abbr: "+2", scope: "player", scores: true, group: "scoring" },
  { type: "fg3_made", label: "3-pointer made", abbr: "+3", scope: "player", scores: true, group: "scoring" },
  { type: "ft_made", label: "Free throw made", abbr: "+1", scope: "player", scores: true, group: "scoring" },
  { type: "fg2_miss", label: "2-pointer missed", abbr: "2PA", scope: "player", scores: false, group: "stat" },
  { type: "fg3_miss", label: "3-pointer missed", abbr: "3PA", scope: "player", scores: false, group: "stat" },
  { type: "ft_miss", label: "Free throw missed", abbr: "FTA", scope: "player", scores: false, group: "stat" },
  { type: "reb_off", label: "Offensive rebound", abbr: "OREB", scope: "player", scores: false, group: "stat" },
  { type: "reb_def", label: "Defensive rebound", abbr: "DREB", scope: "player", scores: false, group: "stat" },
  { type: "assist", label: "Assist", abbr: "AST", scope: "player", scores: false, group: "stat" },
  { type: "steal", label: "Steal", abbr: "STL", scope: "player", scores: false, group: "stat" },
  { type: "block", label: "Block", abbr: "BLK", scope: "player", scores: false, group: "stat" },
  { type: "turnover", label: "Turnover", abbr: "TO", scope: "player", scores: false, group: "stat" },
  { type: "foul", label: "Foul", abbr: "PF", scope: "player", scores: false, group: "stat" },
  { type: "timeout", label: "Timeout", abbr: "T/O", scope: "team", scores: false, group: "flow" },
  { type: "sub", label: "Substitution", abbr: "SUB", scope: "team", scores: false, group: "flow" },
  { type: "lineup", label: "Set lineup", abbr: "LU", scope: "team", scores: false, group: "flow" },
  { type: "period_start", label: "Start period", abbr: "START", scope: "match", scores: false, group: "flow" },
  { type: "period_end", label: "End period", abbr: "END", scope: "match", scores: false, group: "flow" },
  { type: "clock", label: "Clock", abbr: "CLK", scope: "match", scores: false, group: "flow" },
  { type: "game_end", label: "End game", abbr: "FINAL", scope: "match", scores: false, group: "flow" },
];
const KNOWN_TYPES = new Set(EVENT_TYPES.map((d) => d.type));
/** Stat-only events may still be recorded after the final buzzer (box score corrections). */
const STAT_ONLY_TYPES = new Set(EVENT_TYPES.filter((d) => d.group === "stat").map((d) => d.type));
/** Bench management does not start the game. */
const PREGAME_TYPES = new Set(["lineup", "sub"]);
const NEEDS_SIDE = new Set(EVENT_TYPES.filter((d) => d.scope !== "match").map((d) => d.type));

const regulationLabel = (config: BasketballConfig, n: number): string => `${config.periods === 2 ? "H" : "Q"}${n}`;
const isOvertime = (config: BasketballConfig, segmentIndex: number): boolean => segmentIndex >= config.periods;
const periodSeconds = (config: BasketballConfig, segmentIndex: number): number =>
  (isOvertime(config, segmentIndex) ? config.overtimeMinutes : config.periodMinutes) * 60;

const foulKind = (payload: Record<string, unknown>): "personal" | "technical" =>
  payload?.kind === "technical" ? "technical" : "personal";

function stringList(value: unknown): string[] | null {
  return Array.isArray(value) && value.every((v) => typeof v === "string") ? [...new Set(value as string[])] : null;
}

function initialExtra(config: BasketballConfig): BasketballExtra {
  return {
    teamFouls: [0, 0],
    timeoutsUsed: [0, 0],
    clock: { running: false, seconds: periodSeconds(config, 0), at: null },
    playerFouls: {},
    technicalFouls: {},
    onCourt: [[], []],
  };
}

function initialState(config: BasketballConfig): MatchState {
  const segments = Array.from({ length: config.periods }, (_, i) => newSegment(regulationLabel(config, i + 1)));
  return { ...emptyState(segments), extra: initialExtra(config) };
}

interface Run {
  state: MatchState;
  extra: BasketballExtra;
  book: StatBook;
}

function applyClock(extra: BasketballExtra, event: ScoringEvent): void {
  const running = event.payload?.running === true;
  const at = payloadString(event.payload, "at");
  let seconds = extra.clock.seconds;
  if (event.clockSeconds !== null && Number.isFinite(event.clockSeconds)) {
    seconds = Math.max(0, event.clockSeconds);
  } else if (extra.clock.running && extra.clock.at !== null && at !== null) {
    // No explicit reading: derive it from the wall-clock time elapsed since the clock started.
    const elapsed = (Date.parse(at) - Date.parse(extra.clock.at)) / 1000;
    if (Number.isFinite(elapsed) && elapsed > 0) seconds = Math.max(0, Math.round(seconds - elapsed));
  }
  extra.clock = { running, seconds, at };
}

function endPeriod(config: BasketballConfig, run: Run): void {
  const { state, extra } = run;
  const segment = state.segments[state.currentSegment];
  if (segment.complete) return;
  segment.complete = true;
  segment.winner = leaderOf(segment.score);
  extra.clock = { running: false, seconds: 0, at: null };

  const isLastSegment = state.currentSegment === state.segments.length - 1;
  if (isLastSegment) {
    const tied = leaderOf(sumSegments(state.segments)) === null;
    // Decided (or a permitted draw): stay on the finished period and wait for `game_end`.
    if (!tied || config.allowDraw) return;
    state.segments.push(newSegment(`OT${state.segments.length - config.periods + 1}`));
  }
  state.currentSegment += 1;
  extra.clock.seconds = periodSeconds(config, state.currentSegment);
  // Team fouls reset every period, except that overtime is an extension of the last regulation
  // period: fouls (and the bonus) carry over into every OT.
  if (!isOvertime(config, state.currentSegment)) extra.teamFouls = [0, 0];
}

function endGame(config: BasketballConfig, run: Run): void {
  const { state, extra } = run;
  const winner = leaderOf(sumSegments(state.segments));
  if (winner === null && !config.allowDraw) return; // must play overtime first
  const segment = state.segments[state.currentSegment];
  if (!segment.complete) {
    segment.complete = true;
    segment.winner = leaderOf(segment.score);
  }
  state.status = "complete";
  state.winner = winner;
  state.isDraw = winner === null;
  extra.clock = { ...extra.clock, running: false };
}

function applySub(extra: BasketballExtra, side: Side, payload: Record<string, unknown>): void {
  const inId = payloadString(payload, "inPlayerId");
  const outId = payloadString(payload, "outPlayerId");
  if (inId === null || outId === null) return;
  const i = sideIndex(side);
  const remaining = extra.onCourt[i].filter((id) => id !== outId && id !== inId);
  extra.onCourt[i] = [...remaining, inId];
}

function applyEvent(config: BasketballConfig, run: Run, event: ScoringEvent): void {
  const { state, extra, book } = run;
  if (!KNOWN_TYPES.has(event.type)) return;
  if (state.status === "complete" && !STAT_ONLY_TYPES.has(event.type)) return;
  const side = isSide(event.side) ? event.side : null;
  if (NEEDS_SIDE.has(event.type) && side === null) return;

  const points = POINTS[event.type];
  if (points !== undefined) {
    const segment = state.segments[state.currentSegment];
    // Final period already closed and the game is waiting for `game_end`: nowhere to score.
    if (segment.complete || side === null) return;
    segment.score[sideIndex(side)] += points;
  }
  if (state.status === "not_started" && !PREGAME_TYPES.has(event.type)) state.status = "in_progress";

  const effects = STAT_EFFECTS[event.type];
  if (effects && side !== null) {
    for (const [key, amount] of effects) addStat(book, side, event.playerId, key, amount);
    return;
  }

  switch (event.type) {
    case "foul": {
      if (side === null) return;
      if (foulKind(event.payload) === "technical") {
        addTeamStat(book, side, "tf");
        if (event.playerId !== null) {
          extra.technicalFouls[event.playerId] = (extra.technicalFouls[event.playerId] ?? 0) + 1;
        }
        return;
      }
      addStat(book, side, event.playerId, "pf");
      extra.teamFouls[sideIndex(side)] += 1;
      if (event.playerId !== null) extra.playerFouls[event.playerId] = (extra.playerFouls[event.playerId] ?? 0) + 1;
      return;
    }
    case "timeout":
      if (side === null) return;
      extra.timeoutsUsed[sideIndex(side)] += 1;
      addTeamStat(book, side, "timeouts");
      return;
    case "sub":
      if (side !== null) applySub(extra, side, event.payload);
      return;
    case "lineup": {
      const ids = stringList(event.payload?.playerIds);
      if (side !== null && ids !== null) extra.onCourt[sideIndex(side)] = ids;
      return;
    }
    case "period_start":
      if (event.clockSeconds !== null && Number.isFinite(event.clockSeconds)) {
        extra.clock = { ...extra.clock, seconds: Math.max(0, event.clockSeconds) };
      }
      return;
    case "period_end":
      endPeriod(config, run);
      return;
    case "clock":
      applyClock(extra, event);
      return;
    case "game_end":
      endGame(config, run);
      return;
  }
}

function replay(config: BasketballConfig, events: ScoringEvent[]): Run {
  const run: Run = {
    state: initialState(config),
    extra: initialExtra(config),
    book: createStatBook(PLAYER_KEYS, TEAM_KEYS),
  };
  for (const event of activeEvents(events)) applyEvent(config, run, event);
  const totals = sumSegments(run.state.segments);
  run.state.score = totals;
  run.state.totals = [totals[0], totals[1]];
  run.state.extra = run.extra;
  return run;
}

function validateSub(config: BasketballConfig, extra: BasketballExtra, side: Side, event: EventInput): string | null {
  const inId = payloadString(event.payload, "inPlayerId");
  const outId = payloadString(event.payload, "outPlayerId");
  if (inId === null || outId === null) return "A substitution needs both an incoming and an outgoing player";
  if (inId === outId) return "A player cannot be substituted for themselves";
  if ((extra.playerFouls[inId] ?? 0) >= config.foulLimit) return "The incoming player has fouled out";
  const onCourt = extra.onCourt[sideIndex(side)];
  // Only enforceable once a lineup is being tracked for this side.
  if (onCourt.length > 0) {
    if (!onCourt.includes(outId)) return "The outgoing player is not on the court";
    if (onCourt.includes(inId)) return "The incoming player is already on the court";
  }
  return null;
}

function validateEvent(config: BasketballConfig, state: MatchState, event: EventInput): string | null {
  if (!KNOWN_TYPES.has(event.type)) return `Unknown basketball event "${event.type}"`;
  if (state.status === "complete" && !STAT_ONLY_TYPES.has(event.type)) return "The game is already complete";
  const side = isSide(event.side) ? event.side : null;
  if (NEEDS_SIDE.has(event.type) && side === null) return "This event needs a team";
  const extra = basketballExtra(state);
  const current = state.segments[state.currentSegment];
  const tied = leaderOf(sumSegments(state.segments)) === null;

  if (event.type in POINTS && current.complete) {
    return "The final period has ended — end the game or undo the period end";
  }
  switch (event.type) {
    case "foul": {
      const kind = event.payload?.kind;
      if (kind !== undefined && kind !== "personal" && kind !== "technical") return "Unknown foul kind";
      return null;
    }
    case "timeout":
      return side !== null && extra.timeoutsUsed[sideIndex(side)] >= config.timeoutsPerGame
        ? "No timeouts remaining"
        : null;
    case "sub":
      return side === null ? null : validateSub(config, extra, side, event);
    case "lineup":
      return stringList(event.payload?.playerIds) === null ? "A lineup needs a list of player ids" : null;
    case "period_start":
      return current.complete ? "All periods have been played" : null;
    case "period_end":
      return current.complete ? "The period has already ended" : null;
    case "clock":
      return typeof event.payload?.running === "boolean" ? null : "A clock event needs payload.running";
    case "game_end":
      return tied && !config.allowDraw ? "The game is tied — play overtime before ending it" : null;
    default:
      return null;
  }
}

export const basketball: SportModule<BasketballConfig> = {
  key: "basketball",
  name: "Basketball",
  scoreLabel: "PTS",
  hasSecondaryScore: false,
  defaultConfig: configSchema.parse({}),
  parseConfig: (raw) => parseConfigWith(configSchema, raw),
  eventTypes: () => EVENT_TYPES,
  initialState,
  reduce: (config, events) => replay(config, events).state,
  validateEvent,
  playerStats: (config, events) => statLines(replay(config, events).book),
  teamStats: (config, events) => replay(config, events).book.teams,
  statColumns: () => STAT_COLUMNS,
  leaderboardStats: () => LEADERBOARD_KEYS.flatMap((key) => STAT_COLUMNS.filter((c) => c.key === key)),
  forfeitScore: (config) => ({ score: [config.forfeitScore, 0] }),
};
