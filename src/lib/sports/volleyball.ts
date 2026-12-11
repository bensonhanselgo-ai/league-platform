import { z } from "zod";
import type { EventTypeDef, MatchState, ScoringEvent, Side, SportModule, StatColumn } from "./types";
import {
  type EventInput,
  type SegmentRule,
  type StatBook,
  activeEvents,
  addStat,
  addTeamStat,
  bestOfField,
  createStatBook,
  emptyState,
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
  bestOf: bestOfField(5),
  setPoints: intField(25, 1, 99),
  /** target of the deciding set (only when bestOf > 1) */
  finalSetPoints: intField(15, 1, 99),
  winBy: intField(2, 1, 10),
  /** at the cap the first side to reach it wins the set, regardless of margin */
  pointCap: nullableIntField(null, 1, 999),
});

export type VolleyballConfig = z.infer<typeof configSchema>;

export type VolleyballExtra = {
  /** Timeouts taken in the CURRENT set. */
  timeoutsUsed: [number, number];
  /** Points needed to win the current set (before win-by / cap). */
  targetPoints: number;
  /** Side that served first in the current set, when known. */
  firstServer: Side | null;
};

export const volleyballExtra = (state: MatchState): VolleyballExtra => state.extra as VolleyballExtra;

const POINT_KINDS = ["kill", "ace", "block", "opponent_error", "other"] as const;
/** `point` kinds credited to the scoring player, mapped to their stat key. */
const CREDITED_KINDS: Readonly<Record<string, string>> = { kill: "kills", ace: "aces", block: "blocks" };
/** Errors hand the rally to the opponent. */
const ERROR_STATS: Readonly<Record<string, string>> = {
  attack_error: "attack_errors",
  service_error: "service_errors",
};
const PURE_STATS: Readonly<Record<string, string>> = {
  dig: "digs",
  assist: "assists",
  reception_error: "reception_errors",
};

const STAT_COLUMNS: StatColumn[] = [
  { key: "pts", label: "Points", abbr: "PTS" },
  { key: "kills", label: "Kills", abbr: "K" },
  { key: "aces", label: "Aces", abbr: "ACE" },
  { key: "blocks", label: "Blocks", abbr: "BLK" },
  { key: "digs", label: "Digs", abbr: "DIG" },
  { key: "assists", label: "Assists", abbr: "AST" },
  { key: "attack_errors", label: "Attack errors", abbr: "AE" },
  { key: "service_errors", label: "Service errors", abbr: "SE" },
  { key: "reception_errors", label: "Reception errors", abbr: "RE" },
];
const PLAYER_KEYS = STAT_COLUMNS.map((c) => c.key);
/** `points` = every rally won (incl. opponent errors); `pts` = kills + aces + blocks. */
const TEAM_KEYS = ["points", ...PLAYER_KEYS, "timeouts"];
const LEADERBOARD_KEYS = ["pts", "kills", "aces", "blocks", "digs", "assists"];

const EVENT_TYPES: EventTypeDef[] = [
  { type: "point", label: "Point", abbr: "+1", scope: "player", scores: true, group: "scoring" },
  { type: "attack_error", label: "Attack error", abbr: "AE", scope: "player", scores: true, group: "scoring" },
  { type: "service_error", label: "Service error", abbr: "SE", scope: "player", scores: true, group: "scoring" },
  { type: "dig", label: "Dig", abbr: "DIG", scope: "player", scores: false, group: "stat" },
  { type: "assist", label: "Assist", abbr: "AST", scope: "player", scores: false, group: "stat" },
  { type: "reception_error", label: "Reception error", abbr: "RE", scope: "player", scores: false, group: "stat" },
  { type: "timeout", label: "Timeout", abbr: "T/O", scope: "team", scores: false, group: "flow" },
  { type: "sub", label: "Substitution", abbr: "SUB", scope: "team", scores: false, group: "flow" },
  { type: "set_server", label: "Set server", abbr: "SRV", scope: "player", scores: false, group: "flow" },
];
const KNOWN_TYPES = new Set(EVENT_TYPES.map((d) => d.type));
const STAT_ONLY_TYPES = new Set(Object.keys(PURE_STATS));
const PREGAME_TYPES = new Set(["set_server", "sub"]);

const setsToWin = (config: VolleyballConfig): number => majority(config.bestOf);
const setLabel = (n: number): string => `Set ${n}`;

/** The deciding set is shorter; a one-set match is played to the regular target. */
function setRule(config: VolleyballConfig, setIndex: number): SegmentRule {
  const deciding = config.bestOf > 1 && setIndex === config.bestOf - 1;
  return { target: deciding ? config.finalSetPoints : config.setPoints, winBy: config.winBy, cap: config.pointCap };
}

function initialExtra(config: VolleyballConfig): VolleyballExtra {
  return { timeoutsUsed: [0, 0], targetPoints: setRule(config, 0).target, firstServer: null };
}

function initialState(config: VolleyballConfig): MatchState {
  return { ...emptyState([newSegment(setLabel(1))]), extra: initialExtra(config) };
}

interface Run {
  state: MatchState;
  extra: VolleyballExtra;
  book: StatBook;
}

function awardRally(config: VolleyballConfig, run: Run, winner: Side): void {
  const { state, extra, book } = run;
  state.segments[state.currentSegment].score[sideIndex(winner)] += 1;
  addTeamStat(book, winner, "points");
  // The rally winner serves next; the same player keeps serving while their side keeps winning.
  const previous = state.server;
  state.server = {
    side: winner,
    playerId: previous?.side === winner ? previous.playerId : null,
    serverNumber: null,
    position: null,
  };

  const outcome = settleSegment(state, setRule(config, state.currentSegment), setsToWin(config), setLabel);
  if (outcome.kind !== "segment_won") return;
  extra.timeoutsUsed = [0, 0];
  extra.targetPoints = setRule(config, state.currentSegment).target;
  // First serve alternates set by set. (A deciding-set coin toss can override via `set_server`.)
  if (extra.firstServer !== null) {
    extra.firstServer = otherSide(extra.firstServer);
    state.server = { side: extra.firstServer, playerId: null, serverNumber: null, position: null };
  }
}

function applyEvent(config: VolleyballConfig, run: Run, event: ScoringEvent): void {
  const { state, extra, book } = run;
  if (!KNOWN_TYPES.has(event.type) || !isSide(event.side)) return;
  if (state.status === "complete" && !STAT_ONLY_TYPES.has(event.type)) return;
  const side = event.side;
  if (state.status === "not_started" && !PREGAME_TYPES.has(event.type)) state.status = "in_progress";

  const pureStat = PURE_STATS[event.type];
  if (pureStat) return addStat(book, side, event.playerId, pureStat);
  const errorStat = ERROR_STATS[event.type];
  if (errorStat) {
    addStat(book, side, event.playerId, errorStat);
    return awardRally(config, run, otherSide(side));
  }

  switch (event.type) {
    case "point": {
      const credited = CREDITED_KINDS[String(event.payload?.kind)];
      if (credited) {
        addStat(book, side, event.playerId, credited);
        addStat(book, side, event.playerId, "pts");
      }
      return awardRally(config, run, side);
    }
    case "timeout":
      extra.timeoutsUsed[sideIndex(side)] += 1;
      return addTeamStat(book, side, "timeouts");
    case "set_server": {
      const setNotStarted = state.segments[state.currentSegment].score.every((p) => p === 0);
      if (setNotStarted) extra.firstServer = side;
      state.server = { side, playerId: event.playerId, serverNumber: null, position: null };
      return;
    }
  }
}

function replay(config: VolleyballConfig, events: ScoringEvent[]): Run {
  const run: Run = {
    state: initialState(config),
    extra: initialExtra(config),
    book: createStatBook(PLAYER_KEYS, TEAM_KEYS),
  };
  for (const event of activeEvents(events)) applyEvent(config, run, event);
  run.state.totals = sumSegments(run.state.segments);
  run.state.extra = run.extra;
  return run;
}

function validateEvent(_config: VolleyballConfig, state: MatchState, event: EventInput): string | null {
  if (!KNOWN_TYPES.has(event.type)) return `Unknown volleyball event "${event.type}"`;
  if (state.status === "complete" && !STAT_ONLY_TYPES.has(event.type)) return "The match is already complete";
  if (!isSide(event.side)) return "This event needs a team";
  const serving = state.server?.side ?? null;
  if (event.type === "point") {
    const kind = event.payload?.kind;
    if (kind !== undefined && !POINT_KINDS.some((k) => k === kind)) return "Unknown point kind";
    if (kind === "ace" && serving !== null && serving !== event.side) return "Only the serving team can score an ace";
  }
  if (event.type === "service_error" && serving !== null && serving !== event.side) {
    return "Only the serving team can commit a service error";
  }
  return null;
}

export const volleyball: SportModule<VolleyballConfig> = {
  key: "volleyball",
  name: "Volleyball",
  scoreLabel: "SETS",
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
    score: [setsToWin(config), 0],
    points: [setsToWin(config) * config.setPoints, 0],
  }),
};
