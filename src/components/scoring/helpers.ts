/**
 * Pure helpers for the scorekeeper console. No React, no server imports: used by both the
 * client components and the server actions, and unit tested in helpers.test.ts.
 */
import { getSportModule, type BasketballClock, type MatchState, type ScoringEvent, type Side, type StatColumn, type StatLine, type EventTypeDef } from "@/lib/sports";
import type { ConsoleSide, EventDraft, MatchStatus, RosterPlayer, ScoringLock } from "./types";

// ---------------------------------------------------------------------------------------------
// Errors
// ---------------------------------------------------------------------------------------------

export function isVersionConflict(message: string | null | undefined): boolean {
  if (!message) return false;
  return /updated by someone else/i.test(message) || /serialization/i.test(message);
}

/** The database rejected the event because of the player (not cleared or not on the roster). */
export function rejectedPlayerFromError(message: string | null | undefined): boolean {
  if (!message) return false;
  return /not cleared to play/i.test(message) || /not on this side'?s roster/i.test(message);
}

export function isLockError(message: string | null | undefined): boolean {
  return !!message && /another scorekeeper/i.test(message);
}

// ---------------------------------------------------------------------------------------------
// Game clock
// ---------------------------------------------------------------------------------------------

/** Seconds left on a basketball clock at `nowMs` (client time), corrected by `skewMs` (server − client). */
export function clockRemaining(clock: BasketballClock, nowMs: number, skewMs = 0): number {
  if (!clock.running || !clock.at) return Math.max(0, clock.seconds);
  const startedAt = Date.parse(clock.at);
  if (!Number.isFinite(startedAt)) return Math.max(0, clock.seconds);
  const elapsed = (nowMs + skewMs - startedAt) / 1000;
  return Math.max(0, clock.seconds - Math.max(0, elapsed));
}

/** 600 → "10:00", 59.4 → "0:59" (under a minute with tenths when `tenths`). */
export function formatClock(seconds: number, tenths = false): string {
  const s = Math.max(0, seconds);
  if (tenths && s < 60) {
    const t = Math.floor(s * 10) / 10;
    return t.toFixed(1);
  }
  const whole = Math.ceil(s - 1e-9);
  const m = Math.floor(whole / 60);
  const r = whole % 60;
  return `${m}:${String(r).padStart(2, "0")}`;
}

/** "7:30" / "7" / "450s" → seconds; null when unparseable. */
export function parseClockInput(text: string): number | null {
  const t = text.trim();
  if (!t) return null;
  const mmss = /^(\d{1,3}):([0-5]?\d)$/.exec(t);
  if (mmss) return Number(mmss[1]) * 60 + Number(mmss[2]);
  const secs = /^(\d{1,5})s$/i.exec(t);
  if (secs) return Number(secs[1]);
  const mins = /^(\d{1,3})$/.exec(t);
  if (mins) return Number(mins[1]) * 60;
  return null;
}

// ---------------------------------------------------------------------------------------------
// Players and sides
// ---------------------------------------------------------------------------------------------

export function playerLabel(p: Pick<RosterPlayer, "name" | "jersey"> | null | undefined): string {
  if (!p) return "Team";
  return p.jersey ? `#${p.jersey} ${p.name}` : p.name;
}

/** "Ana Cruz" → "A. Cruz" (for tight tiles). */
export function shortName(p: Pick<RosterPlayer, "firstName" | "lastName" | "name">): string {
  if (p.firstName && p.lastName) return `${p.firstName.charAt(0)}. ${p.lastName}`;
  return p.name;
}

/** On-court players (in lineup order) first, then the bench in roster order. */
export function splitLineup(players: RosterPlayer[], onCourt: string[]): { onCourt: RosterPlayer[]; bench: RosterPlayer[] } {
  const byId = new Map(players.map((p) => [p.id, p]));
  const court = onCourt.map((id) => byId.get(id)).filter((p): p is RosterPlayer => !!p);
  const set = new Set(onCourt);
  return { onCourt: court, bench: players.filter((p) => !set.has(p.id)) };
}

/** Side i is "in the bonus" when the OPPONENT has reached the team-foul limit this period. */
export function bonusSides(teamFouls: [number, number], bonusAt: number): [boolean, boolean] {
  return [teamFouls[1] >= bonusAt, teamFouls[0] >= bonusAt];
}

export function findPlayer(sides: [ConsoleSide, ConsoleSide], id: string | null | undefined): RosterPlayer | null {
  if (!id) return null;
  for (const s of sides) {
    const p = s.players.find((x) => x.id === id);
    if (p) return p;
  }
  return null;
}

// ---------------------------------------------------------------------------------------------
// Status
// ---------------------------------------------------------------------------------------------

export type ConsolePhase = "not_started" | "live" | "awaiting" | "final" | "forfeit" | "closed";

export function consolePhase(status: MatchStatus, state: Pick<MatchState, "status">): ConsolePhase {
  if (status === "finalized") return "final";
  if (status === "forfeit") return "forfeit";
  if (status === "cancelled" || status === "bye" || status === "postponed") return "closed";
  if (status === "completed" || state.status === "complete") return "awaiting";
  if (state.status === "not_started" && status === "scheduled") return "not_started";
  return "live";
}

export const PHASE_LABELS: Record<ConsolePhase, string> = {
  not_started: "Not started",
  live: "In progress",
  awaiting: "Awaiting confirmation",
  final: "Final",
  forfeit: "Final · Forfeit",
  closed: "Closed",
};

export type LockView = "mine" | "free" | "other";

export function lockView(lock: ScoringLock, userId: string, nowMs: number): LockView {
  if (!lock.userId) return "free";
  const expired = !lock.expiresAt || Date.parse(lock.expiresAt) <= nowMs;
  if (expired) return "free";
  return lock.userId === userId ? "mine" : "other";
}

// ---------------------------------------------------------------------------------------------
// Timeline
// ---------------------------------------------------------------------------------------------

const KIND_LABELS: Record<string, string> = {
  kill: "Kill",
  ace: "Ace",
  block: "Block",
  opponent_error: "Opponent error",
  other: "Other",
  smash: "Smash",
  drop: "Drop",
  clear: "Clear",
  net: "Net shot",
  serve: "Serve",
  winner: "Winner",
};

export const kindLabel = (kind: string): string => KIND_LABELS[kind] ?? kind;

export type EventDescription = { title: string; detail: string | null };

export interface DescribeContext {
  sportKey: string;
  sides: [ConsoleSide, ConsoleSide];
  eventTypes: EventTypeDef[];
  statColumns: StatColumn[];
  scoringUnit?: string;
}

export function describeEvent(ev: Pick<ScoringEvent, "type" | "side" | "playerId" | "value" | "payload" | "clockSeconds">, ctx: DescribeContext): EventDescription {
  const def = ctx.eventTypes.find((d) => d.type === ev.type);
  const payload = ev.payload ?? {};
  const player = findPlayer(ctx.sides, ev.playerId);
  const who = player ? playerLabel(player) : null;
  const kind = typeof payload.kind === "string" ? payload.kind : null;
  let title = def?.label ?? ev.type;
  let detail: string | null = who;

  switch (ev.type) {
    case "foul":
      title = kind === "technical" ? "Technical foul" : "Personal foul";
      break;
    case "sub": {
      const pin = findPlayer(ctx.sides, typeof payload.inPlayerId === "string" ? payload.inPlayerId : null);
      const pout = findPlayer(ctx.sides, typeof payload.outPlayerId === "string" ? payload.outPlayerId : null);
      detail = `${pin ? playerLabel(pin) : "?"} in for ${pout ? playerLabel(pout) : "?"}`;
      break;
    }
    case "lineup": {
      const ids = Array.isArray(payload.playerIds) ? payload.playerIds : [];
      detail = `${ids.length} on court`;
      break;
    }
    case "clock": {
      const running = payload.running === true;
      title = running ? "Clock started" : "Clock stopped";
      detail = ev.clockSeconds != null ? formatClock(ev.clockSeconds) : null;
      break;
    }
    case "point":
    case "rally":
      if (kind) title = `${title} · ${kindLabel(kind)}`;
      break;
    case "set_server": {
      const n = payload.serverNumber;
      title = "Server set";
      detail = [who, n === 1 || n === 2 ? `server ${n}` : null].filter(Boolean).join(" · ") || null;
      break;
    }
    case "score": {
      const v = ev.value ?? 1;
      const unit = ctx.scoringUnit ?? "point";
      title = `${v > 0 ? "+" : ""}${v} ${Math.abs(v) === 1 ? unit : `${unit}s`}`;
      if (v < 0) title += " (correction)";
      break;
    }
    case "stat": {
      const key = typeof payload.key === "string" ? payload.key : "";
      const col = ctx.statColumns.find((c) => c.key === key);
      const v = ev.value ?? 1;
      title = `${col?.label ?? key}${v !== 1 ? ` ${v > 0 ? "+" : ""}${v}` : ""}`;
      break;
    }
  }
  if (def?.scope === "team" && !who && ev.type !== "sub" && ev.type !== "lineup") detail = null;
  return { title, detail };
}

export function sideName(sides: [ConsoleSide, ConsoleSide], side: Side | null): string | null {
  if (side !== 1 && side !== 2) return null;
  return sides[side - 1].shortName;
}

/** Number of rallies played in the current game (racket sports). */
export function ralliesInCurrentSegment(events: ScoringEvent[], state: Pick<MatchState, "currentSegment">): number {
  const period = state.currentSegment + 1;
  return events.filter((e) => !e.voided && e.type === "rally" && e.period === period).length;
}

// ---------------------------------------------------------------------------------------------
// Optimistic replay
// ---------------------------------------------------------------------------------------------

/**
 * Applies not-yet-confirmed drafts on top of the confirmed event log, mirroring what the
 * service does (period = current segment + 1 at the time of the event).
 */
export function optimisticState(sportKey: string, config: unknown, events: ScoringEvent[], drafts: EventDraft[]): MatchState {
  const sport = getSportModule(sportKey);
  const active = events.filter((e) => !e.voided);
  if (drafts.length === 0) return sport.reduce(config, active);
  let seq = events.reduce((m, e) => Math.max(m, e.seq), 0);
  const list = [...active];
  for (const [i, d] of drafts.entries()) {
    const before = sport.reduce(config, list);
    seq += 1;
    list.push({
      id: `pending-${i}`,
      seq,
      side: d.side,
      playerId: d.playerId,
      type: d.type,
      value: d.value ?? null,
      period: before.currentSegment + 1,
      clockSeconds: d.clockSeconds ?? null,
      payload: d.payload ?? {},
      voided: false,
    });
  }
  return sport.reduce(config, list);
}

/** Validate a draft against the (optimistic) state before sending it. */
export function validateDraft(sportKey: string, config: unknown, state: MatchState, d: EventDraft): string | null {
  return getSportModule(sportKey).validateEvent(config, state, {
    type: d.type,
    side: d.side,
    playerId: d.playerId,
    value: d.value ?? null,
    payload: d.payload ?? {},
  });
}

// ---------------------------------------------------------------------------------------------
// Summary
// ---------------------------------------------------------------------------------------------

export type Performer = { column: StatColumn; playerId: string; side: Side; value: number };

/** Leader for each leaderboard column (ties → first by roster order of stat lines). Skips zeros. */
export function topPerformers(stats: StatLine[], columns: StatColumn[], limit = 4): Performer[] {
  const out: Performer[] = [];
  for (const column of columns) {
    let best: StatLine | null = null;
    for (const line of stats) {
      const v = line.stats[column.key] ?? 0;
      if (v > 0 && (!best || v > (best.stats[column.key] ?? 0))) best = line;
    }
    if (best) out.push({ column, playerId: best.playerId, side: best.side, value: best.stats[column.key] ?? 0 });
    if (out.length >= limit) break;
  }
  return out;
}

// ---------------------------------------------------------------------------------------------
// Sequential action queue
// ---------------------------------------------------------------------------------------------

/**
 * Runs async tasks one after another so each sees the version returned by the previous one.
 * `cancelPending()` drops every task queued before the call that has not started yet (used after
 * a failure: later taps were based on an optimistic state that no longer holds).
 */
export class ActionQueue {
  private chain: Promise<unknown> = Promise.resolve();
  private generation = 0;
  private count = 0;

  enqueue<R>(task: () => Promise<R>): Promise<R | undefined> {
    const gen = this.generation;
    this.count += 1;
    const run = this.chain.then(async () => (gen === this.generation ? task() : undefined));
    const settled = run.finally(() => {
      this.count -= 1;
    });
    this.chain = settled.then(
      () => undefined,
      () => undefined,
    );
    return settled;
  }

  cancelPending(): void {
    this.generation += 1;
  }

  get size(): number {
    return this.count;
  }
}
