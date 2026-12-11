import { describe, expect, it } from "vitest";
import {
  advanceFixtures,
  generateDoubleElimination,
  generateSingleElimination,
  seedOrder,
} from "./elimination";
import type { FixtureSpec } from "./types";

/** Tiny deterministic PRNG. */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const ids = (n: number) => Array.from({ length: n }, (_, i) => `S${i + 1}`);
const get = (fx: FixtureSpec[], key: string) => {
  const f = fx.find((x) => x.key === key);
  if (!f) throw new Error(`missing ${key}`);
  return f;
};

interface Played {
  key: string;
  winner: string;
  loser: string;
}

interface SimResult {
  fixtures: FixtureSpec[];
  played: Played[];
  losses: Map<string, number>;
}

/**
 * Plays a bracket to completion. `pick` chooses the next playable fixture index and the
 * winning slot. Asserts the per-step invariants along the way.
 */
function simulate(
  initial: FixtureSpec[],
  pickMatch: (playable: FixtureSpec[]) => FixtureSpec,
  pickWinner: (f: FixtureSpec) => 1 | 2,
): SimResult {
  let fixtures = initial;
  const playedKeys = new Set<string>();
  const played: Played[] = [];
  const losses = new Map<string, number>();
  const maxSteps = initial.length + 1;

  const checkState = () => {
    // No entrant may sit in two unplayed, playable (non-bye) fixtures at once.
    const seen = new Map<string, string>();
    for (const f of fixtures) {
      if (f.isBye || playedKeys.has(f.key)) continue;
      for (const e of [f.entrant1, f.entrant2]) {
        if (e === null) continue;
        expect(seen.has(e), `${e} is in both ${seen.get(e)} and ${f.key}`).toBe(false);
        seen.set(e, f.key);
      }
    }
    // Eliminated entrants must not be waiting anywhere (checked by callers via loss counts).
  };

  checkState();
  for (let step = 0; step <= maxSteps; step++) {
    const playable = fixtures.filter(
      (f) => !f.isBye && !playedKeys.has(f.key) && f.entrant1 !== null && f.entrant2 !== null,
    );
    if (playable.length === 0) return { fixtures, played, losses };
    expect(step).toBeLessThan(maxSteps);
    const f = pickMatch(playable);
    expect(f.entrant1).not.toBe(f.entrant2);
    const slot = pickWinner(f);
    const winner = (slot === 1 ? f.entrant1 : f.entrant2) as string;
    const loser = (slot === 1 ? f.entrant2 : f.entrant1) as string;
    const before = fixtures;
    fixtures = advanceFixtures(fixtures, f.key, slot);
    expect(fixtures).not.toBe(before); // pure: new array
    playedKeys.add(f.key);
    played.push({ key: f.key, winner, loser });
    losses.set(loser, (losses.get(loser) ?? 0) + 1);
    checkState();
  }
  throw new Error("simulation did not terminate");
}

const randomSim = (fx: FixtureSpec[], rand: () => number) =>
  simulate(
    fx,
    (playable) => playable[Math.floor(rand() * playable.length)],
    () => (rand() < 0.5 ? 1 : 2),
  );

/** Structural checks shared by both formats. */
function checkWiring(fx: FixtureSpec[]) {
  const keys = new Set(fx.map((f) => f.key));
  expect(keys.size).toBe(fx.length);
  const targets = new Map<string, string>();
  for (const f of fx) {
    for (const ref of [f.winnerTo, f.loserTo]) {
      if (!ref) continue;
      expect(keys.has(ref.key), `${f.key} → ${ref.key}`).toBe(true);
      const slotKey = `${ref.key}#${ref.slot}`;
      // a destination slot has exactly one feeder
      expect(targets.has(slotKey), `${slotKey} fed by ${targets.get(slotKey)} and ${f.key}`).toBe(false);
      targets.set(slotKey, f.key);
    }
    if (f.winnerTo && f.loserTo) expect(f.winnerTo.key === f.loserTo.key && f.winnerTo.slot === f.loserTo.slot).toBe(false);
  }
}

describe("seedOrder", () => {
  it("produces standard seeding", () => {
    expect(seedOrder(1)).toEqual([1]);
    expect(seedOrder(2)).toEqual([1, 2]);
    expect(seedOrder(4)).toEqual([1, 4, 2, 3]);
    expect(seedOrder(8)).toEqual([1, 8, 4, 5, 2, 7, 3, 6]);
    expect(seedOrder(16)).toEqual([1, 16, 8, 9, 4, 13, 5, 12, 2, 15, 7, 10, 3, 14, 6, 11]);
  });

  it("pairs sum to size+1 and is a permutation", () => {
    for (const size of [2, 4, 8, 16, 32, 64]) {
      const o = seedOrder(size);
      expect([...o].sort((a, b) => a - b)).toEqual(Array.from({ length: size }, (_, i) => i + 1));
      for (let i = 0; i < size; i += 2) expect(o[i] + o[i + 1]).toBe(size + 1);
    }
  });

  it("rejects non powers of two", () => {
    for (const bad of [0, 3, 6, 12, -4, 2.5]) expect(() => seedOrder(bad)).toThrow();
  });
});

describe("generateSingleElimination", () => {
  it("requires at least 2 distinct entrants", () => {
    expect(() => generateSingleElimination([])).toThrow();
    expect(() => generateSingleElimination(["A"])).toThrow();
    expect(() => generateSingleElimination(["A", "A"])).toThrow();
  });

  it("8 entrants: pairings, keys and labels", () => {
    const fx = generateSingleElimination(ids(8));
    expect(fx.map((f) => f.key)).toEqual(["SE-R1-M1", "SE-R1-M2", "SE-R1-M3", "SE-R1-M4", "SE-R2-M1", "SE-R2-M2", "SE-R3-M1"]);
    expect(fx.slice(0, 4).map((f) => [f.entrant1, f.entrant2])).toEqual([
      ["S1", "S8"],
      ["S4", "S5"],
      ["S2", "S7"],
      ["S3", "S6"],
    ]);
    expect(fx.map((f) => f.label)).toEqual(["Quarterfinal", "Quarterfinal", "Quarterfinal", "Quarterfinal", "Semifinal", "Semifinal", "Final"]);
    expect(fx.every((f) => f.bracket === "main" && !f.isBye && !f.ifNecessary && f.groupLabel === null)).toBe(true);
    expect(get(fx, "SE-R1-M3").winnerTo).toEqual({ key: "SE-R2-M2", slot: 1 });
    expect(get(fx, "SE-R1-M4").winnerTo).toEqual({ key: "SE-R2-M2", slot: 2 });
    expect(get(fx, "SE-R3-M1").winnerTo).toBeNull();
    expect(fx.every((f) => f.loserTo === null)).toBe(true);
  });

  it("labels early rounds 'Round N' and supports keyPrefix", () => {
    const fx = generateSingleElimination(ids(32), { keyPrefix: "PO" });
    expect(get(fx, "PO-R1-M1").label).toBe("Round 1");
    expect(get(fx, "PO-R2-M1").label).toBe("Round 2");
    expect(get(fx, "PO-R3-M1").label).toBe("Quarterfinal");
    expect(get(fx, "PO-R4-M1").label).toBe("Semifinal");
    expect(get(fx, "PO-R5-M1").label).toBe("Final");
    expect(generateSingleElimination(ids(2))[0].label).toBe("Final");
  });

  it("5 entrants: top 3 seeds get byes and are pre-placed in round 2", () => {
    const fx = generateSingleElimination(ids(5));
    const byes = fx.filter((f) => f.isBye);
    expect(byes.map((f) => f.key)).toEqual(["SE-R1-M1", "SE-R1-M3", "SE-R1-M4"]);
    expect(byes.map((f) => f.entrant1 ?? f.entrant2)).toEqual(["S1", "S2", "S3"]);
    expect(get(fx, "SE-R1-M2")).toMatchObject({ entrant1: "S4", entrant2: "S5", isBye: false });
    expect(get(fx, "SE-R2-M1")).toMatchObject({ entrant1: "S1", entrant2: null });
    expect(get(fx, "SE-R2-M2")).toMatchObject({ entrant1: "S2", entrant2: "S3" });
  });

  for (let n = 2; n <= 17; n++) {
    it(`N=${n}: structure and byes`, () => {
      const entrants = ids(n);
      const fx = generateSingleElimination(entrants);
      checkWiring(fx);
      let size = 1;
      while (size < n) size *= 2;
      expect(fx).toHaveLength(size - 1);
      const byes = fx.filter((f) => f.isBye);
      expect(byes).toHaveLength(size - n);
      // byes go to the top seeds, all in round 1, lone entrant already in winnerTo slot
      expect(byes.map((f) => (f.entrant1 ?? f.entrant2) as string).sort()).toEqual(entrants.slice(0, size - n).sort());
      for (const b of byes) {
        expect(b.round).toBe(1);
        expect([b.entrant1, b.entrant2].filter((e) => e !== null)).toHaveLength(1);
        const ref = b.winnerTo;
        expect(ref).not.toBeNull();
        if (ref) {
          const dest = get(fx, ref.key);
          expect(ref.slot === 1 ? dest.entrant1 : dest.entrant2).toBe(b.entrant1 ?? b.entrant2);
        }
      }
      // every entrant appears exactly once in round 1
      const r1 = fx.filter((f) => f.round === 1).flatMap((f) => [f.entrant1, f.entrant2]).filter((e) => e !== null);
      expect([...r1].sort()).toEqual([...entrants].sort());
      expect(fx.filter((f) => f.label === "Final")).toHaveLength(1);
    });

    it(`N=${n}: random simulations always crown exactly one champion`, () => {
      const rand = mulberry32(1000 + n);
      for (let run = 0; run < 60; run++) {
        const entrants = ids(n);
        const thirdPlaceMatch = run % 2 === 1;
        const fx = generateSingleElimination(entrants, { thirdPlaceMatch });
        const sim = randomSim(fx, rand);
        const nonBye = fx.filter((f) => !f.isBye);
        // every non-bye fixture was played exactly once
        expect(sim.played.map((p) => p.key).sort()).toEqual(nonBye.map((f) => f.key).sort());
        const hasThird = thirdPlaceMatch && n >= 4;
        expect(fx.some((f) => f.key === "3P")).toBe(hasThird);
        expect(sim.played).toHaveLength(n - 1 + (hasThird ? 1 : 0));
        const final = sim.played.find((p) => get(fx, p.key).label === "Final") as Played;
        const mainLosses = new Map<string, number>();
        for (const p of sim.played) if (p.key !== "3P") mainLosses.set(p.loser, (mainLosses.get(p.loser) ?? 0) + 1);
        // exactly one unbeaten entrant: the champion; everyone else lost exactly once
        const unbeaten = entrants.filter((e) => !mainLosses.has(e));
        expect(unbeaten).toEqual([final.winner]);
        for (const e of entrants) if (e !== final.winner) expect(mainLosses.get(e)).toBe(1);
        // nobody plays after being eliminated (except in the third place match)
        const eliminated = new Set<string>();
        for (const p of sim.played) {
          if (p.key === "3P") continue;
          expect(eliminated.has(p.winner)).toBe(false);
          expect(eliminated.has(p.loser)).toBe(false);
          eliminated.add(p.loser);
        }
        if (hasThird) {
          const third = sim.played.find((p) => p.key === "3P") as Played;
          const semiLosers = sim.played.filter((p) => get(fx, p.key).label === "Semifinal").map((p) => p.loser);
          expect([third.winner, third.loser].sort()).toEqual(semiLosers.sort());
        }
      }
    });

    it(`N=${n}: seeds 1 and 2 can only meet in the final; favourites give a 1 v 2 final`, () => {
      const rand = mulberry32(77 + n);
      for (let run = 0; run < 40; run++) {
        const fx = generateSingleElimination(ids(n));
        const sim = randomSim(fx, rand);
        for (const p of sim.played) {
          if ([p.winner, p.loser].sort().join() === "S1,S2") expect(get(fx, p.key).label).toBe("Final");
        }
      }
      const seedOf = (e: string | null) => Number((e as string).slice(1));
      const fx = generateSingleElimination(ids(n));
      const chalk = simulate(
        fx,
        (playable) => playable[0],
        (f) => (seedOf(f.entrant1) < seedOf(f.entrant2) ? 1 : 2),
      );
      const last = chalk.played[chalk.played.length - 1];
      expect(get(fx, last.key).label).toBe("Final");
      expect(last).toMatchObject({ winner: "S1", loser: "S2" });
    });
  }

  it("third place match is wired from the semifinal losers", () => {
    const fx = generateSingleElimination(ids(6), { thirdPlaceMatch: true });
    const third = get(fx, "3P");
    expect(third).toMatchObject({ bracket: "main", label: "Third Place", isBye: false, winnerTo: null, loserTo: null });
    expect(get(fx, "SE-R2-M1").loserTo).toEqual({ key: "3P", slot: 1 });
    expect(get(fx, "SE-R2-M2").loserTo).toEqual({ key: "3P", slot: 2 });
    expect(generateSingleElimination(ids(4), { thirdPlaceMatch: true }).filter((f) => f.key === "3P")).toHaveLength(1);
    // fewer than 4 entrants: no third place match
    expect(generateSingleElimination(ids(3), { thirdPlaceMatch: true }).some((f) => f.key === "3P")).toBe(false);
    expect(generateSingleElimination(ids(2), { thirdPlaceMatch: true }).some((f) => f.key === "3P")).toBe(false);
  });
});

describe("advanceFixtures", () => {
  it("is pure and moves winner/loser", () => {
    const fx = generateSingleElimination(ids(4), { thirdPlaceMatch: true });
    const snapshot = JSON.stringify(fx);
    const next = advanceFixtures(fx, "SE-R1-M1", 2);
    expect(JSON.stringify(fx)).toBe(snapshot);
    expect(get(next, "SE-R2-M1").entrant1).toBe("S4");
    expect(get(next, "3P").entrant1).toBe("S1");
    const next2 = advanceFixtures(next, "SE-R1-M2", 1);
    expect(get(next2, "SE-R2-M1")).toMatchObject({ entrant1: "S4", entrant2: "S2" });
    expect(get(next2, "3P")).toMatchObject({ entrant1: "S1", entrant2: "S3" });
  });

  it("rejects unknown, bye and incomplete fixtures", () => {
    const fx = generateSingleElimination(ids(3));
    expect(() => advanceFixtures(fx, "nope", 1)).toThrow();
    expect(() => advanceFixtures(fx, "SE-R1-M1", 1)).toThrow(/bye/);
    expect(() => advanceFixtures(fx, "SE-R2-M1", 1)).toThrow(/two entrants/);
  });

  it("forwards an entrant arriving in a losers bye fixture through the winnerTo chain", () => {
    // 5 entrants: only W-R1-M2 (S4 v S5) is played in winners round 1.
    const fx = generateDoubleElimination(ids(5));
    expect(get(fx, "L-R1-M1")).toMatchObject({ isBye: true, entrant1: null, entrant2: null });
    expect(get(fx, "L-R1-M2")).toMatchObject({ isBye: true }); // receives nobody at all
    expect(get(fx, "W-R1-M2").loserTo).toEqual({ key: "L-R1-M1", slot: 2 });
    const next = advanceFixtures(fx, "W-R1-M2", 1);
    // S5 sits in the bye fixture (display) AND has already been forwarded to L-R2-M1 slot 2
    expect(get(next, "L-R1-M1")).toMatchObject({ entrant1: null, entrant2: "S5" });
    expect(get(next, "L-R2-M1")).toMatchObject({ entrant2: "S5", isBye: false });
    expect(get(next, "W-R2-M1")).toMatchObject({ entrant1: "S1", entrant2: "S4" });
  });
});

describe("generateDoubleElimination", () => {
  it("requires at least 2 distinct entrants", () => {
    expect(() => generateDoubleElimination([])).toThrow();
    expect(() => generateDoubleElimination(["A"])).toThrow();
    expect(() => generateDoubleElimination(["A", "B", "A"])).toThrow();
  });

  it("2 entrants: winners final, loser comes back in the grand final", () => {
    const fx = generateDoubleElimination(ids(2), { grandFinalReset: true });
    expect(fx.map((f) => f.key)).toEqual(["W-R1-M1", "GF-1", "GF-2"]);
    expect(get(fx, "W-R1-M1")).toMatchObject({
      winnerTo: { key: "GF-1", slot: 1 },
      loserTo: { key: "GF-1", slot: 2 },
      label: "Winners Final",
    });
    let s = advanceFixtures(fx, "W-R1-M1", 2);
    expect(get(s, "GF-1")).toMatchObject({ entrant1: "S2", entrant2: "S1" });
    s = advanceFixtures(s, "GF-1", 2);
    expect(get(s, "GF-2")).toMatchObject({ entrant1: "S1", entrant2: "S2" });
  });

  it("8 entrants: full wiring", () => {
    const fx = generateDoubleElimination(ids(8), { grandFinalReset: true });
    checkWiring(fx);
    expect(fx.map((f) => f.key)).toEqual([
      "W-R1-M1", "W-R1-M2", "W-R1-M3", "W-R1-M4", "W-R2-M1", "W-R2-M2", "W-R3-M1",
      "L-R1-M1", "L-R1-M2", "L-R2-M1", "L-R2-M2", "L-R3-M1", "L-R4-M1",
      "GF-1", "GF-2",
    ]);
    expect(fx.some((f) => f.isBye)).toBe(false);
    expect(fx.filter((f) => f.bracket === "winners")).toHaveLength(7);
    expect(fx.filter((f) => f.bracket === "losers")).toHaveLength(6);
    expect(fx.filter((f) => f.bracket === "final")).toHaveLength(2);
    // W-R1 losers pair up in L-R1
    expect(get(fx, "W-R1-M1").loserTo).toEqual({ key: "L-R1-M1", slot: 1 });
    expect(get(fx, "W-R1-M2").loserTo).toEqual({ key: "L-R1-M1", slot: 2 });
    expect(get(fx, "W-R1-M3").loserTo).toEqual({ key: "L-R1-M2", slot: 1 });
    expect(get(fx, "W-R1-M4").loserTo).toEqual({ key: "L-R1-M2", slot: 2 });
    // W-R2 losers cross over (reverse order) into slot 1 of L-R2
    expect(get(fx, "W-R2-M1").loserTo).toEqual({ key: "L-R2-M2", slot: 1 });
    expect(get(fx, "W-R2-M2").loserTo).toEqual({ key: "L-R2-M1", slot: 1 });
    expect(get(fx, "L-R1-M1").winnerTo).toEqual({ key: "L-R2-M1", slot: 2 });
    expect(get(fx, "L-R1-M2").winnerTo).toEqual({ key: "L-R2-M2", slot: 2 });
    expect(get(fx, "L-R2-M1").winnerTo).toEqual({ key: "L-R3-M1", slot: 1 });
    expect(get(fx, "L-R2-M2").winnerTo).toEqual({ key: "L-R3-M1", slot: 2 });
    expect(get(fx, "L-R3-M1").winnerTo).toEqual({ key: "L-R4-M1", slot: 2 });
    expect(get(fx, "W-R3-M1").loserTo).toEqual({ key: "L-R4-M1", slot: 1 });
    expect(get(fx, "W-R3-M1").winnerTo).toEqual({ key: "GF-1", slot: 1 });
    expect(get(fx, "L-R4-M1").winnerTo).toEqual({ key: "GF-1", slot: 2 });
    expect(fx.filter((f) => f.bracket === "losers").every((f) => f.loserTo === null)).toBe(true);
    expect(get(fx, "GF-1")).toMatchObject({
      bracket: "final", label: "Grand Final", ifNecessary: false,
      winnerTo: { key: "GF-2", slot: 1 }, loserTo: { key: "GF-2", slot: 2 },
    });
    expect(get(fx, "GF-2")).toMatchObject({ bracket: "final", label: "Grand Final Reset", ifNecessary: true, winnerTo: null, loserTo: null });
    expect(get(fx, "W-R1-M1").label).toBe("Winners Round 1");
    expect(get(fx, "W-R2-M1").label).toBe("Winners Semifinal");
    expect(get(fx, "W-R3-M1").label).toBe("Winners Final");
    expect(get(fx, "L-R3-M1").label).toBe("Losers Round 3");
    expect(get(fx, "L-R4-M1").label).toBe("Losers Final");
  });

  it("without grandFinalReset there is no GF-2 and GF-1 is terminal", () => {
    const fx = generateDoubleElimination(ids(6));
    expect(fx.some((f) => f.key === "GF-2")).toBe(false);
    expect(get(fx, "GF-1")).toMatchObject({ winnerTo: null, loserTo: null });
    expect(fx.every((f) => !f.ifNecessary)).toBe(true);
  });

  it("grand final reset semantics", () => {
    const play = (gfWinner: 1 | 2) => {
      let s = generateDoubleElimination(ids(4), { grandFinalReset: true });
      for (const k of ["W-R1-M1", "W-R1-M2", "W-R2-M1", "L-R1-M1", "L-R2-M1"]) s = advanceFixtures(s, k, 1);
      const gf1 = get(s, "GF-1");
      expect(gf1.entrant1).toBe("S1"); // winners champion in slot 1
      expect(gf1.entrant2).not.toBeNull();
      return { before: s, after: advanceFixtures(s, "GF-1", gfWinner) };
    };
    // winners-bracket champion wins → GF-2 cancelled, never populated
    const a = play(1);
    expect(get(a.after, "GF-2")).toMatchObject({ entrant1: null, entrant2: null });
    // losers-bracket champion wins → reset: GF-1 winner slot 1, loser slot 2
    const b = play(2);
    const gf1 = get(b.before, "GF-1");
    expect(get(b.after, "GF-2")).toMatchObject({ entrant1: gf1.entrant2, entrant2: gf1.entrant1 });
  });

  for (let n = 2; n <= 17; n++) {
    it(`N=${n}: structure, byes and liveness`, () => {
      for (const grandFinalReset of [false, true]) {
        const entrants = ids(n);
        const fx = generateDoubleElimination(entrants, { grandFinalReset });
        checkWiring(fx);
        let size = 1;
        while (size < n) size *= 2;
        const k = Math.log2(size);
        expect(fx.filter((f) => f.bracket === "winners")).toHaveLength(size - 1);
        expect(fx.filter((f) => f.bracket === "losers")).toHaveLength(Math.max(0, size - 2));
        expect(Math.max(0, ...fx.filter((f) => f.bracket === "losers").map((f) => f.round))).toBe(2 * (k - 1));
        // winners byes: round 1 only, top seeds, pre-placed, and never produce a loser
        const wByes = fx.filter((f) => f.bracket === "winners" && f.isBye);
        expect(wByes).toHaveLength(size - n);
        for (const b of wByes) {
          expect(b.round).toBe(1);
          expect(b.loserTo).toBeNull();
          const lone = b.entrant1 ?? b.entrant2;
          expect(lone).not.toBeNull();
          const ref = b.winnerTo as { key: string; slot: 1 | 2 };
          const dest = get(fx, ref.key);
          expect(ref.slot === 1 ? dest.entrant1 : dest.entrant2).toBe(lone);
        }
        // losers / final fixtures start empty; bye fixtures never have a loserTo
        for (const f of fx) {
          if (f.bracket !== "winners") expect([f.entrant1, f.entrant2]).toEqual([null, null]);
          if (f.isBye) expect(f.loserTo).toBeNull();
          if (f.bracket === "final") expect(f.isBye).toBe(false);
        }
        // total real matches (excluding the reset) of a double elimination is 2n - 2
        const real = fx.filter((f) => !f.isBye && !f.ifNecessary);
        expect(real).toHaveLength(2 * n - 2);
      }
    });
  }

  for (let n = 3; n <= 17; n++) {
    for (const grandFinalReset of [true, false]) {
      it(`N=${n}, reset=${grandFinalReset}: random simulations satisfy double-elimination invariants`, () => {
        const rand = mulberry32(5000 + n * 2 + (grandFinalReset ? 1 : 0));
        let resets = 0;
        const runs = 120;
        for (let run = 0; run < runs; run++) {
          const entrants = ids(n);
          const fx = generateDoubleElimination(entrants, { grandFinalReset });
          const sim = randomSim(fx, rand);
          const playedKeys = sim.played.map((p) => p.key);
          expect(new Set(playedKeys).size).toBe(playedKeys.length);

          const gf1 = sim.played.find((p) => p.key === "GF-1") as Played;
          expect(gf1).toBeDefined();
          const gf1Fixture = get(sim.fixtures, "GF-1");
          const gf2 = sim.played.find((p) => p.key === "GF-2");
          const lbChampWonGf1 = gf1.winner === gf1Fixture.entrant2;
          if (grandFinalReset) {
            expect(gf2 !== undefined).toBe(lbChampWonGf1);
            if (!lbChampWonGf1) {
              expect(get(sim.fixtures, "GF-2")).toMatchObject({ entrant1: null, entrant2: null });
            } else {
              resets += 1;
              expect([gf2?.winner, gf2?.loser].sort()).toEqual([gf1.winner, gf1.loser].sort());
            }
          } else {
            expect(gf2).toBeUndefined();
          }

          // every non-bye fixture is played, except a cancelled GF-2; bye fixtures never are
          const expected = fx.filter((f) => !f.isBye && !(f.key === "GF-2" && !gf2)).map((f) => f.key);
          expect([...playedKeys].sort()).toEqual(expected.sort());

          const last = sim.played[sim.played.length - 1];
          expect(last.key).toBe(gf2 ? "GF-2" : "GF-1");
          const champion = last.winner;

          // real double elimination: everyone but the champion loses exactly twice…
          for (const e of entrants) {
            const l = sim.losses.get(e) ?? 0;
            if (e === champion) {
              expect(l).toBeLessThanOrEqual(1);
            } else if (!grandFinalReset && e === gf1.loser && gf1.loser === gf1Fixture.entrant1) {
              // …except, without a reset, an unbeaten winners champion who loses the single GF.
              expect(l).toBe(1);
            } else {
              expect(l, `${e} losses (N=${n})`).toBe(2);
            }
          }
          if (grandFinalReset) {
            const nonChampions = entrants.filter((e) => e !== champion);
            expect(nonChampions.every((e) => sim.losses.get(e) === 2)).toBe(true);
            expect(sim.played).toHaveLength(2 * n - 2 + (gf2 ? 1 : 0));
          }

          // nobody plays again after a second loss; first loss always happens in winners/GF
          const lossCount = new Map<string, number>();
          for (const p of sim.played) {
            for (const e of [p.winner, p.loser]) expect(lossCount.get(e) ?? 0).toBeLessThan(2);
            const bracket = get(fx, p.key).bracket;
            if (bracket === "losers") {
              expect(lossCount.get(p.winner)).toBe(1);
              expect(lossCount.get(p.loser)).toBe(1);
            }
            if (bracket === "winners") {
              expect(lossCount.get(p.winner) ?? 0).toBe(0);
              expect(lossCount.get(p.loser) ?? 0).toBe(0);
            }
            lossCount.set(p.loser, (lossCount.get(p.loser) ?? 0) + 1);
          }

          // bye fixtures hold at most one entrant, non-bye fixtures that were played held two
          for (const f of sim.fixtures) {
            if (f.isBye) expect([f.entrant1, f.entrant2].filter((e) => e !== null).length).toBeLessThanOrEqual(1);
          }
        }
        if (grandFinalReset) {
          expect(resets).toBeGreaterThan(0);
          expect(resets).toBeLessThan(runs);
        }
      });
    }
  }

  it("seeds 1 and 2 can only meet in the winners final or later", () => {
    const rand = mulberry32(42);
    for (let n = 3; n <= 17; n++) {
      for (let run = 0; run < 30; run++) {
        const fx = generateDoubleElimination(ids(n), { grandFinalReset: true });
        const sim = randomSim(fx, rand);
        const meetings = sim.played.filter((p) => [p.winner, p.loser].sort().join() === "S1,S2");
        if (meetings.length > 0) {
          const first = get(fx, meetings[0].key);
          // their first meeting is the winners final, or a losers/final match after both dropped
          if (first.bracket === "winners") expect(first.label).toBe("Winners Final");
        }
      }
    }
  });

  it("all favourites winning gives S1 the title over S2 without a reset", () => {
    const seedOf = (e: string | null) => Number((e as string).slice(1));
    for (let n = 3; n <= 17; n++) {
      const fx = generateDoubleElimination(ids(n), { grandFinalReset: true });
      const sim = simulate(fx, (p) => p[0], (f) => (seedOf(f.entrant1) < seedOf(f.entrant2) ? 1 : 2));
      const last = sim.played[sim.played.length - 1];
      expect(last).toMatchObject({ key: "GF-1", winner: "S1", loser: "S2" });
    }
  });

  it("is deterministic", () => {
    expect(generateDoubleElimination(ids(11), { grandFinalReset: true })).toEqual(
      generateDoubleElimination(ids(11), { grandFinalReset: true }),
    );
  });
});
