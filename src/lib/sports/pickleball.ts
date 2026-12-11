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
  otherSide,
  parseConfigWith,
  settleSegment,
  sideIndex,
  statLines,
  sumSegments,
} from "./shared";

const configSchema = z.object({
  bestOf: bestOfField(3),
  gamePoints: intField(11, 1, 99),
  winBy: intField(2, 1, 10),
  pointCap: nullableIntField(null, 1, 999),
  /** side_out: only the serving side scores. rally: every rally scores. */
  scoring: enumField(["side_out", "rally"], "side_out"),
  format: enumField(["singles", "doubles", "mixed_doubles"], "doubles"),
});

export type PickleballConfig = z.infer<typeof configSchema>;

export type PickleballExtra = {
  /** Score as called by the server: "4-2-1" (doubles side-out) or "4-2". */
  callout: string;
  /** Side-outs EARNED by each side (times it took the serve away from the opponent). */
  sideOuts: [number, number];
  /** Side that serves (or served) first in the current game. */
  firstServer: Side;
};

export const pickleballExtra = (state: MatchState): PickleballExtra => state.extra as PickleballExtra;

const RALLY_KINDS = ["winner", "ace", "opponent_error", "other"] as const;

const STAT_COLUMNS: StatColumn[] = [
  { key: "points_won", label: "Points won", abbr: "PTS" },
  { key: "service_points", label: "Points won on serve", abbr: "SP" },
  { key: "aces", label: "Aces", abbr: "ACE" },
  { key: "winners", label: "Winners", abbr: "W" },
];
const PLAYER_KEYS = STAT_COLUMNS.map((c) => c.key);
const TEAM_KEYS = ["points", "side_outs", "rallies_won"];
const LEADERBOARD_KEYS = ["points_won", "aces", "winners"];

const EVENT_TYPES: EventTypeDef[] = [
  { type: "rally", label: "Rally won", abbr: "RALLY", scope: "player", scores: true, group: "scoring" },
  { type: "set_server", label: "Set server", abbr: "SRV", scope: "player", scores: false, group: "flow" },
];
const KNOWN_TYPES = new Set(EVENT_TYPES.map((d) => d.type));

const isDoubles = (config: PickleballConfig): boolean => config.format !== "singles";
/** First/second server numbers only exist in doubles side-out scoring. */
const usesServerNumbers = (config: PickleballConfig): boolean => isDoubles(config) && config.scoring === "side_out";
const gamesToWin = (config: PickleballConfig): number => majority(config.bestOf);
const gameLabel = (n: number): string => `Game ${n}`;
const gameRule = (config: PickleballConfig): SegmentRule => ({
  target: config.gamePoints,
  winBy: config.winBy,
  cap: config.pointCap,
});

/**
 * Server number at the very start of a game. First-server exception: the team serving first in
 * a doubles side-out game gets only ONE service turn, so it starts as server 2 ("0-0-2").
 * Doubles rally scoring has a single server per side (always 1); singles has none.
 */
function openingServerNumber(config: PickleballConfig): 1 | 2 | null {
  if (usesServerNumbers(config)) return 2;
  return isDoubles(config) ? 1 : null;
}

interface Run {
  state: MatchState;
  book: StatBook;
  sideOuts: [number, number];
  firstServer: Side;
  ralliesInGame: number;
  /** Singles only: the one player of each side, learned from any event that names them. */
  knownPlayer: [string | null, string | null];
}

function makeServer(run: Run, side: Side, playerId: string | null, serverNumber: 1 | 2 | null): ServerState {
  const score = run.state.segments[run.state.currentSegment].score[sideIndex(side)];
  return {
    side,
    playerId: playerId ?? run.knownPlayer[sideIndex(side)],
    serverNumber,
    position: courtForScore(score),
  };
}

function initialState(config: PickleballConfig): MatchState {
  const state = emptyState([newSegment(gameLabel(1))]);
  state.server = { side: 1, playerId: null, serverNumber: openingServerNumber(config), position: "right" };
  state.extra = buildExtra(config, state, [0, 0], 1);
  return state;
}

function buildExtra(
  config: PickleballConfig,
  state: MatchState,
  sideOuts: [number, number],
  firstServer: Side,
): PickleballExtra {
  const score = state.segments[state.currentSegment].score;
  const serving = state.server?.side ?? firstServer;
  const base = `${score[sideIndex(serving)]}-${score[sideIndex(otherSide(serving))]}`;
  const callout = usesServerNumbers(config) ? `${base}-${state.server?.serverNumber ?? 1}` : base;
  return { callout, sideOuts, firstServer };
}

function sideOut(run: Run, to: Side, serverNumber: 1 | 2 | null): void {
  run.sideOuts[sideIndex(to)] += 1;
  addTeamStat(run.book, to, "side_outs");
  run.state.server = makeServer(run, to, null, serverNumber);
}

/** Receiving side won the rally under side-out scoring: no point, the serve moves on. */
function loseServe(config: PickleballConfig, run: Run, server: ServerState): void {
  if (usesServerNumbers(config) && server.serverNumber === 1) {
    // Partner's turn. Which partner that is depends on positions we do not track.
    run.state.server = makeServer(run, server.side, null, 2);
    return;
  }
  sideOut(run, otherSide(server.side), usesServerNumbers(config) ? 1 : openingServerNumber(config));
}

function scorePoint(run: Run, winner: Side, event: ScoringEvent, onServe: boolean): void {
  run.state.segments[run.state.currentSegment].score[sideIndex(winner)] += 1;
  addTeamStat(run.book, winner, "points");
  addPlayerStat(run.book, winner, event.playerId, "points_won");
  if (onServe) addPlayerStat(run.book, winner, event.playerId, "service_points");
}

function startNextGame(config: PickleballConfig, run: Run): void {
  // The side that did not serve first in the previous game serves first in this one.
  run.firstServer = otherSide(run.firstServer);
  run.ralliesInGame = 0;
  run.state.server = makeServer(run, run.firstServer, null, openingServerNumber(config));
}

function applyRally(config: PickleballConfig, run: Run, winner: Side, event: ScoringEvent): void {
  const { state, book } = run;
  const server = state.server ?? makeServer(run, run.firstServer, null, openingServerNumber(config));
  const onServe = server.side === winner;
  state.status = "in_progress";
  run.ralliesInGame += 1;
  addTeamStat(book, winner, "rallies_won");
  const kind = event.payload?.kind;
  if (kind === "winner") addPlayerStat(book, winner, event.playerId, "winners");
  if (kind === "ace" && onServe) addPlayerStat(book, winner, event.playerId, "aces");

  if (onServe) {
    scorePoint(run, winner, event, true);
    // Same server continues, switching courts (position follows the new score).
    state.server = makeServer(run, winner, server.playerId, server.serverNumber);
  } else if (config.scoring === "rally") {
    scorePoint(run, winner, event, false);
    sideOut(run, winner, openingServerNumber(config));
  } else {
    loseServe(config, run, server);
  }

  const outcome = settleSegment(state, gameRule(config), gamesToWin(config), gameLabel);
  if (outcome.kind === "segment_won") startNextGame(config, run);
}

function applySetServer(config: PickleballConfig, run: Run, side: Side, event: ScoringEvent): void {
  const { state } = run;
  const requested = event.payload?.serverNumber;
  let serverNumber = openingServerNumber(config);
  if (usesServerNumbers(config)) {
    if (requested === 1 || requested === 2) serverNumber = requested;
    else if (run.ralliesInGame > 0) serverNumber = state.server?.side === side ? state.server.serverNumber : 1;
  }
  if (run.ralliesInGame === 0) run.firstServer = side;
  state.server = makeServer(run, side, event.playerId, serverNumber);
}

function applyEvent(config: PickleballConfig, run: Run, event: ScoringEvent): void {
  const { state } = run;
  if (!KNOWN_TYPES.has(event.type) || !isSide(event.side) || state.status === "complete") return;
  if (!isDoubles(config) && event.playerId !== null) run.knownPlayer[sideIndex(event.side)] = event.playerId;
  if (event.type === "rally") applyRally(config, run, event.side, event);
  else applySetServer(config, run, event.side, event);
  // Singles: fill in the server's identity as soon as it is learned.
  if (state.server && state.server.playerId === null) {
    state.server = { ...state.server, playerId: run.knownPlayer[sideIndex(state.server.side)] };
  }
}

function replay(config: PickleballConfig, events: ScoringEvent[]): Run {
  const run: Run = {
    state: initialState(config),
    book: createStatBook(PLAYER_KEYS, TEAM_KEYS),
    sideOuts: [0, 0],
    firstServer: 1,
    ralliesInGame: 0,
    knownPlayer: [null, null],
  };
  for (const event of activeEvents(events)) applyEvent(config, run, event);
  run.state.totals = sumSegments(run.state.segments);
  run.state.extra = buildExtra(config, run.state, run.sideOuts, run.firstServer);
  return run;
}

function validateEvent(_config: PickleballConfig, state: MatchState, event: EventInput): string | null {
  if (!KNOWN_TYPES.has(event.type)) return `Unknown pickleball event "${event.type}"`;
  if (state.status === "complete") return "The match is already complete";
  if (!isSide(event.side)) return "This event needs a side";
  if (event.type === "rally") {
    const kind = event.payload?.kind;
    if (kind !== undefined && !RALLY_KINDS.some((k) => k === kind)) return "Unknown rally kind";
    if (kind === "ace" && state.server !== null && state.server.side !== event.side) {
      return "Only the serving side can score an ace";
    }
  } else {
    const serverNumber = event.payload?.serverNumber;
    if (serverNumber !== undefined && serverNumber !== null && serverNumber !== 1 && serverNumber !== 2) {
      return "Server number must be 1 or 2";
    }
  }
  return null;
}

export const pickleball: SportModule<PickleballConfig> = {
  key: "pickleball",
  name: "Pickleball",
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
  leaderboardStats: () => STAT_COLUMNS.filter((c) => LEADERBOARD_KEYS.includes(c.key)),
  forfeitScore: (config) => ({
    score: [gamesToWin(config), 0],
    points: [gamesToWin(config) * config.gamePoints, 0],
  }),
};
