import { describe, expect, it } from "vitest";
import { autoSchedule, detectConflicts, isoToLocal, localToIso } from "./scheduling";
import type { AutoScheduleOptions, Conflict, ConflictType, CourtAvailability, SchedMatch } from "./types";

const TZ = 480;
const DAY = "2026-03-14";
const at = (hhmm: string, date = DAY) => {
  const [h, m] = hhmm.split(":").map(Number);
  return localToIso(date, h * 60 + m, TZ);
};
function match(id: string, over: Partial<SchedMatch> = {}): SchedMatch {
  return { id, entrantIds: [], playerIds: [], officialIds: [], durationMinutes: 60, scheduledAt: null, courtId: null, ...over };
}
const types = (cs: Conflict[]) => cs.map((c) => c.type).sort();
const only = (cs: Conflict[], t: ConflictType) => cs.filter((c) => c.type === t);
const court = (id: string, open = 8 * 60, close = 12 * 60, dates = [DAY]): CourtAvailability => ({
  id, openMinutes: open, closeMinutes: close, dates,
});

describe("localToIso / isoToLocal", () => {
  it("converts Manila local time to UTC and back", () => {
    expect(localToIso("2026-03-14", 9 * 60, 480)).toBe("2026-03-14T01:00:00.000Z");
    expect(localToIso("2026-03-14", 7 * 60 + 30, 480)).toBe("2026-03-13T23:30:00.000Z");
    expect(localToIso("2026-03-14", 0, 0)).toBe("2026-03-14T00:00:00.000Z");
    expect(localToIso("2026-03-14", 20 * 60, -300)).toBe("2026-03-15T01:00:00.000Z");
    expect(isoToLocal("2026-03-13T23:30:00.000Z", 480)).toEqual({ date: "2026-03-14", minutes: 450 });
    expect(isoToLocal("2026-03-15T01:00:00Z", -300)).toEqual({ date: "2026-03-14", minutes: 1200 });
    expect(isoToLocal("2026-12-31T16:00:00+00:00", 480)).toEqual({ date: "2027-01-01", minutes: 0 });
  });

  it("round-trips", () => {
    for (const tz of [0, 480, -300, 330]) {
      for (const minutes of [0, 1, 479, 480, 720, 1439]) {
        for (const date of ["2026-01-01", "2026-02-28", "2028-02-29", "2026-12-31"]) {
          expect(isoToLocal(localToIso(date, minutes, tz), tz)).toEqual({ date, minutes });
        }
      }
    }
  });
});

describe("detectConflicts", () => {
  const opts = { minRestMinutes: 30 };

  it("returns nothing for a clean schedule and ignores unscheduled matches", () => {
    const ms = [
      match("m1", { entrantIds: ["A", "B"], scheduledAt: at("08:00"), courtId: "c1" }),
      match("m2", { entrantIds: ["C", "D"], scheduledAt: at("08:00"), courtId: "c2" }),
      match("m3", { entrantIds: ["A", "C"], scheduledAt: at("09:30"), courtId: "c1" }),
      match("m4", { entrantIds: ["A", "B"], courtId: "c1" }), // unscheduled
    ];
    expect(detectConflicts(ms, opts)).toEqual([]);
    expect(detectConflicts([], opts)).toEqual([]);
  });

  it("court_double_booked on overlap, not on back-to-back", () => {
    const ms = [
      match("m1", { scheduledAt: at("08:00"), courtId: "c1" }),
      match("m2", { scheduledAt: at("08:59"), courtId: "c1" }),
      match("m3", { scheduledAt: at("09:59"), courtId: "c1" }),
      match("m4", { scheduledAt: at("08:30"), courtId: "c2" }),
      match("m5", { scheduledAt: at("08:30") }), // no court: no court check
    ];
    const cs = detectConflicts(ms, opts);
    expect(types(cs)).toEqual(["court_double_booked"]);
    expect(cs[0]).toMatchObject({ matchIds: ["m1", "m2"], subjectId: "c1" });
    expect(cs[0].message.length).toBeGreaterThan(0);
    const adjacent = [
      match("m1", { scheduledAt: at("08:00"), courtId: "c1" }),
      match("m2", { scheduledAt: at("09:00"), courtId: "c1" }),
    ];
    expect(detectConflicts(adjacent, { minRestMinutes: 0 })).toEqual([]);
  });

  it("entrant_double_booked, without a duplicate player conflict for the same pair", () => {
    const ms = [
      match("m1", { entrantIds: ["A", "B"], playerIds: ["p1", "p2", "p3"], scheduledAt: at("08:00"), courtId: "c1" }),
      match("m2", { entrantIds: ["A", "C"], playerIds: ["p1", "p2", "p9"], scheduledAt: at("08:30"), courtId: "c2" }),
    ];
    const cs = detectConflicts(ms, opts);
    expect(types(cs)).toEqual(["entrant_double_booked"]);
    expect(cs[0]).toMatchObject({ matchIds: ["m1", "m2"], subjectId: "A" });
  });

  it("player_double_booked across different entrants (multi-sport player)", () => {
    const ms = [
      match("bb", { entrantIds: ["BB-A", "BB-B"], playerIds: ["juan", "p2"], scheduledAt: at("08:00"), courtId: "c1" }),
      match("vb", { entrantIds: ["VB-X", "VB-Y"], playerIds: ["juan", "p7"], scheduledAt: at("08:15"), courtId: "c2" }),
    ];
    const cs = detectConflicts(ms, opts);
    expect(types(cs)).toEqual(["player_double_booked"]);
    expect(cs[0]).toMatchObject({ matchIds: ["bb", "vb"], subjectId: "juan" });
  });

  it("official_double_booked only on overlap (no rest rule for officials)", () => {
    const ms = [
      match("m1", { officialIds: ["ref1", "ref2"], scheduledAt: at("08:00"), courtId: "c1" }),
      match("m2", { officialIds: ["ref2"], scheduledAt: at("08:30"), courtId: "c2" }),
      match("m3", { officialIds: ["ref1"], scheduledAt: at("09:00"), courtId: "c1" }),
    ];
    const cs = detectConflicts(ms, opts);
    expect(types(cs)).toEqual(["official_double_booked"]);
    expect(cs[0]).toMatchObject({ matchIds: ["m1", "m2"], subjectId: "ref2" });
  });

  it("insufficient_rest for entrants and players, once per pair and subject", () => {
    const ms = [
      match("m1", { entrantIds: ["A", "B"], playerIds: ["a1", "b1"], scheduledAt: at("08:00"), courtId: "c1" }),
      match("m2", { entrantIds: ["A", "C"], playerIds: ["a1", "c1"], scheduledAt: at("09:10"), courtId: "c1" }), // 10 min rest for A
      match("m3", { entrantIds: ["X", "Y"], playerIds: ["b1", "y1"], scheduledAt: at("09:29"), courtId: "c2" }), // 29 min for player b1
      match("m4", { entrantIds: ["B", "D"], playerIds: ["b1"], scheduledAt: at("11:00"), courtId: "c1" }), // B rested enough
    ];
    const cs = detectConflicts(ms, opts);
    expect(types(cs)).toEqual(["insufficient_rest", "insufficient_rest"]);
    expect(cs).toContainEqual(expect.objectContaining({ type: "insufficient_rest", matchIds: ["m1", "m2"], subjectId: "A" }));
    expect(cs).toContainEqual(expect.objectContaining({ type: "insufficient_rest", matchIds: ["m1", "m3"], subjectId: "b1" }));
  });

  it("rest boundary: gap equal to minRest is fine, one minute less is not; overlap is not 'rest'", () => {
    const pair = (second: string) => [
      match("m1", { entrantIds: ["A"], scheduledAt: at("08:00"), courtId: "c1" }),
      match("m2", { entrantIds: ["A"], scheduledAt: at(second), courtId: "c2" }),
    ];
    expect(detectConflicts(pair("09:30"), opts)).toEqual([]);
    expect(types(detectConflicts(pair("09:29"), opts))).toEqual(["insufficient_rest"]);
    expect(types(detectConflicts(pair("09:00"), opts))).toEqual(["insufficient_rest"]);
    expect(detectConflicts(pair("09:00"), { minRestMinutes: 0 })).toEqual([]);
    expect(types(detectConflicts(pair("08:59"), opts))).toEqual(["entrant_double_booked"]);
  });

  it("outside_hours: wrong date, before open, after close; needs opts.courts", () => {
    const courts = [court("c1", 8 * 60, 12 * 60, [DAY])];
    const ms = [
      match("ok", { scheduledAt: at("11:00"), courtId: "c1" }),
      match("early", { scheduledAt: at("07:30"), courtId: "c1", entrantIds: ["E"] }),
      match("late", { scheduledAt: at("11:01"), courtId: "c1", durationMinutes: 60 }),
      match("wrongday", { scheduledAt: at("09:00", "2026-03-15"), courtId: "c1" }),
      match("othercourt", { scheduledAt: at("03:00"), courtId: "unknown" }),
    ];
    const cs = only(detectConflicts(ms, { minRestMinutes: 0, courts }), "outside_hours");
    expect(cs.map((c) => c.matchIds[0]).sort()).toEqual(["early", "late", "wrongday"]);
    expect(cs.every((c) => c.subjectId === "c1" && c.matchIds.length === 1 && c.message.length > 0)).toBe(true);
    expect(only(detectConflicts(ms, { minRestMinutes: 0 }), "outside_hours")).toEqual([]);
  });

  it("outside_hours uses the timezone offset (default 480)", () => {
    const courts = [court("c1", 8 * 60, 12 * 60, [DAY])];
    // 00:30Z on the 14th = 08:30 Manila → fine with default tz; 00:30 local with tz 0 → too early
    const ms = [match("m", { scheduledAt: "2026-03-14T00:30:00.000Z", courtId: "c1" })];
    expect(detectConflicts(ms, { minRestMinutes: 0, courts })).toEqual([]);
    expect(types(detectConflicts(ms, { minRestMinutes: 0, courts, tzOffsetMinutes: 0 }))).toEqual(["outside_hours"]);
    // 23:30Z on the 13th is the 14th in Manila (07:30 → too early, but right date)
    const edge = [match("m", { scheduledAt: "2026-03-13T23:30:00.000Z", courtId: "c1" })];
    expect(detectConflicts(edge, { minRestMinutes: 0, courts })[0].message).toMatch(/before/);
  });

  it("reports several conflict types for one pair and never duplicates", () => {
    const ms = [
      match("m1", { entrantIds: ["A", "B"], playerIds: ["p1"], officialIds: ["r1"], scheduledAt: at("08:00"), courtId: "c1" }),
      match("m2", { entrantIds: ["A", "B"], playerIds: ["p1"], officialIds: ["r1"], scheduledAt: at("08:00"), courtId: "c1" }),
    ];
    const cs = detectConflicts(ms, opts);
    expect(types(cs)).toEqual(["court_double_booked", "entrant_double_booked", "entrant_double_booked", "official_double_booked"]);
    const keys = cs.map((c) => `${c.type}|${c.subjectId}|${[...c.matchIds].sort().join()}`);
    expect(new Set(keys).size).toBe(keys.length);
    // duplicate ids inside one match do not duplicate conflicts
    const dup = [
      match("m1", { entrantIds: ["A", "A"], scheduledAt: at("08:00") }),
      match("m2", { entrantIds: ["A", "A"], scheduledAt: at("08:00") }),
    ];
    expect(detectConflicts(dup, opts)).toHaveLength(1);
  });

  it("is independent of input order", () => {
    const ms = [
      match("m1", { entrantIds: ["A", "B"], scheduledAt: at("08:00"), courtId: "c1" }),
      match("m2", { entrantIds: ["A", "C"], scheduledAt: at("09:10"), courtId: "c1" }),
      match("m3", { entrantIds: ["C", "B"], scheduledAt: at("09:30"), courtId: "c1" }),
    ];
    const norm = (cs: Conflict[]) => cs.map((c) => `${c.type}|${c.subjectId}|${[...c.matchIds].sort().join()}`).sort();
    expect(norm(detectConflicts([...ms].reverse(), opts))).toEqual(norm(detectConflicts(ms, opts)));
    expect(norm(detectConflicts(ms, opts)).length).toBeGreaterThan(0);
  });
});

describe("autoSchedule", () => {
  const base: AutoScheduleOptions = {
    minRestMinutes: 30,
    gapMinutes: 10,
    courts: [court("c1"), court("c2")],
  };
  const apply = (ms: SchedMatch[], res: ReturnType<typeof autoSchedule>): SchedMatch[] =>
    ms.map((m) => {
      const a = res.assignments.find((x) => x.matchId === m.id);
      return a ? { ...m, scheduledAt: a.scheduledAt, courtId: a.courtId } : m;
    });

  it("fills the earliest slots across courts in priority order", () => {
    const ms = [
      match("m3", { entrantIds: ["A", "C"], priority: 2 }),
      match("m1", { entrantIds: ["A", "B"], priority: 1 }),
      match("m2", { entrantIds: ["C", "D"], priority: 1 }),
    ];
    const res = autoSchedule(ms, [], base);
    expect(res.unscheduled).toEqual([]);
    expect(res.assignments).toEqual([
      { matchId: "m1", scheduledAt: at("08:00"), courtId: "c1" },
      { matchId: "m2", scheduledAt: at("08:00"), courtId: "c2" },
      // A and C finish at 09:00, need 30 min rest → grid slot 09:10 is too early, 09:30 is the
      // off-grid "rest is over" candidate
      { matchId: "m3", scheduledAt: at("09:30"), courtId: "c1" },
    ]);
    expect(res.assignments.every((a) => a.scheduledAt.endsWith("Z"))).toBe(true);
  });

  it("matches without priority go last, keeping input order", () => {
    const ms = [match("x"), match("y", { priority: 5 }), match("z")];
    const res = autoSchedule(ms, [], { ...base, courts: [court("c1")] });
    expect(res.assignments.map((a) => a.matchId)).toEqual(["y", "x", "z"]);
    expect(res.assignments.map((a) => a.scheduledAt)).toEqual([at("08:00"), at("09:10"), at("10:20")]);
  });

  it("full round robin: zero conflicts, rest respected, gap respected", () => {
    const teams = ["A", "B", "C", "D", "E", "F"];
    const ms: SchedMatch[] = [];
    let i = 0;
    for (let a = 0; a < teams.length; a++) {
      for (let b = a + 1; b < teams.length; b++) {
        i += 1;
        ms.push(
          match(`m${i}`, {
            entrantIds: [teams[a], teams[b]],
            playerIds: [`${teams[a]}-1`, `${teams[b]}-1`, i % 2 === 0 ? "shared-player" : `x${i}`],
            officialIds: [i % 3 === 0 ? "ref1" : "ref2"],
            durationMinutes: 40,
            priority: i,
          }),
        );
      }
    }
    const opts: AutoScheduleOptions = {
      minRestMinutes: 20,
      gapMinutes: 5,
      courts: [court("c1", 480, 1080, [DAY, "2026-03-15"]), court("c2", 540, 1020, [DAY])],
    };
    const res = autoSchedule(ms, [], opts);
    expect(res.unscheduled).toEqual([]);
    expect(res.assignments).toHaveLength(15);
    const scheduled = apply(ms, res);
    expect(detectConflicts(scheduled, opts)).toEqual([]);
    // gap between consecutive matches on one court
    for (const c of ["c1", "c2"]) {
      const onCourt = scheduled.filter((m) => m.courtId === c).map((m) => Date.parse(m.scheduledAt as string)).sort((x, y) => x - y);
      for (let k = 1; k < onCourt.length; k++) expect(onCourt[k] - onCourt[k - 1]).toBeGreaterThanOrEqual(45 * 60_000);
    }
    // explicit rest check per entrant and per player
    const subjects = new Map<string, number[][]>();
    for (const m of scheduled) {
      const start = Date.parse(m.scheduledAt as string);
      for (const s of [...m.entrantIds, ...m.playerIds]) {
        subjects.set(s, [...(subjects.get(s) ?? []), [start, start + m.durationMinutes * 60_000]]);
      }
    }
    for (const spans of subjects.values()) {
      spans.sort((x, y) => x[0] - y[0]);
      for (let k = 1; k < spans.length; k++) expect(spans[k][0] - spans[k - 1][1]).toBeGreaterThanOrEqual(20 * 60_000);
    }
  });

  it("respects existing matches (court, entrant rest, officials) and stays conflict-free", () => {
    const existing = [
      match("e1", { entrantIds: ["A", "Z"], officialIds: ["ref"], scheduledAt: at("08:00"), courtId: "c1" }),
      match("e2", { entrantIds: ["Q", "R"], scheduledAt: at("08:20"), courtId: "c2", durationMinutes: 45 }),
      match("e3", { entrantIds: ["S", "T"] }), // unscheduled existing: ignored
    ];
    const ms = [
      match("n1", { entrantIds: ["A", "B"], priority: 1 }),
      match("n2", { entrantIds: ["C", "D"], officialIds: ["ref"], priority: 2 }),
      match("n3", { entrantIds: ["E", "F"], priority: 3 }),
    ];
    const res = autoSchedule(ms, existing, base);
    expect(res.unscheduled).toEqual([]);
    const all = [...existing, ...apply(ms, res)];
    expect(detectConflicts(all, base)).toEqual([]);
    const byId = new Map(res.assignments.map((a) => [a.matchId, a]));
    // n1: A rests until 09:30 → 09:30 on c1 (c1 free since 09:00 + gap).
    // n2: c2 frees at 09:05 + 10 gap = 09:15 (off-grid candidate after an existing booking).
    // n3: c1 busy until 10:30 (+10), c2 until 10:15 (+10) → 10:25 on c2.
    expect(byId.get("n1")).toEqual({ matchId: "n1", scheduledAt: at("09:30"), courtId: "c1" });
    expect(byId.get("n2")).toEqual({ matchId: "n2", scheduledAt: at("09:15"), courtId: "c2" });
    expect(byId.get("n3")).toEqual({ matchId: "n3", scheduledAt: at("10:25"), courtId: "c2" });
  });

  it("an official cannot be given two overlapping matches", () => {
    const ms = [match("m1", { officialIds: ["ref"] }), match("m2", { officialIds: ["ref"] })];
    const res = autoSchedule(ms, [], { ...base, minRestMinutes: 0, gapMinutes: 0 });
    expect(res.assignments).toEqual([
      { matchId: "m1", scheduledAt: at("08:00"), courtId: "c1" },
      { matchId: "m2", scheduledAt: at("09:00"), courtId: "c1" },
    ]);
  });

  it("a player on two teams/sports is never double-booked and gets rest", () => {
    const ms = [
      match("bb", { entrantIds: ["BB1", "BB2"], playerIds: ["juan"] }),
      match("vb", { entrantIds: ["VB1", "VB2"], playerIds: ["juan"] }),
    ];
    const res = autoSchedule(ms, [], base);
    expect(res.assignments[0]).toEqual({ matchId: "bb", scheduledAt: at("08:00"), courtId: "c1" });
    expect(res.assignments[1]).toEqual({ matchId: "vb", scheduledAt: at("09:30"), courtId: "c1" });
    expect(detectConflicts(apply(ms, res), base)).toEqual([]);
  });

  it("TBD matches (no entrants) are scheduled with court constraints only", () => {
    const ms = [match("f1"), match("f2"), match("f3"), match("f4")];
    const res = autoSchedule(ms, [], base);
    expect(res.assignments.map((a) => [a.scheduledAt, a.courtId])).toEqual([
      [at("08:00"), "c1"],
      [at("08:00"), "c2"],
      [at("09:10"), "c1"],
      [at("09:10"), "c2"],
    ]);
  });

  it("overflow goes to unscheduled", () => {
    // one court, 08:00-12:00, 60 min + 10 gap → 08:00, 09:10, 10:20 (11:30 would end 12:30)
    const ms = Array.from({ length: 5 }, (_, i) => match(`m${i + 1}`, { priority: i }));
    const res = autoSchedule(ms, [], { ...base, courts: [court("c1")] });
    expect(res.assignments.map((a) => a.matchId)).toEqual(["m1", "m2", "m3"]);
    expect(res.unscheduled).toEqual(["m4", "m5"]);
    // a match longer than any court window can never be placed
    const long = autoSchedule([match("long", { durationMinutes: 300 })], [], base);
    expect(long).toEqual({ assignments: [], unscheduled: ["long"] });
    // no courts / no dates
    expect(autoSchedule([match("a")], [], { ...base, courts: [] }).unscheduled).toEqual(["a"]);
    expect(autoSchedule([match("a")], [], { ...base, courts: [court("c1", 480, 720, [])] }).unscheduled).toEqual(["a"]);
  });

  it("entrant constraints can make a match unschedulable even with free courts", () => {
    // A plays 3 times but the day only allows two A-matches with 120 min rest
    const ms = [
      match("m1", { entrantIds: ["A", "B"] }),
      match("m2", { entrantIds: ["A", "C"] }),
      match("m3", { entrantIds: ["A", "D"] }),
    ];
    const res = autoSchedule(ms, [], { ...base, minRestMinutes: 120 });
    expect(res.assignments).toEqual([
      { matchId: "m1", scheduledAt: at("08:00"), courtId: "c1" },
      { matchId: "m2", scheduledAt: at("11:00"), courtId: "c1" }, // off-grid: exactly when A's rest ends
    ]);
    expect(res.unscheduled).toEqual(["m3"]);
    expect(detectConflicts(apply(ms, res), { ...base, minRestMinutes: 120 })).toEqual([]);
  });

  it("spills onto later dates in ascending date order and honours tz", () => {
    const courts = [court("c1", 480, 600, ["2026-03-21", DAY])]; // dates given unsorted, 2h window
    const ms = [match("m1"), match("m2"), match("m3")];
    const res = autoSchedule(ms, [], { minRestMinutes: 0, gapMinutes: 0, courts, tzOffsetMinutes: 0 });
    expect(res.assignments.map((a) => a.scheduledAt)).toEqual([
      "2026-03-14T08:00:00.000Z",
      "2026-03-14T09:00:00.000Z",
      "2026-03-21T08:00:00.000Z",
    ]);
    expect(detectConflicts(apply(ms, res), { minRestMinutes: 0, courts, tzOffsetMinutes: 0 })).toEqual([]);
  });

  it("rescheduling a match that is also in `existing` ignores its old slot", () => {
    const old = match("m1", { entrantIds: ["A", "B"], scheduledAt: at("08:00"), courtId: "c1" });
    const res = autoSchedule([{ ...old, scheduledAt: null, courtId: null }], [old], { ...base, courts: [court("c1")] });
    expect(res.assignments).toEqual([{ matchId: "m1", scheduledAt: at("08:00"), courtId: "c1" }]);
  });

  it("randomised: result never conflicts", () => {
    let a = 12345;
    const rand = () => {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    for (let run = 0; run < 25; run++) {
      const opts: AutoScheduleOptions = {
        minRestMinutes: Math.floor(rand() * 4) * 15,
        gapMinutes: Math.floor(rand() * 3) * 5,
        courts: [court("c1", 480, 1200, [DAY, "2026-03-15"]), court("c2", 600, 900, [DAY]), court("c3", 420, 780, ["2026-03-15"])],
      };
      const ms = Array.from({ length: 30 }, (_, i) => {
        const e1 = `T${Math.floor(rand() * 8)}`;
        let e2 = `T${Math.floor(rand() * 8)}`;
        if (e2 === e1) e2 = "T8";
        return match(`m${i}`, {
          entrantIds: [e1, e2],
          playerIds: [`P${Math.floor(rand() * 12)}`, `P${Math.floor(rand() * 12)}`],
          officialIds: [`R${Math.floor(rand() * 3)}`],
          durationMinutes: 30 + Math.floor(rand() * 4) * 15,
          priority: Math.floor(rand() * 5),
        });
      });
      const res = autoSchedule(ms, [], opts);
      expect(res.assignments.length + res.unscheduled.length).toBe(30);
      expect(res.assignments.length).toBeGreaterThan(5);
      expect(detectConflicts(apply(ms, res), opts)).toEqual([]);
    }
  });
});
