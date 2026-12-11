import { describe, expect, it } from "vitest";
import { basketball, basketballExtra, type BasketballConfig } from "./basketball";
import type { ScoringEvent } from "./types";
import { ev, times } from "./test-helpers";

const cfg = basketball.defaultConfig;
const withCfg = (over: Partial<BasketballConfig>): BasketballConfig => ({ ...cfg, ...over });
const reduce = (events: ScoringEvent[], config = cfg) => basketball.reduce(config, events);
const input = (e: ScoringEvent) => e;

/** A regulation game: side 1 scores `a` twos and side 2 `b` twos in Q1, then all 4 periods end. */
const regulation = (a: number, b: number): ScoringEvent[] => [
  ev("period_start"),
  ...times(a, () => ev("fg2_made", 1)),
  ...times(b, () => ev("fg2_made", 2)),
  ...times(4, () => ev("period_end")),
];

describe("basketball config", () => {
  it("has the documented defaults", () => {
    expect(cfg).toEqual({
      periods: 4,
      periodMinutes: 10,
      overtimeMinutes: 5,
      foulLimit: 5,
      teamFoulBonus: 5,
      timeoutsPerGame: 5,
      allowDraw: false,
      forfeitScore: 20,
    });
  });

  it("keeps valid fields and replaces only the invalid ones", () => {
    const parsed = basketball.parseConfig({ periods: 2, periodMinutes: "x", foulLimit: -3, allowDraw: true });
    expect(parsed).toEqual({ ...cfg, periods: 2, allowDraw: true });
  });

  it("never throws on garbage", () => {
    for (const raw of [null, undefined, 42, "nope", [], [1, 2], () => 1, { periods: {} }]) {
      expect(basketball.parseConfig(raw)).toEqual(cfg);
    }
  });

  it("accepts numeric strings from forms", () => {
    expect(basketball.parseConfig({ periods: "2", periodMinutes: "20" })).toMatchObject({ periods: 2, periodMinutes: 20 });
  });
});

describe("basketball initial state", () => {
  it("starts with all regulation periods and a full clock", () => {
    const state = basketball.initialState(cfg);
    expect(state.status).toBe("not_started");
    expect(state.segments.map((s) => s.label)).toEqual(["Q1", "Q2", "Q3", "Q4"]);
    expect(state.score).toEqual([0, 0]);
    expect(basketballExtra(state)).toEqual({
      teamFouls: [0, 0],
      timeoutsUsed: [0, 0],
      clock: { running: false, seconds: 600, at: null },
      playerFouls: {},
      technicalFouls: {},
      onCourt: [[], []],
    });
    expect(reduce([])).toEqual(state);
  });

  it("labels two periods as halves", () => {
    expect(basketball.initialState(withCfg({ periods: 2 })).segments.map((s) => s.label)).toEqual(["H1", "H2"]);
  });
});

describe("basketball scoring", () => {
  it("plays a full game across four quarters", () => {
    const events = [
      ev("period_start"),
      ev("fg2_made", 1, { playerId: "a1" }),
      ev("fg3_made", 2, { playerId: "b1" }),
      ev("ft_made", 1, { playerId: "a2" }),
      ev("period_end"),
      ev("period_start"),
      ev("fg3_made", 1),
      ev("period_end"),
      ev("fg2_made", 2),
      ev("fg2_made", 2),
      ev("period_end"),
      ev("ft_made", 1),
      ev("ft_made", 1),
    ];
    let state = reduce(events);
    expect(state.status).toBe("in_progress");
    expect(state.currentSegment).toBe(3);
    expect(state.segments.map((s) => s.score)).toEqual([[3, 3], [3, 0], [0, 4], [2, 0]]);
    expect(state.segments.map((s) => s.complete)).toEqual([true, true, true, false]);
    expect(state.segments.map((s) => s.winner)).toEqual([null, 1, 2, null]);
    expect(state.score).toEqual([8, 7]);
    expect(state.totals).toEqual([8, 7]);

    // Final period ends decided: no overtime, but the game waits for game_end.
    events.push(ev("period_end"));
    state = reduce(events);
    expect(state.status).toBe("in_progress");
    expect(state.segments).toHaveLength(4);
    expect(state.segments[3].complete).toBe(true);
    expect(state.winner).toBeNull();
    expect(basketball.validateEvent(cfg, state, input(ev("fg2_made", 1)))).toMatch(/final period/);
    expect(basketball.validateEvent(cfg, state, input(ev("period_end")))).toMatch(/already ended/);
    expect(basketball.validateEvent(cfg, state, input(ev("game_end")))).toBeNull();
    // A basket slipped in at this point is not scored.
    expect(reduce([...events, ev("fg2_made", 2)]).score).toEqual([8, 7]);

    events.push(ev("game_end"));
    state = reduce(events);
    expect(state.status).toBe("complete");
    expect(state.winner).toBe(1);
    expect(state.isDraw).toBe(false);
    expect(state.score).toEqual([8, 7]);
  });

  it("attributes points to the reducer's current period, not the event's period field", () => {
    const state = reduce([ev("fg2_made", 1, { period: 3 }), ev("period_end"), ev("fg3_made", 2, { period: 1 })]);
    expect(state.segments[0].score).toEqual([2, 0]);
    expect(state.segments[1].score).toEqual([0, 3]);
  });

  it("starts the game implicitly on the first basket", () => {
    expect(reduce([ev("fg2_made", 2)]).status).toBe("in_progress");
  });

  it("ignores unknown events, missing sides and voided events", () => {
    const state = reduce([
      ev("fg2_made", 1),
      ev("slam_dunk_contest", 1),
      ev("fg3_made", null),
      ev("fg3_made", 2, { voided: true }),
    ]);
    expect(state.score).toEqual([2, 0]);
  });

  it("undo: voiding an event removes it from score and stats", () => {
    const three = ev("fg3_made", 1, { playerId: "a1" });
    const events = [ev("fg2_made", 1, { playerId: "a1" }), three];
    expect(reduce(events).score).toEqual([5, 0]);
    const undone = events.map((e) => (e.id === three.id ? { ...e, voided: true } : e));
    expect(reduce(undone).score).toEqual([2, 0]);
    expect(basketball.playerStats(cfg, undone)[0].stats).toMatchObject({ pts: 2, fgm: 1, fga: 1, fg3m: 0, fg3a: 0 });
  });

  it("undo of a period_end reopens the period", () => {
    const first = ev("fg2_made", 1);
    const end = ev("period_end");
    const events = [first, end, ev("fg2_made", 2)];
    expect(reduce(events).segments.map((s) => s.score)).toEqual([[2, 0], [0, 2], [0, 0], [0, 0]]);
    const state = reduce(events.map((e) => (e === end ? { ...e, voided: true } : e)));
    expect(state.segments[0].score).toEqual([2, 2]);
    expect(state.currentSegment).toBe(0);
  });

  it("replays by seq regardless of array order", () => {
    const a = ev("fg2_made", 1);
    const b = ev("period_end");
    const c = ev("fg3_made", 2);
    expect(reduce([c, a, b])).toEqual(reduce([a, b, c]));
    expect(reduce([c, a, b]).segments[1].score).toEqual([0, 3]);
  });

  it("does not mutate its input", () => {
    const events = [ev("fg2_made", 1), ev("period_end"), ev("fg2_made", 2)].reverse();
    const snapshot = JSON.stringify(events);
    reduce(events);
    basketball.playerStats(cfg, events);
    expect(JSON.stringify(events)).toBe(snapshot);
  });
});

describe("basketball overtime and game end", () => {
  it("appends OT1 when regulation ends tied", () => {
    const state = reduce(regulation(10, 10));
    expect(state.status).toBe("in_progress");
    expect(state.segments.map((s) => s.label)).toEqual(["Q1", "Q2", "Q3", "Q4", "OT1"]);
    expect(state.currentSegment).toBe(4);
    expect(basketballExtra(state).clock.seconds).toBe(300);
  });

  it("rejects and ignores game_end while tied", () => {
    const events = [...regulation(10, 10)];
    const state = reduce(events);
    expect(basketball.validateEvent(cfg, state, input(ev("game_end")))).toMatch(/tied/);
    expect(reduce([...events, ev("game_end")]).status).toBe("in_progress");
    // also before any period has ended
    expect(basketball.validateEvent(cfg, basketball.initialState(cfg), input(ev("game_end")))).toMatch(/tied/);
  });

  it("keeps adding overtimes until one ends decided", () => {
    const events = [
      ...regulation(10, 10),
      ev("fg2_made", 1),
      ev("fg2_made", 2),
      ev("period_end"), // OT1 tied → OT2
      ev("fg3_made", 2),
      ev("period_end"), // OT2 decided
    ];
    let state = reduce(events);
    expect(state.segments.map((s) => s.label)).toEqual(["Q1", "Q2", "Q3", "Q4", "OT1", "OT2"]);
    expect(state.segments[5].score).toEqual([0, 3]);
    expect(state.status).toBe("in_progress");
    state = reduce([...events, ev("game_end")]);
    expect(state.status).toBe("complete");
    expect(state.winner).toBe(2);
    expect(state.score).toEqual([22, 25]);
  });

  it("allows a draw when configured", () => {
    const draw = withCfg({ allowDraw: true });
    const events = regulation(5, 5);
    let state = reduce(events, draw);
    expect(state.segments).toHaveLength(4);
    expect(basketball.validateEvent(draw, state, input(ev("game_end")))).toBeNull();
    state = reduce([...events, ev("game_end")], draw);
    expect(state.status).toBe("complete");
    expect(state.winner).toBeNull();
    expect(state.isDraw).toBe(true);
  });

  it("game_end may be called early when one side leads", () => {
    const state = reduce([ev("fg2_made", 1), ev("game_end")]);
    expect(state.status).toBe("complete");
    expect(state.winner).toBe(1);
    expect(state.segments[0].complete).toBe(true);
  });

  it("ignores scoring and flow events after completion", () => {
    const events = [ev("fg2_made", 1, { playerId: "a1" }), ev("game_end")];
    const done = reduce(events);
    const late = [...events, ev("fg3_made", 2, { playerId: "b1" }), ev("period_end"), ev("timeout", 1), ev("game_end")];
    expect(reduce(late)).toEqual(done);
    expect(basketball.playerStats(cfg, late).map((l) => l.playerId)).toEqual(["a1"]);
    expect(basketball.validateEvent(cfg, done, input(ev("fg2_made", 2)))).toMatch(/complete/);
    expect(basketball.validateEvent(cfg, done, input(ev("period_start")))).toMatch(/complete/);
  });

  it("still accepts stat-only corrections after completion", () => {
    const events = [ev("fg2_made", 1, { playerId: "a1" }), ev("game_end"), ev("assist", 1, { playerId: "a2" })];
    expect(basketball.validateEvent(cfg, reduce(events), input(ev("reb_def", 1)))).toBeNull();
    const a2 = basketball.playerStats(cfg, events).find((l) => l.playerId === "a2");
    expect(a2?.stats.ast).toBe(1);
    expect(reduce(events).score).toEqual([2, 0]);
  });
});

describe("basketball fouls, timeouts, clock, lineups", () => {
  it("resets team fouls every period and counts player fouls across the game", () => {
    const events = [
      ev("foul", 1, { playerId: "a1" }),
      ev("foul", 1, { playerId: "a2" }),
      ev("foul", 2, { playerId: "b1", payload: { kind: "personal" } }),
    ];
    expect(basketballExtra(reduce(events)).teamFouls).toEqual([2, 1]);
    events.push(ev("period_end"));
    expect(basketballExtra(reduce(events)).teamFouls).toEqual([0, 0]);
    events.push(ev("foul", 1, { playerId: "a1" }));
    const extra = basketballExtra(reduce(events));
    expect(extra.teamFouls).toEqual([1, 0]);
    expect(extra.playerFouls).toEqual({ a1: 2, a2: 1, b1: 1 });
  });

  it("carries team fouls from the last regulation period into overtime", () => {
    const events = [
      ...times(3, () => ev("period_end")),
      ...times(4, () => ev("foul", 1, { playerId: "a1" })),
      ev("period_end"), // 0-0 → OT1
    ];
    const state = reduce(events);
    expect(state.segments[state.currentSegment].label).toBe("OT1");
    expect(basketballExtra(state).teamFouls).toEqual([4, 0]);
  });

  it("counts fouls to the foul limit and blocks a fouled-out player from re-entering", () => {
    const events = times(5, () => ev("foul", 1, { playerId: "a1" }));
    const state = reduce(events);
    expect(basketballExtra(state).playerFouls.a1).toBe(cfg.foulLimit);
    expect(basketball.playerStats(cfg, events)[0].stats.pf).toBe(5);
    const sub = ev("sub", 1, { payload: { inPlayerId: "a1", outPlayerId: "a2" } });
    expect(basketball.validateEvent(cfg, state, input(sub))).toMatch(/fouled out/);
  });

  it("tracks technical fouls separately from personal fouls", () => {
    const events = [
      ev("foul", 1, { playerId: "a1", payload: { kind: "technical" } }),
      ev("foul", 1, { playerId: "a1" }),
    ];
    const state = reduce(events);
    const extra = basketballExtra(state);
    expect(extra.playerFouls).toEqual({ a1: 1 });
    expect(extra.technicalFouls).toEqual({ a1: 1 });
    expect(extra.teamFouls).toEqual([1, 0]);
    expect(basketball.playerStats(cfg, events)[0].stats.pf).toBe(1);
    expect(basketball.teamStats(cfg, events)[0]).toMatchObject({ pf: 1, tf: 1 });
    expect(basketball.validateEvent(cfg, state, input(ev("foul", 1, { payload: { kind: "flagrant" } })))).toMatch(/foul kind/);
  });

  it("counts timeouts and rejects them once used up", () => {
    const events = [...times(5, () => ev("timeout", 1)), ev("timeout", 2)];
    const state = reduce(events);
    expect(basketballExtra(state).timeoutsUsed).toEqual([5, 1]);
    expect(basketball.validateEvent(cfg, state, input(ev("timeout", 1)))).toMatch(/No timeouts/);
    expect(basketball.validateEvent(cfg, state, input(ev("timeout", 2)))).toBeNull();
    expect(basketball.teamStats(cfg, events).map((t) => t.timeouts)).toEqual([5, 1]);
  });

  it("tracks the clock from clock events", () => {
    const events = [
      ev("period_start"),
      ev("clock", null, { clockSeconds: 600, payload: { running: true, at: "2026-01-10T10:00:00.000Z" } }),
    ];
    expect(basketballExtra(reduce(events)).clock).toEqual({ running: true, seconds: 600, at: "2026-01-10T10:00:00.000Z" });
    events.push(ev("clock", null, { clockSeconds: 432, payload: { running: false, at: "2026-01-10T10:02:48.000Z" } }));
    expect(basketballExtra(reduce(events)).clock).toEqual({ running: false, seconds: 432, at: "2026-01-10T10:02:48.000Z" });
  });

  it("derives remaining time from timestamps when a stop carries no reading", () => {
    const state = reduce([
      ev("clock", null, { clockSeconds: 600, payload: { running: true, at: "2026-01-10T10:00:00.000Z" } }),
      ev("clock", null, { payload: { running: false, at: "2026-01-10T10:01:30.000Z" } }),
    ]);
    expect(basketballExtra(state).clock).toMatchObject({ running: false, seconds: 510 });
  });

  it("resets the clock for the next period and stops it at game end", () => {
    const running = ev("clock", null, { clockSeconds: 12, payload: { running: true, at: "2026-01-10T10:00:00.000Z" } });
    expect(basketballExtra(reduce([running, ev("period_end")])).clock).toEqual({ running: false, seconds: 600, at: null });
    expect(basketballExtra(reduce([ev("fg2_made", 1), running, ev("game_end")])).clock.running).toBe(false);
    expect(basketball.validateEvent(cfg, basketball.initialState(cfg), input(ev("clock")))).toMatch(/running/);
  });

  it("maintains on-court players from lineup and sub events", () => {
    const events = [
      ev("lineup", 1, { payload: { playerIds: ["a1", "a2", "a3", "a4", "a5"] } }),
      ev("lineup", 2, { payload: { playerIds: ["b1", "b2"] } }),
      ev("sub", 1, { payload: { inPlayerId: "a6", outPlayerId: "a2" } }),
    ];
    const state = reduce(events);
    expect(state.status).toBe("not_started");
    expect(basketballExtra(state).onCourt).toEqual([["a1", "a3", "a4", "a5", "a6"], ["b1", "b2"]]);

    const v = (payload: Record<string, unknown>) => basketball.validateEvent(cfg, state, input(ev("sub", 1, { payload })));
    expect(v({ inPlayerId: "a2", outPlayerId: "a1" })).toBeNull();
    expect(v({ inPlayerId: "a2", outPlayerId: "zz" })).toMatch(/not on the court/);
    expect(v({ inPlayerId: "a3", outPlayerId: "a1" })).toMatch(/already on the court/);
    expect(v({ inPlayerId: "a1", outPlayerId: "a1" })).toMatch(/themselves/);
    expect(v({ inPlayerId: "a2" })).toMatch(/both/);
    expect(basketball.validateEvent(cfg, state, input(ev("lineup", 1, { payload: { playerIds: "a1" } })))).toMatch(/list/);
  });
});

describe("basketball validateEvent basics", () => {
  const fresh = basketball.initialState(cfg);
  it("rejects unknown types and missing sides", () => {
    expect(basketball.validateEvent(cfg, fresh, input(ev("goal", 1)))).toMatch(/Unknown/);
    expect(basketball.validateEvent(cfg, fresh, input(ev("fg2_made")))).toMatch(/team/);
    expect(basketball.validateEvent(cfg, fresh, input(ev("reb_off")))).toMatch(/team/);
  });
  it("accepts ordinary events", () => {
    for (const type of ["fg2_made", "fg3_made", "ft_made", "fg2_miss", "reb_def", "foul", "timeout"]) {
      expect(basketball.validateEvent(cfg, fresh, input(ev(type, 1)))).toBeNull();
    }
    expect(basketball.validateEvent(cfg, fresh, input(ev("period_start")))).toBeNull();
    expect(basketball.validateEvent(cfg, fresh, input(ev("period_end")))).toBeNull();
  });
});

describe("basketball statistics", () => {
  const events = [
    ev("fg2_made", 1, { playerId: "a1" }),
    ev("fg2_miss", 1, { playerId: "a1" }),
    ev("fg3_made", 1, { playerId: "a1" }),
    ev("fg3_miss", 1, { playerId: "a1" }),
    ev("fg3_miss", 1, { playerId: "a1" }),
    ev("ft_made", 1, { playerId: "a1" }),
    ev("ft_miss", 1, { playerId: "a1" }),
    ev("reb_off", 1, { playerId: "a1" }),
    ev("reb_def", 1, { playerId: "a1" }),
    ev("reb_def", 1, { playerId: "a1" }),
    ev("assist", 1, { playerId: "a2" }),
    ev("steal", 1, { playerId: "a2" }),
    ev("block", 1, { playerId: "a2" }),
    ev("turnover", 1, { playerId: "a2" }),
    ev("foul", 1, { playerId: "a2" }),
    ev("fg2_made", 1), // team-credited
    ev("fg3_made", 2, { playerId: "b1" }),
    ev("reb_def", 2), // team rebound
    ev("timeout", 2),
  ];

  it("computes the box score (fga includes threes, reb = oreb + dreb)", () => {
    const lines = basketball.playerStats(cfg, events);
    expect(lines.map((l) => [l.playerId, l.side])).toEqual([["a1", 1], ["a2", 1], ["b1", 2]]);
    expect(lines[0].stats).toEqual({
      pts: 6, fgm: 2, fga: 5, fg3m: 1, fg3a: 3, ftm: 1, fta: 2,
      oreb: 1, dreb: 2, reb: 3, ast: 0, stl: 0, blk: 0, tov: 0, pf: 0,
    });
    expect(lines[1].stats).toMatchObject({ pts: 0, ast: 1, stl: 1, blk: 1, tov: 1, pf: 1 });
    for (const line of lines) expect(line.stats.reb).toBe(line.stats.oreb + line.stats.dreb);
  });

  it("team totals include team-credited events and match the scoreboard", () => {
    const [home, away] = basketball.teamStats(cfg, events);
    const state = reduce(events);
    expect(home.pts).toBe(8);
    expect(away.pts).toBe(3);
    expect([home.pts, away.pts]).toEqual(state.score);
    expect(home).toMatchObject({ fgm: 3, fga: 6, fg3m: 1, fg3a: 3, reb: 3, timeouts: 0 });
    expect(away).toMatchObject({ fgm: 1, fga: 1, fg3m: 1, fg3a: 1, dreb: 1, reb: 1, timeouts: 1 });
  });

  it("exposes the stat columns and leaderboard stats", () => {
    expect(basketball.statColumns(cfg).map((c) => c.abbr)).toEqual([
      "PTS", "FGM", "FGA", "3PM", "3PA", "FTM", "FTA", "OREB", "DREB", "REB", "AST", "STL", "BLK", "TO", "PF",
    ]);
    expect(basketball.leaderboardStats(cfg).map((c) => c.key)).toEqual(["pts", "reb", "ast", "stl", "blk", "fg3m"]);
    const keys = Object.keys(basketball.playerStats(cfg, events)[0].stats);
    expect(keys).toEqual(basketball.statColumns(cfg).map((c) => c.key));
  });

  it("describes every event type once and awards the forfeit score", () => {
    const types = basketball.eventTypes(cfg).map((d) => d.type);
    expect(new Set(types).size).toBe(types.length);
    expect(basketball.eventTypes(cfg).filter((d) => d.scores).map((d) => d.type)).toEqual(["fg2_made", "fg3_made", "ft_made"]);
    expect(basketball.forfeitScore(cfg)).toEqual({ score: [20, 0] });
    expect(basketball.forfeitScore(withCfg({ forfeitScore: 2 }))).toEqual({ score: [2, 0] });
  });
});
