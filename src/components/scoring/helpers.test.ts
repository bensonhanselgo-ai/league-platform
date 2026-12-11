import { describe, expect, it } from "vitest";
import { basketball, pickleball, type ScoringEvent, type StatColumn } from "@/lib/sports";
import {
  ActionQueue,
  bonusSides,
  clockRemaining,
  consolePhase,
  describeEvent,
  formatClock,
  isVersionConflict,
  lockView,
  optimisticState,
  parseClockInput,
  ralliesInCurrentSegment,
  rejectedPlayerFromError,
  splitLineup,
  topPerformers,
  validateDraft,
} from "./helpers";
import type { ConsoleSide, RosterPlayer } from "./types";

const player = (id: string, jersey: string | null, first = "Ana", last = id.toUpperCase()): RosterPlayer => ({
  id,
  name: `${first} ${last}`,
  firstName: first,
  lastName: last,
  jersey,
  position: null,
  isCaptain: false,
});

const sides: [ConsoleSide, ConsoleSide] = [
  { side: 1, entrantId: "e1", name: "Eagles", shortName: "EAG", color: null, players: [player("a", "4"), player("b", "7"), player("c", null)] },
  { side: 2, entrantId: "e2", name: "Hawks", shortName: "HAW", color: null, players: [player("x", "11"), player("y", "23")] },
];

let seq = 0;
const ev = (type: string, side: 1 | 2 | null, extra: Partial<ScoringEvent> = {}): ScoringEvent => {
  seq += 1;
  return { id: `e${seq}`, seq, side, playerId: null, type, value: null, period: 1, clockSeconds: null, payload: {}, voided: false, ...extra };
};

describe("error classification", () => {
  it("detects version conflicts", () => {
    expect(isVersionConflict("The match was updated by someone else. Refresh to continue.")).toBe(true);
    expect(isVersionConflict("No timeouts remaining")).toBe(false);
    expect(isVersionConflict(undefined)).toBe(false);
  });
  it("detects player rejections", () => {
    expect(rejectedPlayerFromError("Player is not cleared to play (pending eligibility approval or unsigned required documents)")).toBe(true);
    expect(rejectedPlayerFromError("That player is not on this side's roster")).toBe(true);
    expect(rejectedPlayerFromError("The game is already complete")).toBe(false);
  });
});

describe("game clock", () => {
  it("formats minutes and seconds", () => {
    expect(formatClock(600)).toBe("10:00");
    expect(formatClock(59.4)).toBe("1:00");
    expect(formatClock(59)).toBe("0:59");
    expect(formatClock(0)).toBe("0:00");
    expect(formatClock(-3)).toBe("0:00");
    expect(formatClock(12.37, true)).toBe("12.3");
    expect(formatClock(75, true)).toBe("1:15");
  });
  it("parses clock input", () => {
    expect(parseClockInput("7:30")).toBe(450);
    expect(parseClockInput("10")).toBe(600);
    expect(parseClockInput("45s")).toBe(45);
    expect(parseClockInput("abc")).toBeNull();
    expect(parseClockInput("1:75")).toBeNull();
  });
  it("counts down from the start instant, corrected for skew", () => {
    const at = "2026-12-11T10:00:00.000Z";
    const start = Date.parse(at);
    expect(clockRemaining({ running: false, seconds: 300, at: null }, start + 50_000)).toBe(300);
    expect(clockRemaining({ running: true, seconds: 300, at }, start + 10_000)).toBe(290);
    // client clock 2s behind the server
    expect(clockRemaining({ running: true, seconds: 300, at }, start + 8_000, 2_000)).toBe(290);
    expect(clockRemaining({ running: true, seconds: 5, at }, start + 60_000)).toBe(0);
    // client ahead of start (negative elapsed) never adds time
    expect(clockRemaining({ running: true, seconds: 30, at }, start - 5_000)).toBe(30);
  });
});

describe("players", () => {
  it("puts on-court players first in lineup order", () => {
    const { onCourt, bench } = splitLineup(sides[0].players, ["c", "a", "zzz"]);
    expect(onCourt.map((p) => p.id)).toEqual(["c", "a"]);
    expect(bench.map((p) => p.id)).toEqual(["b"]);
  });
  it("computes the bonus from the opponent's fouls", () => {
    expect(bonusSides([5, 2], 5)).toEqual([false, true]);
    expect(bonusSides([1, 6], 5)).toEqual([true, false]);
  });
});

describe("phase and lock", () => {
  it("maps statuses", () => {
    expect(consolePhase("scheduled", { status: "not_started" })).toBe("not_started");
    expect(consolePhase("in_progress", { status: "in_progress" })).toBe("live");
    expect(consolePhase("completed", { status: "complete" })).toBe("awaiting");
    expect(consolePhase("in_progress", { status: "complete" })).toBe("awaiting");
    expect(consolePhase("finalized", { status: "complete" })).toBe("final");
    expect(consolePhase("forfeit", { status: "not_started" })).toBe("forfeit");
  });
  it("classifies the scoring lock", () => {
    const now = Date.parse("2026-12-11T10:00:00Z");
    expect(lockView({ userId: null, expiresAt: null }, "me", now)).toBe("free");
    expect(lockView({ userId: "me", expiresAt: "2026-12-11T10:10:00Z" }, "me", now)).toBe("mine");
    expect(lockView({ userId: "you", expiresAt: "2026-12-11T10:10:00Z" }, "me", now)).toBe("other");
    expect(lockView({ userId: "you", expiresAt: "2026-12-11T09:59:00Z" }, "me", now)).toBe("free");
  });
});

describe("describeEvent", () => {
  const ctx = {
    sportKey: "basketball",
    sides,
    eventTypes: basketball.eventTypes(basketball.defaultConfig),
    statColumns: basketball.statColumns(basketball.defaultConfig),
  };
  it("labels player events with jersey", () => {
    expect(describeEvent(ev("fg3_made", 1, { playerId: "b" }), ctx)).toEqual({ title: "3-pointer made", detail: "#7 Ana B" });
  });
  it("labels fouls, subs and clock", () => {
    expect(describeEvent(ev("foul", 2, { playerId: "x", payload: { kind: "technical" } }), ctx).title).toBe("Technical foul");
    expect(describeEvent(ev("sub", 1, { payload: { inPlayerId: "c", outPlayerId: "a" } }), ctx).detail).toBe("Ana C in for #4 Ana A");
    expect(describeEvent(ev("clock", null, { clockSeconds: 432, payload: { running: false } }), ctx)).toEqual({ title: "Clock stopped", detail: "7:12" });
    expect(describeEvent(ev("timeout", 1), ctx)).toEqual({ title: "Timeout", detail: null });
  });
  it("labels custom score and stat events", () => {
    const cols: StatColumn[] = [{ key: "pts", label: "Goals", abbr: "G" }, { key: "yc", label: "Yellow card", abbr: "YC" }];
    const c = { sportKey: "custom", sides, eventTypes: [], statColumns: cols, scoringUnit: "goal" };
    expect(describeEvent(ev("score", 1, { value: 2 }), c).title).toBe("+2 goals");
    expect(describeEvent(ev("score", 1, { value: -1 }), c).title).toBe("-1 goal (correction)");
    expect(describeEvent(ev("stat", 1, { payload: { key: "yc" } }), c).title).toBe("Yellow card");
  });
});

describe("optimistic replay", () => {
  const config = pickleball.parseConfig({});
  it("applies drafts on top of confirmed events", () => {
    const events = [ev("rally", 1, { period: 1 }), ev("rally", 1, { period: 1 })];
    const s = optimisticState("pickleball", config, events, [{ type: "rally", side: 1, playerId: null }]);
    expect(s.segments[0].score).toEqual([3, 0]);
    expect(s.extra.callout).toBe("3-0-2");
  });
  it("ignores voided events", () => {
    const events = [ev("rally", 1), ev("rally", 1, { voided: true })];
    expect(optimisticState("pickleball", config, events, []).segments[0].score).toEqual([1, 0]);
  });
  it("validates drafts with the sport module", () => {
    const bb = basketball.parseConfig({ timeoutsPerGame: 1 });
    const state = optimisticState("basketball", bb, [ev("timeout", 1)], []);
    expect(validateDraft("basketball", bb, state, { type: "timeout", side: 1, playerId: null })).toBe("No timeouts remaining");
    expect(validateDraft("basketball", bb, state, { type: "timeout", side: 2, playerId: null })).toBeNull();
  });
  it("counts rallies in the current game", () => {
    const events = [ev("rally", 1, { period: 1 }), ev("set_server", 2, { period: 2 }), ev("rally", 2, { period: 2 }), ev("rally", 2, { period: 2, voided: true })];
    expect(ralliesInCurrentSegment(events, { currentSegment: 1 })).toBe(1);
  });
});

describe("topPerformers", () => {
  it("picks the leader per column and skips zero columns", () => {
    const cols: StatColumn[] = [
      { key: "pts", label: "Points", abbr: "PTS" },
      { key: "reb", label: "Rebounds", abbr: "REB" },
      { key: "ast", label: "Assists", abbr: "AST" },
    ];
    const lines = [
      { playerId: "a", side: 1 as const, stats: { pts: 10, reb: 2, ast: 0 } },
      { playerId: "x", side: 2 as const, stats: { pts: 14, reb: 1, ast: 0 } },
    ];
    expect(topPerformers(lines, cols)).toEqual([
      { column: cols[0], playerId: "x", side: 2, value: 14 },
      { column: cols[1], playerId: "a", side: 1, value: 2 },
    ]);
  });
});

describe("ActionQueue", () => {
  it("runs tasks sequentially", async () => {
    const q = new ActionQueue();
    const order: string[] = [];
    const slow = q.enqueue(async () => {
      await new Promise((r) => setTimeout(r, 20));
      order.push("a");
      return 1;
    });
    const fast = q.enqueue(async () => {
      order.push("b");
      return 2;
    });
    expect(q.size).toBe(2);
    expect(await Promise.all([slow, fast])).toEqual([1, 2]);
    expect(order).toEqual(["a", "b"]);
    expect(q.size).toBe(0);
  });
  it("drops queued tasks after cancelPending", async () => {
    const q = new ActionQueue();
    const ran: string[] = [];
    const first = q.enqueue(async () => {
      await new Promise((r) => setTimeout(r, 10));
      ran.push("first");
      q.cancelPending();
    });
    const second = q.enqueue(async () => ran.push("second"));
    await Promise.all([first, second]);
    expect(ran).toEqual(["first"]);
    const third = await q.enqueue(async () => "third");
    expect(third).toBe("third");
  });
  it("keeps going after a rejected task", async () => {
    const q = new ActionQueue();
    const bad = q.enqueue(async () => {
      throw new Error("boom");
    });
    const good = q.enqueue(async () => "ok");
    await expect(bad).rejects.toThrow("boom");
    expect(await good).toBe("ok");
  });
});
