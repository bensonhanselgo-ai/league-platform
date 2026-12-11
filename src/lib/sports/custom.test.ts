import { describe, expect, it } from "vitest";
import { custom, customExtra, customHasSecondary, type CustomConfig } from "./custom";
import type { ScoringEvent } from "./types";
import { ev, raceTo, times } from "./test-helpers";

const cfg = custom.defaultConfig;
const parse = (raw: Partial<Record<keyof CustomConfig, unknown>>) => custom.parseConfig(raw);
const reduce = (config: CustomConfig, events: ScoringEvent[]) => custom.reduce(config, events);
const score = (side: 1 | 2, value: number | null = null, playerId: string | null = null) =>
  ev("score", side, { value, playerId });

describe("custom config", () => {
  it("has the documented defaults", () => {
    expect(cfg).toEqual({
      sportName: "Custom sport",
      scoringUnit: "point",
      structure: "periods",
      segments: 2,
      segmentLabel: "Period",
      targetScore: null,
      winBy: 1,
      allowDraw: true,
      scoreValues: [1],
      statCategories: [],
      forfeitScore: 1,
    });
  });

  it("never throws on garbage and fills defaults", () => {
    for (const raw of [null, undefined, "x", 1, [], { structure: "innings", segments: -1, scoreValues: "1,2", statCategories: {} }]) {
      expect(custom.parseConfig(raw)).toEqual(cfg);
    }
  });

  it("defaults depend on the structure", () => {
    expect(parse({ structure: "sets" })).toMatchObject({ segments: 3, segmentLabel: "Set", targetScore: 21 });
    expect(parse({ structure: "single", segments: 4 })).toMatchObject({ segments: 1, segmentLabel: "Match", targetScore: null });
    expect(parse({ structure: "sets", segments: 5, targetScore: 11, segmentLabel: "Game" })).toMatchObject({
      segments: 5, targetScore: 11, segmentLabel: "Game",
    });
  });

  it("cleans score values and stat categories", () => {
    const config = parse({
      scoreValues: [1, 2, 2, 0, "3", 3, Number.NaN],
      statCategories: [
        { key: "save", label: "Saves", abbr: "SV" },
        { key: "tackle" },
        { key: "save", label: "Duplicate" },
        { key: "pts", label: "Reserved" },
        { label: "No key" },
        "junk",
      ],
    });
    expect(config.scoreValues).toEqual([1, 2, 3]);
    expect(config.statCategories).toEqual([
      { key: "save", label: "Saves", abbr: "SV" },
      { key: "tackle", label: "tackle", abbr: "TAC" },
    ]);
  });

  it("customHasSecondary is true only for sets", () => {
    expect(customHasSecondary(cfg)).toBe(false);
    expect(customHasSecondary(parse({ structure: "single" }))).toBe(false);
    expect(customHasSecondary(parse({ structure: "sets" }))).toBe(true);
    expect(custom.hasSecondaryScore).toBe(false);
  });
});

describe("custom periods", () => {
  it("starts with all periods", () => {
    const state = custom.initialState(cfg);
    expect(state.status).toBe("not_started");
    expect(state.segments.map((s) => s.label)).toEqual(["Period 1", "Period 2"]);
    expect(customExtra(state)).toEqual({ structure: "periods", setsToWin: null });
    expect(reduce(cfg, [])).toEqual(state);
    expect(custom.initialState(parse({ segments: 3, segmentLabel: "Inning" })).segments.map((s) => s.label)).toEqual([
      "Inning 1", "Inning 2", "Inning 3",
    ]);
  });

  it("scores by value across periods and allows a draw", () => {
    const events = [score(1), score(1, 3), score(2, 2), ev("segment_end"), score(2, 2)];
    let state = reduce(cfg, events);
    expect(state.status).toBe("in_progress");
    expect(state.segments.map((s) => s.score)).toEqual([[4, 2], [0, 2]]);
    expect(state.segments[0]).toMatchObject({ complete: true, winner: 1 });
    expect(state.score).toEqual([4, 4]);
    expect(state.totals).toEqual([4, 4]);

    events.push(ev("segment_end"));
    state = reduce(cfg, events);
    expect(state.segments).toHaveLength(2); // draw allowed → no extra period
    expect(state.status).toBe("in_progress");
    expect(custom.validateEvent(cfg, state, score(1))).toMatch(/ended/);
    expect(custom.validateEvent(cfg, state, ev("segment_end"))).toMatch(/already ended/);
    expect(custom.validateEvent(cfg, state, ev("match_end"))).toBeNull();
    expect(reduce(cfg, [...events, score(1)]).score).toEqual([4, 4]);

    events.push(ev("match_end"));
    state = reduce(cfg, events);
    expect(state).toMatchObject({ status: "complete", winner: null, isDraw: true, score: [4, 4] });
  });

  it("without draws a tied match gets an extra segment and cannot be ended", () => {
    const noDraw = parse({ allowDraw: false });
    const events = [score(1), ev("segment_end"), score(2), ev("segment_end")];
    let state = reduce(noDraw, events);
    expect(state.segments.map((s) => s.label)).toEqual(["Period 1", "Period 2", "Extra 1"]);
    expect(state.currentSegment).toBe(2);
    expect(custom.validateEvent(noDraw, state, ev("match_end"))).toMatch(/tied/);
    expect(reduce(noDraw, [...events, ev("match_end")]).status).toBe("in_progress");

    events.push(score(2), ev("segment_end"), ev("match_end"));
    state = reduce(noDraw, events);
    expect(state).toMatchObject({ status: "complete", winner: 2, isDraw: false, score: [1, 2] });
    expect(state.segments).toHaveLength(3);
  });

  it("match_end may end the match early and later events are ignored", () => {
    const events = [score(2, 5, "p9"), ev("match_end")];
    const done = reduce(cfg, events);
    expect(done).toMatchObject({ status: "complete", winner: 2, score: [0, 5] });
    expect(done.segments[0].complete).toBe(true);
    const late = [...events, score(1, 9, "p1"), ev("segment_end"), ev("match_end")];
    expect(reduce(cfg, late)).toEqual(done);
    expect(custom.playerStats(cfg, late).map((l) => l.playerId)).toEqual(["p9"]);
    expect(custom.validateEvent(cfg, done, score(1))).toMatch(/complete/);
    expect(custom.validateEvent(cfg, done, ev("match_end"))).toMatch(/complete/);
  });

  it("negative values are corrections that never take a segment below zero", () => {
    const events = [score(1, 3, "p1"), score(1, -1, "p1")];
    expect(reduce(cfg, events).score).toEqual([2, 0]);
    expect(custom.playerStats(cfg, events)[0].stats.pts).toBe(2);
    events.push(score(1, -5, "p1"));
    const state = reduce(cfg, events);
    expect(state.score).toEqual([0, 0]);
    expect(custom.playerStats(cfg, events)[0].stats.pts).toBe(0);
    expect(custom.validateEvent(cfg, state, score(1, -1))).toMatch(/below zero/);
    expect(custom.validateEvent(cfg, state, score(1, 0))).toMatch(/non-zero/);
    // a correction only reaches into the current period
    const nextPeriod = reduce(cfg, [score(1, 3), ev("segment_end"), score(1, -2)]);
    expect(nextPeriod.segments.map((s) => s.score)).toEqual([[3, 0], [0, 0]]);
  });

  it("an optional target score ends the match when reached", () => {
    const race = parse({ targetScore: 10, winBy: 2, allowDraw: false });
    const events = [score(1, 9), ev("segment_end"), score(2, 9), score(1)];
    let state = reduce(race, events);
    expect(state.score).toEqual([10, 9]);
    expect(state.status).toBe("in_progress"); // lead of one is not enough
    events.push(score(1));
    state = reduce(race, events);
    expect(state).toMatchObject({ status: "complete", winner: 1, score: [11, 9] });
    expect(state.segments[1].complete).toBe(true);
  });

  it("voided and unknown events are ignored", () => {
    const state = reduce(cfg, [score(1), ev("fg3_made", 1), ev("score", null), ev("score", 2, { voided: true })]);
    expect(state.score).toEqual([1, 0]);
    expect(custom.validateEvent(cfg, state, ev("fg3_made", 1))).toMatch(/Unknown/);
    expect(custom.validateEvent(cfg, state, ev("score"))).toMatch(/side/);
  });
});

describe("custom single structure", () => {
  const single = parse({ structure: "single", sportName: "Arm wrestling", allowDraw: false });

  it("has one unnumbered segment and no segment_end", () => {
    const state = custom.initialState(single);
    expect(state.segments.map((s) => s.label)).toEqual(["Match"]);
    expect(custom.validateEvent(single, state, ev("segment_end"))).toMatch(/no segments/);
    expect(reduce(single, [score(1), ev("segment_end"), score(2)]).segments).toHaveLength(1);
  });

  it("ends with match_end unless tied", () => {
    expect(reduce(single, [score(1), score(2), ev("match_end")]).status).toBe("in_progress");
    expect(reduce(single, [score(1), score(2), score(2), ev("match_end")])).toMatchObject({
      status: "complete", winner: 2, score: [1, 2],
    });
  });

  it("first to target", () => {
    const firstTo3 = parse({ structure: "single", targetScore: 3 });
    const state = reduce(firstTo3, [...times(3, () => score(2)), score(1)]);
    expect(state).toMatchObject({ status: "complete", winner: 2, score: [0, 3] });
  });
});

describe("custom sets structure", () => {
  const sets = parse({ structure: "sets", segments: 3, targetScore: 11, winBy: 2 });
  const set = (a: number, b: number) => raceTo("score", a, b);

  it("sets complete automatically at target / win-by", () => {
    const state0 = custom.initialState(sets);
    expect(state0.segments.map((s) => s.label)).toEqual(["Set 1"]);
    expect(customExtra(state0)).toEqual({ structure: "sets", setsToWin: 2 });

    const events = [...set(10, 10), score(1)];
    expect(reduce(sets, events).segments[0]).toMatchObject({ score: [11, 10], complete: false });
    events.push(score(1));
    const state = reduce(sets, events);
    expect(state.segments[0]).toMatchObject({ score: [12, 10], complete: true, winner: 1 });
    expect(state.score).toEqual([1, 0]);
    expect(state.totals).toEqual([12, 10]);
    expect(state.segments[1].label).toBe("Set 2");
  });

  it("the match completes on a majority of sets; segment_end and match_end do nothing", () => {
    const events = [...set(11, 5), ev("segment_end"), ev("match_end"), ...set(7, 11), ...set(11, 9)];
    const done = reduce(sets, events);
    expect(done).toMatchObject({ status: "complete", winner: 1, isDraw: false, score: [2, 1], totals: [29, 25] });
    expect(done.segments).toHaveLength(3);
    expect(reduce(sets, [...events, score(2), score(2)])).toEqual(done);
    const open = reduce(sets, set(11, 5));
    expect(custom.validateEvent(sets, open, ev("segment_end"))).toMatch(/automatically/);
    expect(custom.validateEvent(sets, open, ev("match_end"))).toMatch(/automatically/);
    expect(custom.validateEvent(sets, done, score(1))).toMatch(/complete/);
  });

  it("multi-point scores can win a set", () => {
    const state = reduce(sets, [score(1, 9), score(1, 3)]);
    expect(state.segments[0]).toMatchObject({ score: [12, 0], complete: true, winner: 1 });
  });

  it("an even number of sets can end level: draw if allowed, otherwise a deciding set", () => {
    const twoSets = parse({ structure: "sets", segments: 2, targetScore: 5 });
    const events = [...set(5, 0), ...set(0, 5)];
    expect(reduce(twoSets, events)).toMatchObject({ status: "complete", winner: null, isDraw: true, score: [1, 1] });
    expect(reduce(twoSets, [...set(5, 0), ...set(5, 0)])).toMatchObject({ status: "complete", winner: 1, score: [2, 0] });

    const noDraw = { ...twoSets, allowDraw: false };
    const state = reduce(noDraw, events);
    expect(state.status).toBe("in_progress");
    expect(state.segments.map((s) => s.label)).toEqual(["Set 1", "Set 2", "Set 3"]);
    expect(reduce(noDraw, [...events, ...set(5, 3)])).toMatchObject({ status: "complete", winner: 1, score: [2, 1] });
  });

  it("forfeit score follows the structure", () => {
    expect(custom.forfeitScore(sets)).toEqual({ score: [2, 0], points: [22, 0] });
    expect(custom.forfeitScore(cfg)).toEqual({ score: [1, 0] });
    expect(custom.forfeitScore(parse({ forfeitScore: 3 }))).toEqual({ score: [3, 0] });
  });
});

describe("custom statistics", () => {
  const config = parse({
    scoringUnit: "goal",
    scoreValues: [1],
    statCategories: [
      { key: "save", label: "Saves", abbr: "SV" },
      { key: "card", label: "Cards", abbr: "CRD" },
    ],
  });
  const stat = (side: 1 | 2, key: string, playerId: string | null, value: number | null = null) =>
    ev("stat", side, { playerId, value, payload: { key } });
  const events = [
    score(1, 1, "a1"),
    score(1, 2, "a1"),
    score(2, 1), // team-credited
    stat(2, "save", "b1"),
    stat(2, "save", "b1", 3),
    stat(1, "card", "a2"),
    stat(1, "card", null),
    stat(1, "offside", "a1"), // not a configured category → ignored
  ];

  it("tracks pts plus each stat category per player and team", () => {
    expect(custom.playerStats(config, events)).toEqual([
      { playerId: "a1", side: 1, stats: { pts: 3, save: 0, card: 0 } },
      { playerId: "b1", side: 2, stats: { pts: 0, save: 4, card: 0 } },
      { playerId: "a2", side: 1, stats: { pts: 0, save: 0, card: 1 } },
    ]);
    expect(custom.teamStats(config, events)).toEqual([
      { pts: 3, save: 0, card: 2 },
      { pts: 1, save: 4, card: 0 },
    ]);
    expect(reduce(config, events).score).toEqual([3, 1]);
  });

  it("validates stat events against the configured categories", () => {
    const state = custom.initialState(config);
    expect(custom.validateEvent(config, state, stat(1, "save", "a1"))).toBeNull();
    expect(custom.validateEvent(config, state, stat(1, "offside", "a1"))).toMatch(/Unknown stat/);
    expect(custom.validateEvent(config, state, ev("stat", 1))).toMatch(/Unknown stat/);
    expect(custom.validateEvent(config, state, ev("stat", null, { payload: { key: "save" } }))).toMatch(/side/);
    // stats stay open after the match
    const done = reduce(config, [score(1), ev("match_end")]);
    expect(custom.validateEvent(config, done, stat(1, "save", "a1"))).toBeNull();
  });

  it("derives columns, leaderboard stats and event types from the config", () => {
    expect(custom.statColumns(config)).toEqual([
      { key: "pts", label: "Goals", abbr: "GOA" },
      { key: "save", label: "Saves", abbr: "SV" },
      { key: "card", label: "Cards", abbr: "CRD" },
    ]);
    expect(custom.leaderboardStats(config)).toEqual(custom.statColumns(config));
    expect(custom.statColumns(cfg)).toEqual([{ key: "pts", label: "Points", abbr: "PTS" }]);
    expect(custom.eventTypes(config).map((d) => d.type)).toEqual(["score", "stat", "segment_end", "match_end"]);
    expect(custom.eventTypes(cfg).map((d) => d.type)).toEqual(["score", "segment_end", "match_end"]);
    expect(custom.eventTypes(parse({ structure: "sets" })).map((d) => d.type)).toEqual(["score"]);
    expect(custom.eventTypes(parse({ structure: "single" })).map((d) => d.type)).toEqual(["score", "match_end"]);
  });
});
