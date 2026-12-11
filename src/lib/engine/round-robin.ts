import type { EntrantId, FixtureSpec, RoundRobinOptions, RoundRobinResult } from "./types";

/**
 * Round-robin fixtures using the circle method.
 *
 * The first entrant stays fixed while the others rotate one seat per round. With an odd
 * number of entrants a phantom seat is added; whoever is paired with the phantom has a bye
 * (reported in `byes`, no fixture is generated).
 *
 * `rounds` is the number of full cycles. Home/away (entrant1/entrant2) is mirrored on every
 * second cycle and round numbers keep counting across cycles.
 */
export function generateRoundRobin(entrants: EntrantId[], opts: RoundRobinOptions = {}): RoundRobinResult {
  const cycles = opts.rounds ?? 1;
  if (!Number.isInteger(cycles) || cycles < 1) {
    throw new Error("Round robin: rounds must be a positive integer");
  }
  if (new Set(entrants).size !== entrants.length) {
    throw new Error("Round robin: duplicate entrants");
  }
  const groupLabel = opts.groupLabel ?? null;
  const prefix = opts.keyPrefix ?? (groupLabel !== null ? `G${groupLabel}` : "RR");
  const fixtures: FixtureSpec[] = [];
  const byes: RoundRobinResult["byes"] = [];
  if (entrants.length < 2) return { fixtures, byes };

  const seats: (EntrantId | null)[] = [...entrants];
  if (seats.length % 2 === 1) seats.push(null);
  const n = seats.length;
  const roundsPerCycle = n - 1;

  for (let cycle = 0; cycle < cycles; cycle++) {
    // Each cycle restarts from the same seating so that cycle 2 is the exact mirror of cycle 1.
    const ring = [...seats];
    for (let r = 0; r < roundsPerCycle; r++) {
      const round = cycle * roundsPerCycle + r + 1;
      let matchNumber = 0;
      for (let i = 0; i < n / 2; i++) {
        const a = ring[i];
        const b = ring[n - 1 - i];
        if (a === null || b === null) {
          const resting = a ?? b;
          if (resting !== null) byes.push({ round, entrant: resting });
          continue;
        }
        // Balance home/away inside a cycle: the fixed seat alternates every round, the other
        // pairings alternate by seat index. Odd cycles (2nd, 4th…) mirror everything.
        let swap = i === 0 ? r % 2 === 1 : i % 2 === 1;
        if (cycle % 2 === 1) swap = !swap;
        matchNumber += 1;
        fixtures.push({
          key: `${prefix}-R${round}-M${matchNumber}`,
          bracket: groupLabel !== null ? "group" : "round_robin",
          groupLabel,
          round,
          matchNumber,
          entrant1: swap ? b : a,
          entrant2: swap ? a : b,
          isBye: false,
          winnerTo: null,
          loserTo: null,
          ifNecessary: false,
          label: `Round ${round}`,
        });
      }
      // Rotate every seat except the first: the last seat moves to position 1.
      const last = ring.pop() as EntrantId | null;
      ring.splice(1, 0, last);
    }
  }
  return { fixtures, byes };
}

/** "A".."Z", then "AA", "AB"… */
function groupLabelFor(index: number): string {
  let label = "";
  let i = index;
  do {
    label = String.fromCharCode(65 + (i % 26)) + label;
    i = Math.floor(i / 26) - 1;
  } while (i >= 0);
  return label;
}

/**
 * Snake (serpentine) distribution of seeded entrants into groups:
 * seeds go A,B,C then C,B,A then A,B,C … so group strength is balanced.
 */
export function assignGroups(seeded: EntrantId[], groupCount: number): Record<string, EntrantId[]> {
  if (!Number.isInteger(groupCount) || groupCount < 1) {
    throw new Error("assignGroups: groupCount must be a positive integer");
  }
  const groups: Record<string, EntrantId[]> = {};
  const labels: string[] = [];
  for (let g = 0; g < groupCount; g++) {
    const label = groupLabelFor(g);
    labels.push(label);
    groups[label] = [];
  }
  seeded.forEach((entrant, i) => {
    const row = Math.floor(i / groupCount);
    const col = i % groupCount;
    const g = row % 2 === 0 ? col : groupCount - 1 - col;
    groups[labels[g]].push(entrant);
  });
  return groups;
}

/** Round robin inside every group; fixtures and byes of all groups concatenated in group order. */
export function generateGroupStage(groups: Record<string, EntrantId[]>, rounds = 1): RoundRobinResult {
  const fixtures: FixtureSpec[] = [];
  const byes: RoundRobinResult["byes"] = [];
  for (const label of Object.keys(groups)) {
    const res = generateRoundRobin(groups[label], { rounds, groupLabel: label });
    fixtures.push(...res.fixtures);
    byes.push(...res.byes);
  }
  return { fixtures, byes };
}
