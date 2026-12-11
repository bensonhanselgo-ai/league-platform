import type {
  DoubleEliminationOptions,
  EntrantId,
  FixtureSpec,
  SingleEliminationOptions,
  SlotRef,
} from "./types";

/**
 * Standard bracket seeding positions for a power-of-two bracket.
 * Adjacent pairs are the round-1 pairings: 8 → [1,8, 4,5, 2,7, 3,6].
 * Built by repeatedly replacing each seed s with the pair (s, size+1-s), which keeps
 * seeds 1 and 2 in opposite halves, 1-4 in different quarters, and so on.
 */
export function seedOrder(size: number): number[] {
  if (!Number.isInteger(size) || size < 1 || (size & (size - 1)) !== 0) {
    throw new Error("seedOrder: size must be a power of two");
  }
  let order = [1];
  while (order.length < size) {
    const next = order.length * 2;
    order = order.flatMap((s) => [s, next + 1 - s]);
  }
  return order;
}

function nextPowerOfTwo(n: number): number {
  let size = 1;
  while (size < n) size *= 2;
  return size;
}

function assertEntrants(seeded: EntrantId[], min: number, what: string): void {
  if (seeded.length < min) throw new Error(`${what} requires at least ${min} entrants`);
  if (new Set(seeded).size !== seeded.length) throw new Error(`${what}: duplicate entrants`);
}

function blank(
  key: string,
  bracket: FixtureSpec["bracket"],
  round: number,
  matchNumber: number,
  label: string,
): FixtureSpec {
  return {
    key,
    bracket,
    groupLabel: null,
    round,
    matchNumber,
    entrant1: null,
    entrant2: null,
    isBye: false,
    winnerTo: null,
    loserTo: null,
    ifNecessary: false,
    label,
  };
}

/** Slot of the next-round fixture fed by match `m` (1-based): matches 1,2 → M1; 3,4 → M2 … */
function nextSlot(m: number): { match: number; slot: 1 | 2 } {
  return { match: Math.ceil(m / 2), slot: m % 2 === 1 ? 1 : 2 };
}

function setSlot(f: FixtureSpec, slot: 1 | 2, entrant: EntrantId | null): void {
  if (slot === 1) f.entrant1 = entrant;
  else f.entrant2 = entrant;
}

/**
 * Single elimination. `seeded[0]` is seed 1. The field is padded to the next power of two;
 * the missing bottom seeds become byes for the top seeds. A round-1 fixture with a single
 * entrant is `isBye` and that entrant is already written into its round-2 slot.
 */
export function generateSingleElimination(
  seeded: EntrantId[],
  opts: SingleEliminationOptions = {},
): FixtureSpec[] {
  assertEntrants(seeded, 2, "Single elimination");
  const prefix = opts.keyPrefix ?? "SE";
  const n = seeded.length;
  const size = nextPowerOfTwo(n);
  const totalRounds = Math.log2(size);
  const order = seedOrder(size);
  const key = (r: number, m: number) => `${prefix}-R${r}-M${m}`;
  const labelFor = (r: number) => {
    const fromEnd = totalRounds - r;
    if (fromEnd === 0) return "Final";
    if (fromEnd === 1) return "Semifinal";
    if (fromEnd === 2) return "Quarterfinal";
    return `Round ${r}`;
  };

  const byKey = new Map<string, FixtureSpec>();
  const fixtures: FixtureSpec[] = [];
  for (let r = 1; r <= totalRounds; r++) {
    const count = size / 2 ** r;
    for (let m = 1; m <= count; m++) {
      const f = blank(key(r, m), "main", r, m, labelFor(r));
      if (r < totalRounds) {
        const nx = nextSlot(m);
        f.winnerTo = { key: key(r + 1, nx.match), slot: nx.slot };
      }
      fixtures.push(f);
      byKey.set(f.key, f);
    }
  }

  // Round 1 seeding. Because n > size/2 every round-1 fixture has at least one entrant.
  for (let m = 1; m <= size / 2; m++) {
    const f = byKey.get(key(1, m)) as FixtureSpec;
    const s1 = order[2 * (m - 1)];
    const s2 = order[2 * (m - 1) + 1];
    f.entrant1 = s1 <= n ? seeded[s1 - 1] : null;
    f.entrant2 = s2 <= n ? seeded[s2 - 1] : null;
    const lone = f.entrant1 === null ? f.entrant2 : f.entrant2 === null ? f.entrant1 : null;
    if (lone !== null && f.winnerTo) {
      f.isBye = true;
      setSlot(byKey.get(f.winnerTo.key) as FixtureSpec, f.winnerTo.slot, lone);
    }
  }

  // Third place: fed by the losers of the two semifinals. With >= 4 entrants the semifinal
  // round can never contain a bye (byes only exist in round 1 and the semis are round 1 only
  // when the field is exactly 4).
  if (opts.thirdPlaceMatch && n >= 4) {
    const semiRound = totalRounds - 1;
    const third = blank("3P", "main", totalRounds, 2, "Third Place");
    (byKey.get(key(semiRound, 1)) as FixtureSpec).loserTo = { key: "3P", slot: 1 };
    (byKey.get(key(semiRound, 2)) as FixtureSpec).loserTo = { key: "3P", slot: 2 };
    fixtures.push(third);
  }
  return fixtures;
}

/**
 * Which losers-bracket match (1-based) the loser of winners round `r`, match `m` drops into.
 * `count` = number of matches in that winners round (= matches in the receiving losers round).
 * The order is shuffled per round (reverse on even rounds, half-rotation on odd rounds) so
 * that an entrant dropping down does not immediately meet the opponent it already played
 * in the winners bracket.
 */
function dropMatch(r: number, m: number, count: number): number {
  if (count === 1) return 1;
  if (r % 2 === 0) return count + 1 - m;
  return ((m - 1 + count / 2) % count) + 1;
}

/**
 * Double elimination. Supports >= 2 entrants.
 *
 * Layout for a bracket of size S = 2^k (after padding):
 *  - Winners: rounds 1..k, keys `W-R{r}-M{n}`, S/2^r matches in round r.
 *  - Losers:  rounds 1..2(k-1), keys `L-R{r}-M{n}`.
 *      L-R1            : losers of W-R1, paired (W-R1-M1 & M2 → L-R1-M1 …).
 *      L-R(2j)   j>=1  : "drop" round — slot 1 = loser of W-R(j+1) (see dropMatch),
 *                         slot 2 = winner of L-R(2j-1) match with the same number.
 *      L-R(2j+1) j>=1  : "consolidation" round — winners of L-R(2j), paired.
 *  - `GF-1`: slot 1 = winners-bracket champion, slot 2 = losers-bracket champion.
 *  - `GF-2` (only with grandFinalReset, ifNecessary): GF-1 winner → slot 1, loser → slot 2.
 *    Platform rule: if GF-1 is won by its slot-1 entrant, GF-2 is cancelled/never populated.
 *  - 2 entrants: W-R1-M1 only, its loser goes straight to GF-1 slot 2 (no losers bracket).
 *
 * Byes (non-power-of-two fields): a W-R1 fixture with one entrant is `isBye`, the entrant is
 * pre-placed in W-R2 and the fixture has `loserTo: null` because it never produces a loser.
 * Consequently some losers fixtures will structurally receive only one entrant, or none.
 * These are computed here ("live slot" propagation) and marked `isBye: true`; they are never
 * played. A losers bye fixture does NOT have its entrant at generation time: when its lone
 * entrant arrives later (via loserTo/winnerTo) it must be forwarded immediately to the bye
 * fixture's own `winnerTo` slot — see `advanceFixtures`. A bye fixture that receives nobody
 * simply stays empty forever. Every non-bye fixture is guaranteed to receive two entrants.
 */
export function generateDoubleElimination(
  seeded: EntrantId[],
  opts: DoubleEliminationOptions = {},
): FixtureSpec[] {
  assertEntrants(seeded, 2, "Double elimination");
  const n = seeded.length;
  const size = nextPowerOfTwo(n);
  const k = Math.log2(size);
  const lRounds = 2 * (k - 1);
  const order = seedOrder(size);
  const wKey = (r: number, m: number) => `W-R${r}-M${m}`;
  const lKey = (r: number, m: number) => `L-R${r}-M${m}`;
  const lCount = (r: number) => size / 2 ** (Math.ceil(r / 2) + 1);

  const winners: FixtureSpec[] = [];
  const losers: FixtureSpec[] = [];
  const byKey = new Map<string, FixtureSpec>();

  for (let r = 1; r <= k; r++) {
    const count = size / 2 ** r;
    const label = r === k ? "Winners Final" : r === k - 1 ? "Winners Semifinal" : `Winners Round ${r}`;
    for (let m = 1; m <= count; m++) {
      const f = blank(wKey(r, m), "winners", r, m, label);
      const nx = nextSlot(m);
      f.winnerTo = r < k ? { key: wKey(r + 1, nx.match), slot: nx.slot } : { key: "GF-1", slot: 1 };
      if (k === 1) f.loserTo = { key: "GF-1", slot: 2 };
      else if (r === 1) f.loserTo = { key: lKey(1, nx.match), slot: nx.slot };
      else f.loserTo = { key: lKey(2 * r - 2, dropMatch(r, m, count)), slot: 1 };
      winners.push(f);
      byKey.set(f.key, f);
    }
  }

  for (let r = 1; r <= lRounds; r++) {
    const count = lCount(r);
    const label = r === lRounds ? "Losers Final" : `Losers Round ${r}`;
    for (let m = 1; m <= count; m++) {
      const f = blank(lKey(r, m), "losers", r, m, label);
      if (r === lRounds) {
        f.winnerTo = { key: "GF-1", slot: 2 };
      } else if (r % 2 === 1) {
        // odd round → same match number of the following drop round, slot 2
        f.winnerTo = { key: lKey(r + 1, m), slot: 2 };
      } else {
        const nx = nextSlot(m);
        f.winnerTo = { key: lKey(r + 1, nx.match), slot: nx.slot };
      }
      losers.push(f);
      byKey.set(f.key, f);
    }
  }

  const gf1 = blank("GF-1", "final", 1, 1, "Grand Final");
  byKey.set(gf1.key, gf1);
  const finals: FixtureSpec[] = [gf1];
  if (opts.grandFinalReset) {
    const gf2 = blank("GF-2", "final", 2, 1, "Grand Final Reset");
    gf2.ifNecessary = true;
    gf1.winnerTo = { key: "GF-2", slot: 1 };
    gf1.loserTo = { key: "GF-2", slot: 2 };
    byKey.set(gf2.key, gf2);
    finals.push(gf2);
  }

  // Winners round 1 seeding.
  for (let m = 1; m <= size / 2; m++) {
    const f = byKey.get(wKey(1, m)) as FixtureSpec;
    const s1 = order[2 * (m - 1)];
    const s2 = order[2 * (m - 1) + 1];
    f.entrant1 = s1 <= n ? seeded[s1 - 1] : null;
    f.entrant2 = s2 <= n ? seeded[s2 - 1] : null;
  }

  // Live-slot propagation: a slot is "live" when an entrant will eventually arrive in it.
  // A fixture with 2 live slots is a real match (produces a winner and a loser); with 1 it
  // only passes its entrant on (bye); with 0 it is dead. Fixtures are visited in dependency
  // order: all winners rounds, then losers rounds.
  const live = new Map<string, [boolean, boolean]>();
  for (const f of byKey.values()) live.set(f.key, [false, false]);
  const markLive = (ref: SlotRef | null) => {
    if (ref) (live.get(ref.key) as [boolean, boolean])[ref.slot - 1] = true;
  };
  for (const f of [...winners, ...losers]) {
    const slots = live.get(f.key) as [boolean, boolean];
    if (f.bracket === "winners" && f.round === 1) {
      slots[0] = f.entrant1 !== null;
      slots[1] = f.entrant2 !== null;
    }
    const count = (slots[0] ? 1 : 0) + (slots[1] ? 1 : 0);
    if (count < 2) {
      f.isBye = true;
      f.loserTo = null; // never produces a loser
    }
    if (count >= 1) markLive(f.winnerTo);
    if (count === 2) markLive(f.loserTo);
    if (f.isBye && f.bracket === "winners") {
      // Seeding bye: the lone entrant is known now, place it in round 2 right away.
      const lone = f.entrant1 ?? f.entrant2;
      if (lone !== null && f.winnerTo) {
        setSlot(byKey.get(f.winnerTo.key) as FixtureSpec, f.winnerTo.slot, lone);
      }
    }
  }

  return [...winners, ...losers, ...finals];
}

/**
 * Pure simulation of "record a result": returns a new fixture array where the winner of
 * `key` has been moved to its `winnerTo` slot and the loser to its `loserTo` slot.
 * This is the reference for what the database does when a bracket match is completed.
 *
 *  - Arriving in an `isBye` fixture: the entrant is written into that slot (for display) and
 *    immediately forwarded to the bye fixture's `winnerTo` slot, recursively.
 *  - Grand final: when the `winnerTo` destination is an `ifNecessary` fixture (GF-2) and the
 *    slot-1 entrant won, nothing is propagated at all — the reset match stays empty and is
 *    cancelled. Only when slot 2 (the losers-bracket champion) wins is GF-2 populated
 *    (winner → slot 1, loser → slot 2).
 *  - Throws if the fixture is unknown, is a bye, or does not have both entrants yet.
 */
export function advanceFixtures(fixtures: FixtureSpec[], key: string, winnerSlot: 1 | 2): FixtureSpec[] {
  const next = fixtures.map((f) => ({ ...f }));
  const byKey = new Map(next.map((f) => [f.key, f]));
  const played = byKey.get(key);
  if (!played) throw new Error(`advanceFixtures: unknown fixture "${key}"`);
  if (played.isBye) throw new Error(`advanceFixtures: "${key}" is a bye and cannot be played`);
  if (played.entrant1 === null || played.entrant2 === null) {
    throw new Error(`advanceFixtures: "${key}" does not have two entrants yet`);
  }
  const winner = winnerSlot === 1 ? played.entrant1 : played.entrant2;
  const loser = winnerSlot === 1 ? played.entrant2 : played.entrant1;

  const place = (ref: SlotRef | null, entrant: EntrantId): void => {
    if (!ref) return;
    const dest = byKey.get(ref.key);
    if (!dest) throw new Error(`advanceFixtures: "${key}" points to unknown fixture "${ref.key}"`);
    setSlot(dest, ref.slot, entrant);
    if (dest.isBye) place(dest.winnerTo, entrant);
  };

  const winnerDest = played.winnerTo ? byKey.get(played.winnerTo.key) : undefined;
  if (winnerDest?.ifNecessary && winnerSlot === 1) return next;

  place(played.winnerTo, winner);
  place(played.loserTo, loser);
  return next;
}
