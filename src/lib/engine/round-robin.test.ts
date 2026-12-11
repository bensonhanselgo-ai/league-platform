import { describe, expect, it } from "vitest";
import { assignGroups, generateGroupStage, generateRoundRobin } from "./round-robin";

const ids = (n: number, p = "T") => Array.from({ length: n }, (_, i) => `${p}${i + 1}`);
const pairKey = (a: string, b: string) => [a, b].sort().join("~");

describe("generateRoundRobin", () => {
  for (let n = 2; n <= 12; n++) {
    for (const rounds of [1, 2, 3]) {
      it(`N=${n}, rounds=${rounds}: every pair meets exactly ${rounds}x, nobody plays twice in a round`, () => {
        const entrants = ids(n);
        const { fixtures, byes } = generateRoundRobin(entrants, { rounds });
        const perCycle = n % 2 === 0 ? n - 1 : n;
        expect(fixtures).toHaveLength((rounds * n * (n - 1)) / 2);

        const meetings = new Map<string, number>();
        for (const f of fixtures) {
          expect(f.entrant1).not.toBeNull();
          expect(f.entrant2).not.toBeNull();
          expect(f.entrant1).not.toBe(f.entrant2);
          const k = pairKey(f.entrant1 as string, f.entrant2 as string);
          meetings.set(k, (meetings.get(k) ?? 0) + 1);
          expect(f.bracket).toBe("round_robin");
          expect(f.groupLabel).toBeNull();
          expect(f.isBye).toBe(false);
          expect(f.ifNecessary).toBe(false);
          expect(f.winnerTo).toBeNull();
          expect(f.loserTo).toBeNull();
          expect(f.key).toBe(`RR-R${f.round}-M${f.matchNumber}`);
          expect(f.label).toBe(`Round ${f.round}`);
        }
        expect(meetings.size).toBe((n * (n - 1)) / 2);
        for (const count of meetings.values()) expect(count).toBe(rounds);
        expect(new Set(fixtures.map((f) => f.key)).size).toBe(fixtures.length);

        const roundNumbers = [...new Set(fixtures.map((f) => f.round))].sort((a, b) => a - b);
        expect(roundNumbers).toEqual(Array.from({ length: rounds * perCycle }, (_, i) => i + 1));

        for (const r of roundNumbers) {
          const inRound = fixtures.filter((f) => f.round === r);
          const playing = inRound.flatMap((f) => [f.entrant1, f.entrant2]);
          expect(new Set(playing).size).toBe(playing.length);
          expect(inRound.map((f) => f.matchNumber)).toEqual(inRound.map((_, i) => i + 1));
          const resting = byes.filter((b) => b.round === r).map((b) => b.entrant);
          if (n % 2 === 0) {
            expect(resting).toHaveLength(0);
            expect(playing).toHaveLength(n);
          } else {
            expect(resting).toHaveLength(1);
            expect(playing).not.toContain(resting[0]);
            expect(new Set([...playing, ...resting])).toEqual(new Set(entrants));
          }
        }
        if (n % 2 === 1) {
          // everyone rests exactly once per cycle
          for (const e of entrants) expect(byes.filter((b) => b.entrant === e)).toHaveLength(rounds);
        } else {
          expect(byes).toHaveLength(0);
        }
      });
    }
  }

  it("mirrors home/away on the second cycle", () => {
    for (const n of [4, 5, 8]) {
      const { fixtures } = generateRoundRobin(ids(n), { rounds: 2 });
      const half = fixtures.length / 2;
      const first = fixtures.slice(0, half);
      const second = fixtures.slice(half);
      first.forEach((f, i) => {
        expect(second[i].entrant1).toBe(f.entrant2);
        expect(second[i].entrant2).toBe(f.entrant1);
      });
    }
  });

  it("balances home/away within a single cycle (difference at most 1 for even N)", () => {
    for (const n of [4, 6, 8, 10, 12]) {
      const { fixtures } = generateRoundRobin(ids(n));
      for (const e of ids(n)) {
        const home = fixtures.filter((f) => f.entrant1 === e).length;
        const away = fixtures.filter((f) => f.entrant2 === e).length;
        expect(Math.abs(home - away)).toBeLessThanOrEqual(1);
      }
    }
  });

  it("uses group bracket, label and key prefix for groups", () => {
    const { fixtures } = generateRoundRobin(ids(4), { groupLabel: "B" });
    expect(fixtures.every((f) => f.bracket === "group" && f.groupLabel === "B")).toBe(true);
    expect(fixtures[0].key).toBe("GB-R1-M1");
    const custom = generateRoundRobin(ids(4), { groupLabel: "B", keyPrefix: "X" });
    expect(custom.fixtures[0].key).toBe("X-R1-M1");
    expect(generateRoundRobin(ids(4), { keyPrefix: "LG" }).fixtures[0].key).toBe("LG-R1-M1");
  });

  it("handles degenerate inputs", () => {
    expect(generateRoundRobin([])).toEqual({ fixtures: [], byes: [] });
    expect(generateRoundRobin(["A"])).toEqual({ fixtures: [], byes: [] });
    expect(() => generateRoundRobin(ids(4), { rounds: 0 })).toThrow();
    expect(() => generateRoundRobin(ids(4), { rounds: 1.5 })).toThrow();
    expect(() => generateRoundRobin(["A", "A", "B"])).toThrow();
  });

  it("is deterministic and does not mutate its input", () => {
    const entrants = ids(7);
    const copy = [...entrants];
    expect(generateRoundRobin(entrants, { rounds: 2 })).toEqual(generateRoundRobin(entrants, { rounds: 2 }));
    expect(entrants).toEqual(copy);
  });
});

describe("assignGroups", () => {
  it("distributes in snake order", () => {
    expect(assignGroups(ids(8, "S"), 4)).toEqual({
      A: ["S1", "S8"],
      B: ["S2", "S7"],
      C: ["S3", "S6"],
      D: ["S4", "S5"],
    });
    expect(assignGroups(ids(10, "S"), 3)).toEqual({
      A: ["S1", "S6", "S7"],
      B: ["S2", "S5", "S8"],
      C: ["S3", "S4", "S9", "S10"],
    });
  });

  it("keeps group sizes within one of each other and uses every entrant once", () => {
    for (let n = 0; n <= 30; n++) {
      for (let g = 1; g <= 6; g++) {
        const groups = assignGroups(ids(n), g);
        expect(Object.keys(groups)).toHaveLength(g);
        const sizes = Object.values(groups).map((x) => x.length);
        expect(Math.max(...sizes) - Math.min(...sizes)).toBeLessThanOrEqual(1);
        expect(Object.values(groups).flat().sort()).toEqual(ids(n).sort());
      }
    }
  });

  it("labels groups A, B, … and rejects bad counts", () => {
    expect(Object.keys(assignGroups(ids(6), 3))).toEqual(["A", "B", "C"]);
    expect(Object.keys(assignGroups(ids(28), 28)).slice(-3)).toEqual(["Z", "AA", "AB"]);
    expect(() => assignGroups(ids(4), 0)).toThrow();
    expect(() => assignGroups(ids(4), 1.5)).toThrow();
  });
});

describe("generateGroupStage", () => {
  it("concatenates per-group round robins", () => {
    const groups = assignGroups(ids(9), 2); // A: 5, B: 4
    const { fixtures, byes } = generateGroupStage(groups, 2);
    const a = fixtures.filter((f) => f.groupLabel === "A");
    const b = fixtures.filter((f) => f.groupLabel === "B");
    expect(a).toHaveLength(20);
    expect(b).toHaveLength(12);
    expect(fixtures).toHaveLength(32);
    expect(byes).toHaveLength(10);
    expect(new Set(fixtures.map((f) => f.key)).size).toBe(fixtures.length);
    for (const f of fixtures) {
      const members = groups[f.groupLabel as string];
      expect(members).toContain(f.entrant1);
      expect(members).toContain(f.entrant2);
      expect(f.bracket).toBe("group");
      expect(f.key.startsWith(`G${f.groupLabel}-`)).toBe(true);
    }
  });

  it("defaults to a single round", () => {
    expect(generateGroupStage({ A: ids(4), B: ids(4, "U") }).fixtures).toHaveLength(12);
  });
});
