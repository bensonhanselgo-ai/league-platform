import { z } from "zod";
import type { EventTypeDef, MatchState, ScoringEvent, ServerState, Side, SportModule, StatColumn } from "./types";
import {
  type EventInput,
  type SegmentRule,
  type StatBook,
  activeEvents,
  addPlayerStat,
  addTeamStat,
  bestOfField,
  courtForScore,
  createStatBook,
  emptyState,
  enumField,
  intField,
  isSide,
  majority,
  newSegment,
  nullableIntField,
  parseConfigWith,
  settleSegment,
  sideIndex,
  statLines,
  sumSegments,
} from "./shared";

const configSchema = z.object({
  bestOf: bestOfField(3),
  gamePoints: intField(21, 1, 99),
  winBy: intField(2, 1, 10),
  /** 29-all → the 30th point wins */
  pointCap: nullableIntField(30, 1, 999),
  format: enumField(["singles", "doubles", "mixed_doubles"], "singles"),
});

export type BadmintonConfig = z.infer<typeof configSchema>;

export type BadmintonExtra = {
  /** Consecutive rallies won by one side in the current game. */
  currentRun: { side: Side | null; length: number };
  /** Longest such run per side over the match. */
  longestRun: [number, number];
};

export const badmintonExtra = (state: MatchState): BadmintonExtra => state.extra as BadmintonExtra;

const RALLY_KINDS = ["smash", "drop", "clear", "net", "serve", "opponent_error", "other"] as const;
/** Kinds where the point was won outright by the player's own shot. */
const WINNER_KINDS = new Set(["smash", "drop", "clear", "net", "serve"]);

const STAT_COLUMNS: StatColumn[] = [
  { key: "points_won", label: "Points won", abbr: "PTS" },
  { key: "service_points", label: "Points won on serve", abbr: "SP" },
  { key: "winners", label: "Winners", abbr: "W" },
];
const PLAYER_KEYS = STAT_COLUMNS.map((c) => c.key);
const TEAM_KEYS = ["points", "service_points", "longest_run"];

const EVENT_TYPES: EventTypeDef[] = [
  { type: "rally", label: "Rally won", abbr: "+1", scope: "player", scores: true, group: "scoring" },
  { type: "set_server", label: "Set server", abbr: "SRV", scope: "player", scores: false, group: "flow" },
];
const KNOWN_TYPES = new Set(EVENT_TYPES.map((d) => d.type));

const gamesToWin = (config: BadmintonConfig): number => majority(config.bestOf);
const gameLabel = (n: number): string => `Game ${n}`;
const gameRule = (config: BadmintonConfig): SegmentRule => ({
  target: config.gamePoints,
  winBy: config.winBy,
  cap: config.pointCap,
});

const initialExtra = (): BadmintonExtra => ({ currentRun: { side: null, length: 0 }, longestRun: [0, 0] });

function initialState(): MatchState {
  return { ...emptyState([newSegment(gameLabel(1))]), extra: initialExtra() };
}

interface Run {
  state: MatchState;
  extra: BadmintonExtra;
  book: StatBook;
  /** Singles only: the one player of each side, learned from any event that names them. */
  knownPlayer: [string | null, string | null];
}

/** Server standing in the court dictated by their own score in the current game. */
function serverFor(run: Run, side: Side, playerId: string | null): ServerState {
  const score = run.state.segments[run.state.currentSegment].score[sideIndex(side)];
  return {
    side,
    playerId: playerId ?? run.knownPlayer[sideIndex(side)],
    serverNumber: null,
    position: courtForScore(score),
  };
}

function extendRun(extra: BadmintonExtra, winner: Side): void {
  const length = extra.currentRun.side === winner ? extra.currentRun.length + 1 : 1;
  extra.currentRun = { side: winner, length };
  const i = sideIndex(winner);
  extra.longestRun[i] = Math.max(extra.longestRun[i], length);
}

function applyRally(config: BadmintonConfig, run: Run, winner: Side, event: ScoringEvent): void {
  const { state, extra, book } = run;
  const previous = state.server;
  state.status = "in_progress";
  state.segments[state.currentSegment].score[sideIndex(winner)] += 1;
  addTeamStat(book, winner, "points");
  addPlayerStat(book, winner, event.playerId, "points_won");
  // Unknown server (no `set_server` yet) → the first rally cannot be attributed to a serve.
  if (previous?.side === winner) {
    addTeamStat(book, winner, "service_points");
    addPlayerStat(book, winner, event.playerId, "service_points");
  }
  if (WINNER_KINDS.has(String(event.payload?.kind))) addPlayerStat(book, winner, event.playerId, "winners");
  extendRun(extra, winner);

  const outcome = settleSegment(state, gameRule(config), gamesToWin(config), gameLabel);
  if (outcome.kind === "segment_won") extra.currentRun = { side: null, length: 0 };
  // Rally winner serves (and the winner of a game serves first in the next, from the right at
  // 0). The same player keeps serving while their side keeps winning; after a service change in
  // doubles the new server depends on court positions we do not track, so it is left unknown.
  state.server = serverFor(run, winner, previous?.side === winner ? previous.playerId : null);
}

function applyEvent(config: BadmintonConfig, run: Run, event: ScoringEvent): void {
  const { state } = run;
  if (!KNOWN_TYPES.has(event.type) || !isSide(event.side) || state.status === "complete") return;
  if (config.format === "singles" && event.playerId !== null) run.knownPlayer[sideIndex(event.side)] = event.playerId;
  if (event.type === "rally") applyRally(config, run, event.side, event);
  else state.server = serverFor(run, event.side, event.playerId);
  // Singles: fill in the server's identity as soon as it is learned.
  if (state.server && state.server.playerId === null) {
    state.server = { ...state.server, playerId: run.knownPlayer[sideIndex(state.server.side)] };
  }
}

function replay(config: BadmintonConfig, events: ScoringEvent[]): Run {
  const run: Run = {
    state: initialState(),
    extra: initialExtra(),
    book: createStatBook(PLAYER_KEYS, TEAM_KEYS),
    knownPlayer: [null, null],
  };
  for (const event of activeEvents(events)) applyEvent(config, run, event);
  run.state.totals = sumSegments(run.state.segments);
  run.state.extra = run.extra;
  run.book.teams[0].longest_run = run.extra.longestRun[0];
  run.book.teams[1].longest_run = run.extra.longestRun[1];
  return run;
}

function validateEvent(_config: BadmintonConfig, state: MatchState, event: EventInput): string | null {
  if (!KNOWN_TYPES.has(event.type)) return `Unknown badminton event "${event.type}"`;
  if (state.status === "complete") return "The match is already complete";
  if (!isSide(event.side)) return "This event needs a side";
  if (event.type === "rally") {
    const kind = event.payload?.kind;
    if (kind !== undefined && !RALLY_KINDS.some((k) => k === kind)) return "Unknown rally kind";
    if (kind === "serve" && state.server !== null && state.server.side !== event.side) {
      return "Only the serving side can win a rally with a serve";
    }
  }
  return null;
}

export const badminton: SportModule<BadmintonConfig> = {
  key: "badminton",
  name: "Badminton",
  scoreLabel: "GAMES",
  hasSecondaryScore: true,
  defaultConfig: configSchema.parse({}),
  parseConfig: (raw) => parseConfigWith(configSchema, raw),
  eventTypes: () => EVENT_TYPES,
  initialState,
  reduce: (config, events) => replay(config, events).state,
  validateEvent,
  playerStats: (config, events) => statLines(replay(config, events).book),
  teamStats: (config, events) => replay(config, events).book.teams,
  statColumns: () => STAT_COLUMNS,
  leaderboardStats: () => STAT_COLUMNS,
  forfeitScore: (config) => ({
    score: [gamesToWin(config), 0],
    points: [gamesToWin(config) * config.gamePoints, 0],
  }),
};
