import { describe, expect, it } from "vitest";
import {
  SPORT_MODULES,
  SPORT_PRESETS,
  basketball,
  configFields,
  custom,
  getSportModule,
  hasSecondaryScore,
  replay,
  resultFromState,
  type SportKey,
} from "./index";
import { ev, raceTo, times } from "./test-helpers";

const KEYS: SportKey[] = ["basketball", "volleyball", "badminton", "pickleball", "custom"];
const GARBAGE: unknown[] = [null, undefined, 0, 17, "", "nope", true, [], [1, "a"], { a: { b: [] } }, () => 0, Symbol("x")];

describe("sport registry", () => {
  it("registers every sport under its own key", () => {
    expect(Object.keys(SPORT_MODULES).sort()).toEqual([...KEYS].sort());
    for (const key of KEYS) expect(SPORT_MODULES[key].key).toBe(key);
  });

  it("getSportModule falls back to custom", () => {
    expect(getSportModule("basketball")).toBe(basketball);
    expect(getSportModule("quidditch")).toBe(custom);
    expect(getSportModule("")).toBe(custom);
    expect(getSportModule("toString")).toBe(custom);
    expect(getSportModule("__proto__")).toBe(custom);
  });

  it.each(KEYS)("%s: parseConfig never throws on garbage and returns the defaults", (key) => {
    const sport = SPORT_MODULES[key];
    for (const raw of GARBAGE) expect(sport.parseConfig(raw)).toEqual(sport.defaultConfig);
    expect(sport.parseConfig({})).toEqual(sport.defaultConfig);
    // parsing is idempotent
    expect(sport.parseConfig(sport.defaultConfig)).toEqual(sport.defaultConfig);
  });

  it.each(KEYS)("%s: garbage field values fall back field by field", (key) => {
    const sport = SPORT_MODULES[key];
    const poisoned = Object.fromEntries(Object.keys(sport.defaultConfig).map((k) => [k, { bad: true }]));
    expect(sport.parseConfig(poisoned)).toEqual(sport.defaultConfig);
  });

  it.each(KEYS)("%s: module is internally consistent", (key) => {
    const sport = SPORT_MODULES[key];
    const config = sport.defaultConfig;
    const state = sport.initialState(config);
    expect(state.status).toBe("not_started");
    expect(sport.reduce(config, [])).toEqual(state);
    expect(JSON.parse(JSON.stringify(state))).toEqual(state); // JSON serialisable
    expect(sport.playerStats(config, [])).toEqual([]);
    const columnKeys = sport.statColumns(config).map((c) => c.key);
    for (const column of sport.leaderboardStats(config)) expect(columnKeys).toContain(column.key);
    const types = sport.eventTypes(config).map((d) => d.type);
    expect(new Set(types).size).toBe(types.length);
    // reduce is total: junk events never throw or change anything
    const junk = [ev("???", 1), ev("", null), ev("constructor", 2, { payload: { kind: 5 } })];
    expect(sport.reduce(config, junk)).toEqual(state);
    for (const event of junk) expect(sport.validateEvent(config, state, event)).toEqual(expect.any(String));
  });
});

describe("replay", () => {
  it("parses the config and derives state and statistics", () => {
    const events = [
      ev("fg3_made", 1, { playerId: "a1" }),
      ev("fg2_made", 2, { playerId: "b1" }),
      ev("fg2_made", 2, { playerId: "b1", voided: true }),
      ev("reb_def", 1, { playerId: "a1" }),
    ];
    const result = replay("basketball", { periods: 2, bogus: 1 }, events);
    expect(result.config).toEqual({ ...basketball.defaultConfig, periods: 2 });
    expect(result.state.score).toEqual([3, 2]);
    expect(result.state.segments.map((s) => s.label)).toEqual(["H1", "H2"]);
    expect(result.playerStats.map((l) => [l.playerId, l.stats.pts, l.stats.reb])).toEqual([["a1", 3, 1], ["b1", 2, 0]]);
    expect(result.teamStats.map((t) => t.pts)).toEqual([3, 2]);
  });

  it("works with garbage config and an unknown sport", () => {
    const result = replay("quidditch", "garbage", [ev("score", 1, { value: 150 }), ev("match_end")]);
    expect(result.config).toEqual(custom.defaultConfig);
    expect(result.state).toMatchObject({ status: "complete", winner: 1, score: [150, 0] });
  });

  it("replays a full volleyball match", () => {
    const events = [...raceTo("point", 25, 20), ...raceTo("point", 25, 22), ...raceTo("point", 23, 25), ...raceTo("point", 25, 18)];
    const { state, teamStats } = replay("volleyball", null, events);
    expect(state).toMatchObject({ status: "complete", winner: 1, score: [3, 1], totals: [98, 85] });
    expect(teamStats.map((t) => t.points)).toEqual([98, 85]);
  });
});

describe("resultFromState", () => {
  it("point sports have no secondary score", () => {
    const { state } = replay("basketball", {}, [ev("fg2_made", 1), ev("game_end")]);
    expect(resultFromState("basketball", {}, state)).toEqual({ score: [2, 0], points: null });
  });

  it("set sports report sets/games plus total points", () => {
    const volley = replay("volleyball", { bestOf: 3 }, [...raceTo("point", 25, 20), ...raceTo("point", 25, 10)]);
    expect(resultFromState("volleyball", { bestOf: 3 }, volley.state)).toEqual({ score: [2, 0], points: [50, 30] });

    const badm = replay("badminton", {}, [...raceTo("rally", 21, 19), ...raceTo("rally", 18, 21), ...raceTo("rally", 21, 5)]);
    expect(resultFromState("badminton", {}, badm.state)).toEqual({ score: [2, 1], points: [60, 45] });

    const pickle = replay("pickleball", {}, [...times(11, () => ev("rally", 1)), ev("rally", 1), ...times(11, () => ev("rally", 1))]);
    expect(pickle.state.status).toBe("complete");
    expect(resultFromState("pickleball", {}, pickle.state)).toEqual({ score: [2, 0], points: [22, 0] });
  });

  it("custom has a secondary score only with sets", () => {
    const setsConfig = { structure: "sets", segments: 3, targetScore: 5 };
    const sets = replay("custom", setsConfig, [...raceTo("score", 5, 3), ...raceTo("score", 5, 1)]);
    expect(resultFromState("custom", setsConfig, sets.state)).toEqual({ score: [2, 0], points: [10, 4] });
    const periods = replay("custom", {}, [ev("score", 2), ev("match_end")]);
    expect(resultFromState("custom", {}, periods.state)).toEqual({ score: [0, 1], points: null });

    expect(hasSecondaryScore("custom", setsConfig)).toBe(true);
    expect(hasSecondaryScore("custom", null)).toBe(false);
    expect(hasSecondaryScore("pickleball", null)).toBe(true);
    expect(hasSecondaryScore("basketball", null)).toBe(false);
    expect(hasSecondaryScore("unknown-sport", setsConfig)).toBe(true); // falls back to custom
  });

  it("returns copies, not the state's own arrays", () => {
    const { state } = replay("volleyball", {}, [ev("point", 1)]);
    const result = resultFromState("volleyball", {}, state);
    expect(result.score).not.toBe(state.score);
    expect(result.points).not.toBe(state.totals);
  });
});

describe("presets and config fields", () => {
  it("has one preset per sport with a valid default entrant type", () => {
    expect(SPORT_PRESETS.map((p) => p.key)).toEqual(KEYS);
    for (const preset of SPORT_PRESETS) {
      expect(preset.entrantTypes).toContain(preset.defaultEntrantType);
      expect(preset.name.length).toBeGreaterThan(0);
      expect(preset.description.length).toBeGreaterThan(0);
    }
  });

  it.each(KEYS)("%s: config fields describe real scalar config keys", (key) => {
    const defaults = SPORT_MODULES[key].defaultConfig as Record<string, unknown>;
    const fields = configFields(key);
    expect(fields.length).toBeGreaterThan(0);
    for (const field of fields) {
      expect(defaults).toHaveProperty(field.name);
      const value = defaults[field.name];
      expect(Array.isArray(value)).toBe(false);
      if (field.type === "select") {
        expect(field.options?.map((o) => o.value)).toContain(String(value));
      }
      if (value === null) expect(field.nullable).toBe(true);
    }
    // every scalar key is covered
    const scalarKeys = Object.keys(defaults).filter((k) => !Array.isArray(defaults[k]));
    expect(fields.map((f) => f.name).sort()).toEqual(scalarKeys.sort());
  });

  it("select values round-trip through parseConfig", () => {
    for (const key of KEYS) {
      const sport = SPORT_MODULES[key];
      for (const field of configFields(key).filter((f) => f.type === "select")) {
        for (const option of field.options ?? []) {
          const parsed = sport.parseConfig({ [field.name]: option.value }) as Record<string, unknown>;
          expect(String(parsed[field.name])).toBe(option.value);
        }
      }
    }
  });
});
