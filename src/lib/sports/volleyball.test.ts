import { describe, expect, it } from "vitest";
import { volleyball, volleyballExtra, type VolleyballConfig } from "./volleyball";
import type { ScoringEvent } from "./types";
import { ev, raceTo, sequence, times } from "./test-helpers";

const cfg = volleyball.defaultConfig;
const withCfg = (over: Partial<VolleyballConfig>): VolleyballConfig => ({ ...cfg, ...over });
const reduce = (events: ScoringEvent[], config = cfg) => volleyball.reduce(config, events);
const set = (a: number, b: number) => raceTo("point", a, b);

describe("volleyball config", () => {
  it("has the documented defaults", () => {
    expect(cfg).toEqual({ bestOf: 5, setPoints: 25, finalSetPoints: 15, winBy: 2, pointCap: null });
  });
  it("fills defaults and never throws on garbage", () => {
    for (const raw of [null, undefined, "x", 7, [], { bestOf: 4, setPoints: "abc", winBy: 0, pointCap: "no" }]) {
      expect(volleyball.parseConfig(raw)).toEqual(cfg);
    }
    expect(volleyball.parseConfig({ bestOf: 3, pointCap: 27 })).toEqual({ ...cfg, bestOf: 3, pointCap: 27 });
    expect(volleyball.parseConfig({ bestOf: "3", pointCap: "" })).toEqual({ ...cfg, bestOf: 3, pointCap: null });
  });
});

describe("volleyball sets", () => {
  it("starts with one empty set", () => {
    const state = volleyball.initialState(cfg);
    expect(state.status).toBe("not_started");
    expect(state.segments).toEqual([{ label: "Set 1", score: [0, 0], complete: false, winner: null }]);
    expect(state.server).toBeNull();
    expect(volleyballExtra(state)).toEqual({ timeoutsUsed: [0, 0], targetPoints: 25, firstServer: null });
    expect(reduce([])).toEqual(state);
  });

  it("wins a set 25-23", () => {
    const events = set(24, 23);
    let state = reduce(events);
    expect(state.segments[0]).toMatchObject({ score: [24, 23], complete: false });
    expect(state.score).toEqual([0, 0]);
    state = reduce([...events, ev("point", 1)]);
    expect(state.segments[0]).toEqual({ label: "Set 1", score: [25, 23], complete: true, winner: 1 });
    expect(state.score).toEqual([1, 0]);
    expect(state.totals).toEqual([25, 23]);
    expect(state.currentSegment).toBe(1);
    expect(state.segments[1]).toEqual({ label: "Set 2", score: [0, 0], complete: false, winner: null });
    expect(state.status).toBe("in_progress");
  });

  it("requires a two point lead: 25-24 continues, 26-24 wins", () => {
    const events = [...set(24, 24), ev("point", 1)];
    expect(reduce(events).segments[0]).toMatchObject({ score: [25, 24], complete: false });
    const state = reduce([...events, ev("point", 1)]);
    expect(state.segments[0]).toMatchObject({ score: [26, 24], complete: true, winner: 1 });
  });

  it("deuce can run long", () => {
    const events = [...set(30, 30), ev("point", 2)];
    expect(reduce(events).segments[0].complete).toBe(false);
    expect(reduce([...events, ev("point", 2)]).segments[0]).toMatchObject({ score: [30, 32], winner: 2 });
  });

  it("with a point cap the first side to reach it wins", () => {
    const capped = withCfg({ pointCap: 27 });
    const events = set(26, 26);
    expect(reduce(events, capped).segments[0].complete).toBe(false);
    expect(reduce([...events, ev("point", 2)], capped).segments[0]).toMatchObject({ score: [26, 27], winner: 2 });
    // without the cap 27-26 is not enough
    expect(reduce([...events, ev("point", 2)]).segments[0].complete).toBe(false);
  });

  it("plays the fifth set to 15, win by two", () => {
    const events = [...set(25, 20), ...set(20, 25), ...set(25, 20), ...set(20, 25)];
    let state = reduce(events);
    expect(state.score).toEqual([2, 2]);
    expect(state.segments[4].label).toBe("Set 5");
    expect(volleyballExtra(state).targetPoints).toBe(15);

    events.push(...set(14, 14), ev("point", 1));
    state = reduce(events);
    expect(state.segments[4]).toMatchObject({ score: [15, 14], complete: false });
    expect(state.status).toBe("in_progress");

    events.push(ev("point", 1));
    state = reduce(events);
    expect(state.segments[4]).toMatchObject({ score: [16, 14], complete: true, winner: 1 });
    expect(state.status).toBe("complete");
    expect(state.winner).toBe(1);
    expect(state.score).toEqual([3, 2]);
    expect(state.totals).toEqual([106, 104]);
  });

  it("a fifth set at 15-10 ends the match", () => {
    const events = [...set(25, 0), ...set(0, 25), ...set(25, 0), ...set(0, 25), ...set(10, 15)];
    const state = reduce(events);
    expect(state.status).toBe("complete");
    expect(state.winner).toBe(2);
    expect(state.score).toEqual([2, 3]);
  });

  it("best of 3 uses the short deciding set; a single set uses the regular target", () => {
    const bo3 = withCfg({ bestOf: 3 });
    const state = reduce([...set(25, 10), ...set(10, 25), ...set(15, 9)], bo3);
    expect(state.status).toBe("complete");
    expect(state.score).toEqual([2, 1]);

    const bo1 = withCfg({ bestOf: 1 });
    expect(reduce(set(15, 3), bo1).status).toBe("in_progress");
    expect(reduce(set(25, 3), bo1)).toMatchObject({ status: "complete", winner: 1, score: [1, 0] });
  });

  it("completes at three sets and ignores everything afterwards", () => {
    const events = [...set(25, 10), ...set(25, 12), ...set(25, 14)];
    const done = reduce(events);
    expect(done.status).toBe("complete");
    expect(done.winner).toBe(1);
    expect(done.isDraw).toBe(false);
    expect(done.score).toEqual([3, 0]);
    expect(done.segments).toHaveLength(3);
    expect(done.totals).toEqual([75, 36]);

    const late = [...events, ev("point", 2, { playerId: "b1", payload: { kind: "kill" } }), ev("service_error", 1), ev("timeout", 2)];
    expect(reduce(late)).toEqual(done);
    expect(volleyball.playerStats(cfg, late)).toEqual([]);
    expect(volleyball.validateEvent(cfg, done, ev("point", 2))).toMatch(/complete/);
    expect(volleyball.validateEvent(cfg, done, ev("attack_error", 2))).toMatch(/complete/);
    // pure stats can still be corrected after the match
    expect(volleyball.validateEvent(cfg, done, ev("dig", 2))).toBeNull();
  });

  it("undo: voiding the set-winning point reopens the set", () => {
    const events = set(25, 23);
    const last = events[events.length - 1];
    expect(reduce(events).score).toEqual([1, 0]);
    const state = reduce(events.map((e) => (e === last ? { ...e, voided: true } : e)));
    expect(state.score).toEqual([0, 0]);
    expect(state.segments).toHaveLength(1);
    expect(state.segments[0]).toMatchObject({ score: [24, 23], complete: false });
  });

  it("ignores unknown events and events without a side", () => {
    const state = reduce([ev("point", 1), ev("spike", 1), ev("point", null), ev("point", 2, { voided: true })]);
    expect(state.segments[0].score).toEqual([1, 0]);
  });
});

describe("volleyball errors and serving", () => {
  it("error events award the point to the other side", () => {
    const state = reduce([ev("attack_error", 1), ev("service_error", 1), ev("service_error", 2)]);
    expect(state.segments[0].score).toEqual([1, 2]);
    expect(state.totals).toEqual([1, 2]);
  });

  it("an opponent error can win the set", () => {
    const state = reduce([...set(24, 20), ev("attack_error", 2)]);
    expect(state.segments[0]).toMatchObject({ score: [25, 20], winner: 1 });
  });

  it("the rally winner serves next; set_server sets it explicitly", () => {
    expect(reduce([ev("point", 2)]).server).toEqual({ side: 2, playerId: null, serverNumber: null, position: null });
    const events = [ev("set_server", 1, { playerId: "a1" })];
    expect(reduce(events).status).toBe("not_started");
    expect(reduce(events).server).toMatchObject({ side: 1, playerId: "a1" });
    events.push(ev("point", 1));
    expect(reduce(events).server).toMatchObject({ side: 1, playerId: "a1" }); // keeps serving
    events.push(ev("service_error", 1));
    expect(reduce(events).server).toMatchObject({ side: 2, playerId: null });
  });

  it("alternates the first server set by set when it is known", () => {
    const events = [ev("set_server", 1), ...set(25, 10)];
    let state = reduce(events);
    expect(volleyballExtra(state).firstServer).toBe(2);
    expect(state.server?.side).toBe(2);
    events.push(...set(25, 10));
    state = reduce(events);
    expect(volleyballExtra(state).firstServer).toBe(1);
    expect(state.server?.side).toBe(1);
  });

  it("validates aces and service errors against the serving side", () => {
    const state = reduce([ev("set_server", 1)]);
    expect(volleyball.validateEvent(cfg, state, ev("point", 2, { payload: { kind: "ace" } }))).toMatch(/serving/);
    expect(volleyball.validateEvent(cfg, state, ev("point", 1, { payload: { kind: "ace" } }))).toBeNull();
    expect(volleyball.validateEvent(cfg, state, ev("service_error", 2))).toMatch(/serving/);
    expect(volleyball.validateEvent(cfg, state, ev("service_error", 1))).toBeNull();
    expect(volleyball.validateEvent(cfg, state, ev("point", 2, { payload: { kind: "kill" } }))).toBeNull();
    expect(volleyball.validateEvent(cfg, state, ev("point", 2, { payload: { kind: "dunk" } }))).toMatch(/kind/);
    expect(volleyball.validateEvent(cfg, state, ev("point"))).toMatch(/team/);
    expect(volleyball.validateEvent(cfg, state, ev("goal", 1))).toMatch(/Unknown/);
  });

  it("counts timeouts per set", () => {
    const events = [ev("timeout", 1), ev("timeout", 1), ev("timeout", 2)];
    expect(volleyballExtra(reduce(events)).timeoutsUsed).toEqual([2, 1]);
    events.push(...set(25, 0));
    expect(volleyballExtra(reduce(events)).timeoutsUsed).toEqual([0, 0]);
    expect(volleyball.teamStats(cfg, events).map((t) => t.timeouts)).toEqual([2, 1]);
  });
});

describe("volleyball statistics", () => {
  const events = [
    ev("point", 1, { playerId: "a1", payload: { kind: "kill" } }),
    ev("point", 1, { playerId: "a1", payload: { kind: "kill" } }),
    ev("point", 1, { playerId: "a1", payload: { kind: "ace" } }),
    ev("point", 1, { playerId: "a2", payload: { kind: "block" } }),
    ev("point", 1, { playerId: "a2", payload: { kind: "opponent_error" } }),
    ev("point", 1, { playerId: "a2" }),
    ev("assist", 1, { playerId: "a3" }),
    ev("dig", 1, { playerId: "a3" }),
    ev("dig", 1, { playerId: "a3" }),
    ev("attack_error", 2, { playerId: "b1" }),
    ev("service_error", 1, { playerId: "a1" }),
    ev("reception_error", 2, { playerId: "b2" }),
    ev("point", 2, { payload: { kind: "kill" } }), // team-credited
  ];

  it("credits kills, aces and blocks as player points", () => {
    const lines = volleyball.playerStats(cfg, events);
    const byId = Object.fromEntries(lines.map((l) => [l.playerId, l]));
    expect(byId.a1.stats).toEqual({
      pts: 3, kills: 2, aces: 1, blocks: 0, digs: 0, assists: 0,
      attack_errors: 0, service_errors: 1, reception_errors: 0,
    });
    expect(byId.a2.stats).toMatchObject({ pts: 1, blocks: 1, kills: 0 });
    expect(byId.a3.stats).toMatchObject({ pts: 0, digs: 2, assists: 1 });
    expect(byId.b1).toMatchObject({ side: 2, stats: { attack_errors: 1, pts: 0 } });
    expect(byId.b2.stats.reception_errors).toBe(1);
  });

  it("team stats: points match the scoreboard", () => {
    const [home, away] = volleyball.teamStats(cfg, events);
    const state = reduce(events);
    expect(state.segments[0].score).toEqual([7, 2]);
    expect([home.points, away.points]).toEqual([7, 2]);
    expect(home).toMatchObject({ pts: 4, kills: 2, aces: 1, blocks: 1, digs: 2, assists: 1, service_errors: 1 });
    expect(away).toMatchObject({ pts: 1, kills: 1, attack_errors: 1, reception_errors: 1 });
  });

  it("exposes metadata and forfeit scores", () => {
    expect(volleyball.hasSecondaryScore).toBe(true);
    expect(volleyball.leaderboardStats(cfg).map((c) => c.key)).toEqual(["pts", "kills", "aces", "blocks", "digs", "assists"]);
    expect(volleyball.statColumns(cfg)).toHaveLength(9);
    expect(volleyball.forfeitScore(cfg)).toEqual({ score: [3, 0], points: [75, 0] });
    expect(volleyball.forfeitScore(withCfg({ bestOf: 3 }))).toEqual({ score: [2, 0], points: [50, 0] });
    expect(volleyball.eventTypes(cfg).filter((d) => d.scores).map((d) => d.type)).toEqual(["point", "attack_error", "service_error"]);
  });

  it("handles a long random-ish rally log consistently", () => {
    const events = [...sequence("point", "1212121211"), ...times(3, () => ev("attack_error", 2))];
    const state = reduce(events);
    expect(state.totals).toEqual([9, 4]);
    expect(state.totals[0] + state.totals[1]).toBe(events.length);
  });
});
