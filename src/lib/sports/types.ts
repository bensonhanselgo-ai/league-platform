/**
 * Sport scoring module contracts. Modules are pure: match state and statistics are always
 * derived by replaying the (non-voided) event log, which makes undo/corrections trivial.
 */
export type SportKey = "basketball" | "volleyball" | "badminton" | "pickleball" | "custom";
export type Side = 1 | 2;

export interface ScoringEvent {
  id: string;
  seq: number;
  side: Side | null;
  playerId: string | null;
  type: string;
  value: number | null;
  period: number | null;
  clockSeconds: number | null;
  payload: Record<string, unknown>;
  voided: boolean;
}

export interface Segment {
  /** "Q1", "OT1", "Set 2", "Game 3" */
  label: string;
  score: [number, number];
  complete: boolean;
  winner: Side | null;
}

export interface ServerState {
  side: Side;
  playerId: string | null;
  /** pickleball doubles: 1 or 2 */
  serverNumber: 1 | 2 | null;
  /** service court derived from server's score parity where applicable */
  position: "right" | "left" | null;
}

export interface MatchState {
  status: "not_started" | "in_progress" | "complete";
  /** Primary score: points for point sports, sets/games won for set sports. */
  score: [number, number];
  /** Total raw points across all segments. */
  totals: [number, number];
  segments: Segment[];
  /** index into segments */
  currentSegment: number;
  winner: Side | null;
  isDraw: boolean;
  server: ServerState | null;
  /** Sport specific extras (team fouls, timeouts, clock…). Must be JSON serialisable. */
  extra: Record<string, unknown>;
}

export interface StatLine {
  playerId: string;
  side: Side;
  stats: Record<string, number>;
}

export interface StatColumn {
  key: string;
  label: string;
  abbr: string;
}

export interface EventTypeDef {
  type: string;
  label: string;
  abbr: string;
  /** who the event is attributed to */
  scope: "player" | "team" | "match";
  /** true when the event changes the scoreboard */
  scores: boolean;
  group: "scoring" | "stat" | "flow";
}

export interface SportModule<C = unknown> {
  key: SportKey;
  name: string;
  /** How the primary score should be labelled: "PTS", "SETS", "GAMES" */
  scoreLabel: string;
  /** true when MatchResult.points1/points2 (secondary) are meaningful */
  hasSecondaryScore: boolean;
  defaultConfig: C;
  /** Validate arbitrary JSON (from sports.config) and fill defaults. Never throws; falls back to defaults. */
  parseConfig(raw: unknown): C;
  eventTypes(config: C): EventTypeDef[];
  initialState(config: C): MatchState;
  /** Replay all events (ignoring voided) ordered by seq. */
  reduce(config: C, events: ScoringEvent[]): MatchState;
  /** Returns an error message if the event cannot be applied in the given state, else null. */
  validateEvent(config: C, state: MatchState, event: Pick<ScoringEvent, "type" | "side" | "playerId" | "value" | "payload">): string | null;
  playerStats(config: C, events: ScoringEvent[]): StatLine[];
  teamStats(config: C, events: ScoringEvent[]): [Record<string, number>, Record<string, number>];
  /** Columns for box scores, only stats that are actually tracked. */
  statColumns(config: C): StatColumn[];
  /** Stats shown on leaderboards. */
  leaderboardStats(config: C): StatColumn[];
  /** Default score awarded for a forfeit win, e.g. basketball [20,0], volleyball sets [2,0] */
  forfeitScore(config: C): { score: [number, number]; points?: [number, number] };
}
