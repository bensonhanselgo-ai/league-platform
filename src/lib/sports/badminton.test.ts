import { describe, expect, it } from "vitest";
import { badminton, badmintonExtra, type BadmintonConfig } from "./badminton";
import type { ScoringEvent } from "./types";
import { ev, raceTo, sequence, times } from "./test-helpers";

const cfg = badminton.defaultConfig;
const withCfg = (over: Partial<BadmintonConfig>): BadmintonConfig => ({ ...cfg, ...over });
const reduce = (events: ScoringEvent[], config = cfg) => badminton.reduce(config, events);
const game = (a: number, b: number) => raceTo("rally", a, b);

describe("badminton config", () => {
  it("has the documented defaults", () => {
    expect(cfg).toEqual({ bestOf: 3, gamePoints: 21, winBy: 2, pointCap: 30, format: "singles" });
  });
  it("fills defaults and never throws on garbage", () => {
    for (const raw of [null, undefined, "x", 0, [], { bestOf: 2, gamePoints: null, format: "triples" }]) {
      expect(badminton.parseConfig(raw)).toEqual(cfg);
    }
    expect(badminton.parseConfig({ format: "mixed_doubles", pointCap: null, gamePoints: 15 })).toEqual({
      ...cfg, format: "mixed_doubles", pointCap: null, gamePoints: 15,
    });
  });
});

describe("badminton games", () => {
  it("starts empty", () => {
    const state = badminton.initialState(cfg);
    expect(state).toMatchObject({ status: "not_started", score: [0, 0], totals: [0, 0], server: null });
    expect(state.segments.map((s) => s.label)).toEqual(["Game 1"]);
    expect(badmintonExtra(state)).toEqual({ currentRun: { side: null, length: 0 }, longestRun: [0, 0] });
    expect(reduce([])).toEqual(state);
  });

  it("wins a game at 21", () => {
    const events = game(20, 15);
    expect(reduce(events).segments[0]).toMatchObject({ score: [20, 15], complete: false });
    const state = reduce([...events, ev("rally", 1)]);
    expect(state.segments[0]).toEqual({ label: "Game 1", score: [21, 15], complete: true, winner: 1 });
    expect(state.score).toEqual([1, 0]);
    expect(state.segments[1].label).toBe("Game 2");
    expect(state.currentSegment).toBe(1);
  });

  it("20-20 needs a two point lead: 21-20 continues, 22-20 wins", () => {
    const events = [...game(20, 20), ev("rally", 1)];
    expect(reduce(events).segments[0]).toMatchObject({ score: [21, 20], complete: false });
    expect(reduce([...events, ev("rally", 2)]).segments[0]).toMatchObject({ score: [21, 21], complete: false });
    expect(reduce([...events, ev("rally", 1)]).segments[0]).toMatchObject({ score: [22, 20], complete: true, winner: 1 });
  });

  it("29-29: the 30th point wins (cap)", () => {
    const events = game(29, 29);
    expect(reduce(events).segments[0]).toMatchObject({ score: [29, 29], complete: false });
    expect(reduce([...events, ev("rally", 2)]).segments[0]).toMatchObject({ score: [29, 30], complete: true, winner: 2 });
    // 29-28 is not yet won, 30-28 is
    const near = [...game(28, 28), ev("rally", 1)];
    expect(reduce(near).segments[0].complete).toBe(false);
    expect(reduce([...near, ev("rally", 1)]).segments[0]).toMatchObject({ score: [30, 28], winner: 1 });
  });

  it("without a cap the game continues past 30", () => {
    const uncapped = withCfg({ pointCap: null });
    const events = [...game(29, 29), ev("rally", 2)];
    expect(reduce(events, uncapped).segments[0].complete).toBe(false);
    expect(reduce([...events, ev("rally", 2)], uncapped).segments[0]).toMatchObject({ score: [29, 31], winner: 2 });
  });

  it("completes a best-of-three match and ignores later rallies", () => {
    const events = [...game(21, 10), ...game(15, 21), ...game(21, 19)];
    const done = reduce(events);
    expect(done).toMatchObject({ status: "complete", winner: 1, isDraw: false, score: [2, 1], totals: [57, 50] });
    expect(done.segments).toHaveLength(3);
    const late = [...events, ev("rally", 2, { playerId: "p2" }), ev("set_server", 2)];
    expect(reduce(late)).toEqual(done);
    expect(badminton.teamStats(cfg, late)).toEqual(badminton.teamStats(cfg, events));
    expect(badminton.validateEvent(cfg, done, ev("rally", 2))).toMatch(/complete/);
  });

  it("a 2-0 match never opens a third game", () => {
    const state = reduce([...game(21, 5), ...game(21, 5)]);
    expect(state.status).toBe("complete");
    expect(state.segments).toHaveLength(2);
    expect(state.score).toEqual([2, 0]);
  });

  it("undo: voiding the winning rally reopens the game", () => {
    const events = game(21, 19);
    const last = events[events.length - 1];
    const state = reduce(events.map((e) => (e === last ? { ...e, voided: true } : e)));
    expect(state.segments).toHaveLength(1);
    expect(state.segments[0]).toMatchObject({ score: [20, 19], complete: false });
  });

  it("validates events", () => {
    const state = badminton.initialState(cfg);
    expect(badminton.validateEvent(cfg, state, ev("rally", 1))).toBeNull();
    expect(badminton.validateEvent(cfg, state, ev("set_server", 2))).toBeNull();
    expect(badminton.validateEvent(cfg, state, ev("rally"))).toMatch(/side/);
    expect(badminton.validateEvent(cfg, state, ev("point", 1))).toMatch(/Unknown/);
    expect(badminton.validateEvent(cfg, state, ev("rally", 1, { payload: { kind: "volley" } }))).toMatch(/kind/);
    const serving = reduce([ev("set_server", 1)]);
    expect(badminton.validateEvent(cfg, serving, ev("rally", 2, { payload: { kind: "serve" } }))).toMatch(/serving/);
    expect(badminton.validateEvent(cfg, serving, ev("rally", 1, { payload: { kind: "serve" } }))).toBeNull();
  });
});

describe("badminton serving", () => {
  it("tracks server and service court by the server's score parity", () => {
    const events = [ev("set_server", 1, { playerId: "p1" })];
    expect(reduce(events).status).toBe("not_started");
    expect(reduce(events).server).toEqual({ side: 1, playerId: "p1", serverNumber: null, position: "right" });

    events.push(ev("rally", 1)); // 1-0
    expect(reduce(events).server).toMatchObject({ side: 1, playerId: "p1", position: "left" });
    events.push(ev("rally", 1)); // 2-0
    expect(reduce(events).server).toMatchObject({ side: 1, position: "right" });
    events.push(ev("rally", 2, { playerId: "p2" })); // 2-1, service over: side 2 serves from the left
    expect(reduce(events).server).toMatchObject({ side: 2, playerId: "p2", position: "left" });
    events.push(ev("rally", 2)); // 2-2
    expect(reduce(events).server).toMatchObject({ side: 2, position: "right" });
    events.push(ev("rally", 1)); // 3-2: side 1 serves again, 3 is odd; singles remembers p1
    expect(reduce(events).server).toEqual({ side: 1, playerId: "p1", serverNumber: null, position: "left" });
  });

  it("without set_server the first rally winner becomes the server", () => {
    expect(reduce([ev("rally", 2)]).server).toMatchObject({ side: 2, position: "left" });
  });

  it("the winner of a game serves first in the next, from the right", () => {
    const state = reduce([ev("set_server", 1), ...game(19, 21)]);
    expect(state.currentSegment).toBe(1);
    expect(state.server).toMatchObject({ side: 2, position: "right" });
  });

  it("doubles: the server's identity is unknown after a service change", () => {
    const doubles = withCfg({ format: "doubles" });
    const events = [ev("set_server", 1, { playerId: "a1" }), ev("rally", 1, { playerId: "a2" })];
    expect(reduce(events, doubles).server).toMatchObject({ side: 1, playerId: "a1", position: "left" });
    events.push(ev("rally", 2, { playerId: "b1" }));
    expect(reduce(events, doubles).server).toMatchObject({ side: 2, playerId: null });
    events.push(ev("set_server", 2, { playerId: "b2" }));
    expect(reduce(events, doubles).server).toMatchObject({ side: 2, playerId: "b2", position: "left" });
  });
});

describe("badminton statistics", () => {
  const events = [
    ev("set_server", 1, { playerId: "p1" }),
    ev("rally", 1, { playerId: "p1", payload: { kind: "smash" } }), // service point
    ev("rally", 1, { playerId: "p1", payload: { kind: "opponent_error" } }), // service point
    ev("rally", 2, { playerId: "p2", payload: { kind: "drop" } }), // receiving
    ev("rally", 2, { playerId: "p2", payload: { kind: "serve" } }), // service point
    ev("rally", 2, { playerId: "p2" }), // service point
    ev("rally", 1, { payload: { kind: "net" } }), // no player: team only
  ];

  it("credits points, service points and winners", () => {
    const lines = badminton.playerStats(cfg, events);
    expect(lines).toEqual([
      { playerId: "p1", side: 1, stats: { points_won: 2, service_points: 2, winners: 1 } },
      { playerId: "p2", side: 2, stats: { points_won: 3, service_points: 2, winners: 2 } },
    ]);
  });

  it("team stats: points, service points and longest run", () => {
    const [one, two] = badminton.teamStats(cfg, events);
    expect(one).toEqual({ points: 3, service_points: 2, longest_run: 2 });
    expect(two).toEqual({ points: 3, service_points: 2, longest_run: 3 });
    expect(reduce(events).segments[0].score).toEqual([3, 3]);
  });

  it("does not count a service point when the server is unknown", () => {
    const [one] = badminton.teamStats(cfg, [ev("rally", 1), ev("rally", 1)]);
    expect(one).toMatchObject({ points: 2, service_points: 1 });
  });

  it("tracks runs within a game and resets them between games", () => {
    const events = sequence("rally", "1112211112");
    const extra = badmintonExtra(reduce(events));
    expect(extra.longestRun).toEqual([4, 2]);
    expect(extra.currentRun).toEqual({ side: 2, length: 1 });
    const afterGame = badmintonExtra(reduce(times(21, () => ev("rally", 1))));
    expect(afterGame.currentRun).toEqual({ side: null, length: 0 });
    expect(afterGame.longestRun).toEqual([21, 0]);
  });

  it("exposes metadata and forfeit scores", () => {
    expect(badminton.hasSecondaryScore).toBe(true);
    expect(badminton.scoreLabel).toBe("GAMES");
    expect(badminton.statColumns(cfg).map((c) => c.key)).toEqual(["points_won", "service_points", "winners"]);
    expect(badminton.leaderboardStats(cfg).map((c) => c.key)).toEqual(["points_won", "service_points", "winners"]);
    expect(badminton.forfeitScore(cfg)).toEqual({ score: [2, 0], points: [42, 0] });
    expect(badminton.forfeitScore(withCfg({ bestOf: 1, gamePoints: 15 }))).toEqual({ score: [1, 0], points: [15, 0] });
  });
});
