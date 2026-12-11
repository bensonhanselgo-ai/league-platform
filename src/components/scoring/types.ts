import type { EventTypeDef, MatchState, ScoringEvent, Side, StatColumn, StatLine } from "@/lib/sports";

export type MatchStatus = "scheduled" | "in_progress" | "completed" | "finalized" | "postponed" | "cancelled" | "forfeit" | "bye";

export type RosterPlayer = {
  id: string;
  name: string;
  firstName: string;
  lastName: string;
  jersey: string | null;
  position: string | null;
  isCaptain: boolean;
};

export type ConsoleSide = {
  side: Side;
  entrantId: string;
  name: string;
  shortName: string;
  color: string | null;
  players: RosterPlayer[];
};

export type ScoringLock = { userId: string | null; expiresAt: string | null };

export type OfficialResult = {
  score1: number | null;
  score2: number | null;
  points1: number | null;
  points2: number | null;
  winnerEntrantId: string | null;
  forfeitEntrantId: string | null;
  isDraw: boolean;
  finalizedAt: string | null;
};

/** Everything that changes while scoring. Returned by every server action. */
export type ConsoleSnapshot = {
  version: number;
  status: MatchStatus;
  state: MatchState;
  /** All events (voided included) in seq order. */
  events: ScoringEvent[];
  playerStats: StatLine[];
  lock: ScoringLock;
  result: OfficialResult;
  /** Server clock at snapshot time (ms) — used to correct client clock skew for the game clock. */
  serverNow: number;
};

/** Static data for the console (does not change while scoring). */
export type ConsoleMatch = {
  id: string;
  label: string;
  leagueName: string;
  leagueSlug: string;
  competitionName: string;
  sportName: string;
  sportKey: string;
  entrantType: string;
  scheduledAt: string | null;
  timezone: string;
  courtName: string | null;
  venueName: string | null;
  officials: { name: string; kind: string; role: string }[];
  sides: [ConsoleSide, ConsoleSide];
  /** Parsed scoring config (sport-specific shape). */
  config: unknown;
  eventTypes: EventTypeDef[];
  statColumns: StatColumn[];
  leaderboardColumns: StatColumn[];
  hasSecondaryScore: boolean;
  primaryColor: string;
  secondaryColor: string;
};

export type ConsolePermissions = {
  userId: string;
  canScore: boolean;
  canFinalize: boolean;
  isStaff: boolean;
};

/** A new event as sent from the console. */
export type EventDraft = {
  type: string;
  side: Side | null;
  playerId: string | null;
  value?: number | null;
  clockSeconds?: number | null;
  payload?: Record<string, unknown>;
};

export type ScoreActionResult =
  | { ok: true; data: ConsoleSnapshot; message?: string }
  | {
      ok: false;
      error: string;
      /** true when the client's version was stale; `data` then holds the fresh snapshot */
      conflict?: boolean;
      /** player rejected by the database (not cleared / not on roster) */
      rejectedPlayerId?: string | null;
      data?: ConsoleSnapshot;
    };

export type LockResult =
  | { ok: true; data: ConsoleSnapshot }
  | { ok: false; error: string; holder?: string | null; expiresAt?: string | null; data?: ConsoleSnapshot };

export type ConfirmOptions = {
  title: string;
  description?: string;
  confirmLabel: string;
  destructive?: boolean;
  onConfirm: () => void;
};

/** Props shared by every sport panel (scoreboard + controls). */
export type PanelProps = {
  match: ConsoleMatch;
  snapshot: ConsoleSnapshot;
  /** Optimistic state (confirmed events + pending drafts). */
  state: MatchState;
  /** Scoring disabled (no lock, final, read-only). */
  disabled: boolean;
  /** server time − client time, ms */
  skewMs: number;
  /** players the database refused (not cleared / not rostered) */
  rejected: ReadonlySet<string>;
  onEvent: (draft: EventDraft) => void;
  confirm: (opts: ConfirmOptions) => void;
};
