import { describe, expect, it } from "vitest";
import { pickleball, pickleballExtra, type PickleballConfig } from "./pickleball";
import type { ScoringEvent } from "./types";
import { ev, sequence, times } from "./test-helpers";

const cfg = pickleball.defaultConfig;
const withCfg = (over: Partial<PickleballConfig>): PickleballConfig => ({ ...cfg, ...over });
const singles = withCfg({ format: "singles" });
const rallyDoubles = withCfg({ scoring: "rally" });
const reduce = (events: ScoringEvent[], config = cfg) => pickleball.reduce(config, events);
const callout = (events: ScoringEvent[], config = cfg) => pickleballExtra(reduce(events, config)).callout;
const rally = (sides: string) => sequence("rally", sides);
const won = (side: 1 | 2, n: number) => times(n, () => ev("rally", side));

describe("pickleball config", () => {
  it("has the documented defaults", () => {
    expect(cfg).toEqual({ bestOf: 3, gamePoints: 11, winBy: 2, pointCap: null, scoring: "side_out", format: "doubles" });
  });
  it("fills defaults and never throws on garbage", () => {
    for (const raw of [null, undefined, "x", 3, [], { bestOf: 7, scoring: "tennis", format: 2, winBy: 2.5 }]) {
      expect(pickleball.parseConfig(raw)).toEqual(cfg);
    }
    expect(pickleball.parseConfig({ scoring: "rally", gamePoints: 15, pointCap: 21, format: "singles" })).toEqual({
      ...cfg, scoring: "rally", gamePoints: 15, pointCap: 21, format: "singles",
    });
  });
});

describe("pickleball doubles, side-out scoring", () => {
  it("starts at 0-0-2 with side 1 serving from the right", () => {
    const state = pickleball.initialState(cfg);
    expect(state.status).toBe("not_started");
    expect(state.server).toEqual({ side: 1, playerId: null, serverNumber: 2, position: "right" });
    expect(pickleballExtra(state)).toEqual({ callout: "0-0-2", sideOuts: [0, 0], firstServer: 1 });
    expect(reduce([])).toEqual(state);
  });

  it("first-server exception: the opening team has a single service turn", () => {
    // Side 1 (server 2) loses the very first rally → immediate side out, no second server.
    const state = reduce(rally("2"));
    expect(state.segments[0].score).toEqual([0, 0]);
    expect(state.server).toMatchObject({ side: 2, serverNumber: 1, position: "right" });
    expect(pickleballExtra(state)).toMatchObject({ callout: "0-0-1", sideOuts: [0, 1] });
  });

  it("walks through server numbers, side outs and call-outs", () => {
    const events: ScoringEvent[] = [];
    const step = (side: 1 | 2) => {
      events.push(ev("rally", side));
      const state = reduce(events);
      return { score: state.segments[0].score, server: state.server, ...pickleballExtra(state) };
    };

    // Serving side wins: point, same server, switches court.
    expect(step(1)).toMatchObject({ score: [1, 0], callout: "1-0-2", server: { side: 1, serverNumber: 2, position: "left" } });
    expect(step(1)).toMatchObject({ score: [2, 0], callout: "2-0-2", server: { side: 1, serverNumber: 2, position: "right" } });
    // Receivers win against the opening (second) server: side out, they start with server 1.
    expect(step(2)).toMatchObject({ score: [2, 0], callout: "0-2-1", sideOuts: [0, 1], server: { side: 2, serverNumber: 1, position: "right" } });
    expect(step(2)).toMatchObject({ score: [2, 1], callout: "1-2-1", server: { side: 2, serverNumber: 1, position: "left" } });
    // Receivers win against server 1: no point, serve passes to the partner (server 2).
    expect(step(1)).toMatchObject({ score: [2, 1], callout: "1-2-2", sideOuts: [0, 1], server: { side: 2, serverNumber: 2, position: "left" } });
    expect(step(2)).toMatchObject({ score: [2, 2], callout: "2-2-2", server: { side: 2, serverNumber: 2, position: "right" } });
    // Receivers win against server 2: side out.
    expect(step(1)).toMatchObject({ score: [2, 2], callout: "2-2-1", sideOuts: [1, 1], server: { side: 1, serverNumber: 1, position: "right" } });
    // From now on side 1 gets both servers too.
    expect(step(2)).toMatchObject({ score: [2, 2], callout: "2-2-2", sideOuts: [1, 1], server: { side: 1, serverNumber: 2 } });
    expect(step(1)).toMatchObject({ score: [3, 2], callout: "3-2-2", server: { side: 1, serverNumber: 2, position: "left" } });
    expect(step(2)).toMatchObject({ score: [3, 2], callout: "2-3-1", sideOuts: [1, 2], server: { side: 2, serverNumber: 1 } });
  });

  it("only the serving side scores", () => {
    const state = reduce(rally("2112211221122"));
    // Every rally is won by the receivers (one turn for the opening team, then two each).
    expect(state.segments[0].score).toEqual([0, 0]);
    expect(state.status).toBe("in_progress");
  });

  it("wins a game at 11 and requires a two point lead", () => {
    expect(reduce(won(1, 10)).segments[0]).toMatchObject({ score: [10, 0], complete: false });
    expect(reduce(won(1, 11)).segments[0]).toMatchObject({ score: [11, 0], complete: true, winner: 1 });

    // 10-0, side out, side 2 runs to 10-10, then side 1 regains serve (two lost rallies).
    const events = [...won(1, 10), ev("rally", 2), ...won(2, 10), ev("rally", 1), ev("rally", 1)];
    expect(callout(events)).toBe("10-10-1");
    events.push(ev("rally", 1));
    let state = reduce(events);
    expect(state.segments[0]).toMatchObject({ score: [11, 10], complete: false });
    expect(state.score).toEqual([0, 0]);
    events.push(ev("rally", 1));
    state = reduce(events);
    expect(state.segments[0]).toMatchObject({ score: [12, 10], complete: true, winner: 1 });
    expect(state.score).toEqual([1, 0]);
  });

  it("honours a point cap", () => {
    const capped = withCfg({ pointCap: 11 });
    const events = [...won(1, 10), ev("rally", 2), ...won(2, 10)];
    expect(reduce([...events, ev("rally", 2)], capped).segments[0]).toMatchObject({ score: [10, 11], winner: 2 });
    expect(reduce([...events, ev("rally", 2)]).segments[0].complete).toBe(false);
  });

  it("the side that did not serve first serves first in the next game, again as server 2", () => {
    let state = reduce(won(1, 11));
    expect(state.currentSegment).toBe(1);
    expect(state.segments[1].label).toBe("Game 2");
    expect(state.server).toEqual({ side: 2, playerId: null, serverNumber: 2, position: "right" });
    expect(pickleballExtra(state)).toMatchObject({ callout: "0-0-2", firstServer: 2 });
    // …and the first-server exception applies again in game 2.
    state = reduce([...won(1, 11), ev("rally", 1)]);
    expect(state.server).toMatchObject({ side: 1, serverNumber: 1 });

    // Game 3 goes back to side 1.
    state = reduce([...won(1, 11), ...won(2, 11)]);
    expect(state.score).toEqual([1, 1]);
    expect(state.server).toMatchObject({ side: 1, serverNumber: 2 });
    expect(pickleballExtra(state).firstServer).toBe(1);
  });

  it("set_server chooses the first server of game 1 and drives later games", () => {
    const events = [ev("set_server", 2, { playerId: "b1" })];
    let state = reduce(events);
    expect(state.status).toBe("not_started");
    expect(state.server).toEqual({ side: 2, playerId: "b1", serverNumber: 2, position: "right" });
    expect(pickleballExtra(state)).toMatchObject({ callout: "0-0-2", firstServer: 2 });
    state = reduce([...events, ...won(2, 11)]);
    expect(state.server).toMatchObject({ side: 1, serverNumber: 2 });
  });

  it("set_server mid-game can correct the server number", () => {
    const events = [...rally("12"), ev("set_server", 2, { payload: { serverNumber: 2 } })];
    expect(reduce(events).server).toMatchObject({ side: 2, serverNumber: 2 });
    expect(callout(events)).toBe("0-1-2");
    // without an explicit number the current one is kept for the same side
    const kept = [...rally("12"), ev("set_server", 2, { playerId: "b2" })];
    expect(reduce(kept).server).toMatchObject({ side: 2, serverNumber: 1, playerId: "b2" });
    expect(pickleballExtra(reduce(kept)).firstServer).toBe(1);
  });

  it("completes the match at two games and ignores later events", () => {
    const events = [...won(1, 11), ev("rally", 1), ...won(1, 11)];
    const done = reduce(events);
    expect(done).toMatchObject({ status: "complete", winner: 1, score: [2, 0], totals: [22, 0], isDraw: false });
    expect(done.segments).toHaveLength(2);
    const late = [...events, ev("rally", 2), ev("set_server", 2)];
    expect(reduce(late)).toEqual(done);
    expect(pickleball.teamStats(cfg, late)).toEqual(pickleball.teamStats(cfg, events));
    expect(pickleball.validateEvent(cfg, done, ev("rally", 1))).toMatch(/complete/);
    expect(pickleball.validateEvent(cfg, done, ev("set_server", 1))).toMatch(/complete/);
  });

  it("undo: voiding a rally rewinds serve and score", () => {
    const events = rally("112");
    const last = events[2];
    expect(callout(events)).toBe("0-2-1");
    expect(callout(events.map((e) => (e === last ? { ...e, voided: true } : e)))).toBe("2-0-2");
  });
});

describe("pickleball singles", () => {
  it("has no server number and calls two numbers", () => {
    const state = pickleball.initialState(singles);
    expect(state.server).toEqual({ side: 1, playerId: null, serverNumber: null, position: "right" });
    expect(pickleballExtra(state).callout).toBe("0-0");
  });

  it("a lost rally is an immediate side out", () => {
    const events = rally("11");
    expect(callout(events, singles)).toBe("2-0");
    events.push(ev("rally", 2));
    let state = reduce(events, singles);
    expect(state.segments[0].score).toEqual([2, 0]);
    expect(state.server).toMatchObject({ side: 2, serverNumber: null, position: "right" });
    expect(pickleballExtra(state)).toMatchObject({ callout: "0-2", sideOuts: [0, 1] });
    events.push(ev("rally", 2));
    state = reduce(events, singles);
    expect(state.server).toMatchObject({ side: 2, position: "left" });
    expect(pickleballExtra(state).callout).toBe("1-2");
    events.push(ev("rally", 1));
    expect(pickleballExtra(reduce(events, singles))).toMatchObject({ callout: "2-1", sideOuts: [1, 1] });
  });

  it("remembers each side's player as the server", () => {
    const events = [ev("set_server", 1, { playerId: "p1" }), ev("rally", 2, { playerId: "p2" })];
    expect(reduce(events, singles).server).toMatchObject({ side: 2, playerId: "p2" });
    events.push(ev("rally", 1));
    expect(reduce(events, singles).server).toMatchObject({ side: 1, playerId: "p1" });
  });
});

describe("pickleball rally scoring", () => {
  it("every rally scores and the winner serves", () => {
    const events = rally("1");
    let state = reduce(events, rallyDoubles);
    expect(state.segments[0].score).toEqual([1, 0]);
    expect(state.server).toMatchObject({ side: 1, serverNumber: 1, position: "left" });
    events.push(ev("rally", 2));
    state = reduce(events, rallyDoubles);
    expect(state.segments[0].score).toEqual([1, 1]);
    expect(state.server).toMatchObject({ side: 2, serverNumber: 1, position: "left" });
    expect(pickleballExtra(state)).toEqual({ callout: "1-1", sideOuts: [0, 1], firstServer: 1 });
  });

  it("starts as server 1 with a two-number call", () => {
    const state = pickleball.initialState(rallyDoubles);
    expect(state.server).toMatchObject({ side: 1, serverNumber: 1 });
    expect(pickleballExtra(state).callout).toBe("0-0");
  });

  it("plays to 11 win by two", () => {
    const events = rally("12".repeat(10)); // 10-10
    expect(reduce(events, rallyDoubles).segments[0].score).toEqual([10, 10]);
    events.push(ev("rally", 2));
    expect(reduce(events, rallyDoubles).segments[0].complete).toBe(false);
    events.push(ev("rally", 2));
    const state = reduce(events, rallyDoubles);
    expect(state.segments[0]).toMatchObject({ score: [10, 12], complete: true, winner: 2 });
    expect(state.server).toMatchObject({ side: 2, serverNumber: 1, position: "right" }); // other side opens game 2
  });

  it("singles rally scoring has no server number", () => {
    const state = reduce(rally("21"), withCfg({ scoring: "rally", format: "singles" }));
    expect(state.segments[0].score).toEqual([1, 1]);
    expect(state.server).toMatchObject({ side: 1, serverNumber: null });
  });
});

describe("pickleball validation and statistics", () => {
  it("validates events", () => {
    const state = pickleball.initialState(cfg); // side 1 serving
    expect(pickleball.validateEvent(cfg, state, ev("rally", 1))).toBeNull();
    expect(pickleball.validateEvent(cfg, state, ev("rally", 2))).toBeNull();
    expect(pickleball.validateEvent(cfg, state, ev("rally"))).toMatch(/side/);
    expect(pickleball.validateEvent(cfg, state, ev("point", 1))).toMatch(/Unknown/);
    expect(pickleball.validateEvent(cfg, state, ev("rally", 1, { payload: { kind: "dink" } }))).toMatch(/kind/);
    expect(pickleball.validateEvent(cfg, state, ev("rally", 2, { payload: { kind: "ace" } }))).toMatch(/serving/);
    expect(pickleball.validateEvent(cfg, state, ev("rally", 1, { payload: { kind: "ace" } }))).toBeNull();
    expect(pickleball.validateEvent(cfg, state, ev("set_server", 2, { payload: { serverNumber: 3 } }))).toMatch(/1 or 2/);
    expect(pickleball.validateEvent(cfg, state, ev("set_server", 2, { payload: { serverNumber: 1 } }))).toBeNull();
  });

  const events = [
    ev("rally", 1, { playerId: "a1", payload: { kind: "ace" } }), // 1-0
    ev("rally", 1, { playerId: "a2", payload: { kind: "winner" } }), // 2-0
    ev("rally", 2, { playerId: "b1", payload: { kind: "winner" } }), // side out, no point
    ev("rally", 2, { playerId: "b1" }), // 2-1
    ev("rally", 2), // 2-2 team-credited
    ev("rally", 1, { playerId: "a1", payload: { kind: "opponent_error" } }), // second server
  ];

  it("side-out: points are only credited when a point is scored", () => {
    expect(pickleball.playerStats(cfg, events)).toEqual([
      { playerId: "a1", side: 1, stats: { points_won: 1, service_points: 1, aces: 1, winners: 0 } },
      { playerId: "a2", side: 1, stats: { points_won: 1, service_points: 1, aces: 0, winners: 1 } },
      { playerId: "b1", side: 2, stats: { points_won: 1, service_points: 1, aces: 0, winners: 1 } },
    ]);
    const [one, two] = pickleball.teamStats(cfg, events);
    expect(one).toEqual({ points: 2, side_outs: 0, rallies_won: 3 });
    expect(two).toEqual({ points: 2, side_outs: 1, rallies_won: 3 });
    expect(reduce(events).segments[0].score).toEqual([2, 2]);
  });

  it("rally scoring: service points only when won on serve", () => {
    const lines = pickleball.playerStats(rallyDoubles, events);
    const byId = Object.fromEntries(lines.map((l) => [l.playerId, l.stats]));
    expect(byId.a1).toEqual({ points_won: 2, service_points: 1, aces: 1, winners: 0 });
    expect(byId.b1).toEqual({ points_won: 2, service_points: 1, aces: 0, winners: 1 });
    const [one, two] = pickleball.teamStats(rallyDoubles, events);
    expect(one).toEqual({ points: 3, side_outs: 1, rallies_won: 3 });
    expect(two).toEqual({ points: 3, side_outs: 1, rallies_won: 3 });
  });

  it("exposes metadata and forfeit scores", () => {
    expect(pickleball.hasSecondaryScore).toBe(true);
    expect(pickleball.statColumns(cfg).map((c) => c.key)).toEqual(["points_won", "service_points", "aces", "winners"]);
    expect(pickleball.leaderboardStats(cfg).map((c) => c.key)).toEqual(["points_won", "aces", "winners"]);
    expect(pickleball.forfeitScore(cfg)).toEqual({ score: [2, 0], points: [22, 0] });
    expect(pickleball.forfeitScore(withCfg({ bestOf: 5, gamePoints: 15 }))).toEqual({ score: [3, 0], points: [45, 0] });
  });
});
