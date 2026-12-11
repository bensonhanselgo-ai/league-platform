/**
 * Tournament engine contracts. Everything in src/lib/engine is pure TypeScript
 * (no I/O) so it can be unit tested and reused by server actions.
 */
export type EntrantId = string;

export type BracketKind = "round_robin" | "group" | "main" | "winners" | "losers" | "final";

export interface SlotRef {
  /** key of the destination fixture */
  key: string;
  slot: 1 | 2;
}

/** A match to be created. Engine-neutral; persisted into the `matches` table. */
export interface FixtureSpec {
  /** Unique within one generation run, e.g. "RR-R1-M1", "W-R1-M2", "L-R3-M1", "GF-1", "GF-2", "3P". */
  key: string;
  bracket: BracketKind;
  /** "A", "B"… for group fixtures, otherwise null */
  groupLabel: string | null;
  /** 1-based round within its bracket */
  round: number;
  /** 1-based order within the round */
  matchNumber: number;
  entrant1: EntrantId | null;
  entrant2: EntrantId | null;
  /**
   * True when exactly one entrant sits in this fixture and will never get an opponent
   * (seeding bye). Bye fixtures are not played; the generator must already have placed the
   * lone entrant into the `winnerTo` slot of the next fixture.
   */
  isBye: boolean;
  winnerTo: SlotRef | null;
  loserTo: SlotRef | null;
  /** Grand-final reset match: only played if the losers-bracket finalist wins GF-1. */
  ifNecessary: boolean;
  /** Human label: "Round 2", "Quarterfinal", "Semifinal", "Final", "Grand Final", "Losers Round 3"… */
  label: string;
}

export interface RoundRobinOptions {
  /** How many times each pair meets (1 = single round robin). Default 1. */
  rounds?: number;
  groupLabel?: string | null;
  /** Prefix for keys, default "RR" (or `G{label}` for groups). */
  keyPrefix?: string;
}

export interface RoundRobinResult {
  fixtures: FixtureSpec[];
  /** Which entrant sits out in which round (odd entrant counts). */
  byes: { round: number; entrant: EntrantId }[];
}

export interface SingleEliminationOptions {
  thirdPlaceMatch?: boolean;
  keyPrefix?: string; // default "SE"
}

export interface DoubleEliminationOptions {
  /** If true a GF-2 (ifNecessary) fixture is generated. */
  grandFinalReset?: boolean;
}

export interface MatchResult {
  id: string;
  entrant1: EntrantId;
  entrant2: EntrantId;
  /** Primary score: points (basketball/custom) or sets/games won (volleyball, badminton, pickleball). */
  score1: number;
  score2: number;
  /** Secondary score: total rally points across sets/games. Omitted for point sports. */
  points1?: number;
  points2?: number;
  /** null = draw */
  winner: EntrantId | null;
  /** Entrant that forfeited, if any. */
  forfeitBy?: EntrantId | null;
}

export type Tiebreaker =
  | "league_points"
  | "wins"
  | "win_pct"
  | "head_to_head"
  | "score_diff"
  | "score_for"
  | "score_ratio"
  | "secondary_diff"
  | "secondary_ratio"
  | "fewest_forfeits";

export interface StandingsRules {
  pointsWin: number;
  pointsDraw: number;
  pointsLoss: number;
  /** League points for a forfeit loss (defaults to pointsLoss). */
  pointsForfeit?: number;
  /** Applied in order. Entrants still tied after all tiebreakers share order by input order (stable). */
  tiebreakers: Tiebreaker[];
}

export interface StandingRow {
  entrantId: EntrantId;
  rank: number;
  played: number;
  wins: number;
  losses: number;
  draws: number;
  forfeits: number;
  leaguePoints: number;
  winPct: number;
  scoreFor: number;
  scoreAgainst: number;
  scoreDiff: number;
  secondaryFor: number;
  secondaryAgainst: number;
  secondaryDiff: number;
  /** Most recent last, e.g. ["W","L","W"] (max 5) */
  form: ("W" | "L" | "D")[];
}

/* ---------- scheduling ---------- */

export interface SchedMatch {
  id: string;
  entrantIds: string[];
  playerIds: string[];
  officialIds: string[];
  durationMinutes: number;
  /** ISO timestamp or null when unscheduled */
  scheduledAt: string | null;
  courtId: string | null;
  /** Lower = schedule earlier. Defaults to round number. */
  priority?: number;
  label?: string;
}

export type ConflictType =
  | "entrant_double_booked"
  | "player_double_booked"
  | "court_double_booked"
  | "official_double_booked"
  | "insufficient_rest"
  | "outside_hours";

export interface Conflict {
  type: ConflictType;
  matchIds: string[];
  /** entrant / player / court / official id concerned */
  subjectId: string;
  message: string;
}

export interface CourtAvailability {
  id: string;
  /** minutes from local midnight */
  openMinutes: number;
  closeMinutes: number;
  /** Local dates "YYYY-MM-DD" on which the court can be used. */
  dates: string[];
}

export interface ConflictOptions {
  /** Minimum rest between two matches of the same entrant/player (minutes). */
  minRestMinutes: number;
  courts?: CourtAvailability[];
  /** Local timezone offset from UTC in minutes (Asia/Manila = 480). */
  tzOffsetMinutes?: number;
}

export interface AutoScheduleOptions extends ConflictOptions {
  courts: CourtAvailability[];
  /** Gap between consecutive matches on one court (minutes). */
  gapMinutes: number;
}

export interface AutoScheduleResult {
  assignments: { matchId: string; scheduledAt: string; courtId: string }[];
  unscheduled: string[];
}
