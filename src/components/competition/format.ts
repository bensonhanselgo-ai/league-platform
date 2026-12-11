import type { MatchState } from "@/lib/sports/types";

/** Sports whose primary score counts sets / games won (raw points are the secondary score). */
export const SET_UNIT: Record<string, string> = { volleyball: "Sets", badminton: "Games", pickleball: "Games" };

export const isSetSport = (sportKey: string) => sportKey in SET_UNIT;

/** Racket / net sports where the server indicator is meaningful. */
export const SERVE_SPORTS = new Set(["volleyball", "badminton", "pickleball"]);

export type LiveState = Partial<MatchState> & { sport?: string };

/** Safely reads `matches.live_state` ({sport, ...MatchState}); null when the match has no live state yet. */
export function parseLiveState(raw: unknown): LiveState | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const s = raw as LiveState;
  if (!Array.isArray(s.score) || s.score.length !== 2) return null;
  return s;
}

/** Statuses with an official result. */
export const isOfficialStatus = (status: string) => status === "finalized" || status === "forfeit";

type ScoreSource = {
  status: string;
  score1: number | null;
  score2: number | null;
  live_state?: unknown;
};

/** Best available score: official result first, then the live scoreboard. */
export function displayScore(m: ScoreSource): [number, number] | null {
  if ((isOfficialStatus(m.status) || m.status === "completed") && m.score1 != null && m.score2 != null) return [m.score1, m.score2];
  const live = parseLiveState(m.live_state);
  if (live && (m.status === "in_progress" || m.status === "completed")) return [live.score![0], live.score![1]];
  if (m.score1 != null && m.score2 != null) return [m.score1, m.score2];
  return null;
}

export function formatStat(v: number) {
  return Number.isInteger(v) ? String(v) : v.toFixed(1);
}
