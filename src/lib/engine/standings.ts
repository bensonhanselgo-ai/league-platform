import type { EntrantId, MatchResult, StandingRow, StandingsRules, Tiebreaker } from "./types";

type Outcome = "W" | "L" | "D";

interface Tally {
  played: number;
  wins: number;
  losses: number;
  draws: number;
  forfeits: number;
  leaguePoints: number;
  scoreFor: number;
  scoreAgainst: number;
  secondaryFor: number;
  secondaryAgainst: number;
  form: Outcome[];
}

function emptyTally(): Tally {
  return {
    played: 0,
    wins: 0,
    losses: 0,
    draws: 0,
    forfeits: 0,
    leaguePoints: 0,
    scoreFor: 0,
    scoreAgainst: 0,
    secondaryFor: 0,
    secondaryAgainst: 0,
    form: [],
  };
}

/** Outcome for entrant1 / entrant2. A forfeit always overrides `winner`. */
function outcomes(m: MatchResult): { o1: Outcome; o2: Outcome; forfeit1: boolean; forfeit2: boolean } {
  if (m.forfeitBy === m.entrant1) return { o1: "L", o2: "W", forfeit1: true, forfeit2: false };
  if (m.forfeitBy === m.entrant2) return { o1: "W", o2: "L", forfeit1: false, forfeit2: true };
  if (m.winner === m.entrant1) return { o1: "W", o2: "L", forfeit1: false, forfeit2: false };
  if (m.winner === m.entrant2) return { o1: "L", o2: "W", forfeit1: false, forfeit2: false };
  return { o1: "D", o2: "D", forfeit1: false, forfeit2: false };
}

/** Tallies for `ids` using only results where BOTH entrants are in `ids`. */
function tallyResults(ids: EntrantId[], results: MatchResult[], rules: StandingsRules): Map<EntrantId, Tally> {
  const table = new Map<EntrantId, Tally>();
  for (const id of ids) if (!table.has(id)) table.set(id, emptyTally());
  for (const m of results) {
    const t1 = table.get(m.entrant1);
    const t2 = table.get(m.entrant2);
    if (!t1 || !t2 || m.entrant1 === m.entrant2) continue;
    const { o1, o2, forfeit1, forfeit2 } = outcomes(m);
    const apply = (t: Tally, o: Outcome, forfeited: boolean, sf: number, sa: number, pf: number, pa: number) => {
      t.played += 1;
      t.scoreFor += sf;
      t.scoreAgainst += sa;
      t.secondaryFor += pf;
      t.secondaryAgainst += pa;
      t.form.push(o);
      if (o === "W") {
        t.wins += 1;
        t.leaguePoints += rules.pointsWin;
      } else if (o === "D") {
        t.draws += 1;
        t.leaguePoints += rules.pointsDraw;
      } else {
        t.losses += 1;
        if (forfeited) {
          t.forfeits += 1;
          t.leaguePoints += rules.pointsForfeit ?? rules.pointsLoss;
        } else {
          t.leaguePoints += rules.pointsLoss;
        }
      }
    };
    const p1 = m.points1 ?? 0;
    const p2 = m.points2 ?? 0;
    apply(t1, o1, forfeit1, m.score1, m.score2, p1, p2);
    apply(t2, o2, forfeit2, m.score2, m.score1, p2, p1);
  }
  return table;
}

function ratio(f: number, a: number): number {
  if (a === 0) return f > 0 ? Infinity : 0;
  return f / a;
}

function winPct(t: Tally): number {
  return t.played === 0 ? 0 : (t.wins + t.draws * 0.5) / t.played;
}

/** Sort key for a tiebreaker; larger is always better (fewest_forfeits is negated). */
function metric(tb: Exclude<Tiebreaker, "head_to_head">, t: Tally): number {
  switch (tb) {
    case "league_points":
      return t.leaguePoints;
    case "wins":
      return t.wins;
    case "win_pct":
      return winPct(t);
    case "score_diff":
      return t.scoreFor - t.scoreAgainst;
    case "score_for":
      return t.scoreFor;
    case "score_ratio":
      return ratio(t.scoreFor, t.scoreAgainst);
    case "secondary_diff":
      return t.secondaryFor - t.secondaryAgainst;
    case "secondary_ratio":
      return ratio(t.secondaryFor, t.secondaryAgainst);
    case "fewest_forfeits":
      return -t.forfeits;
  }
}

/** Safe for ±Infinity (a - b would give NaN). Descending. */
function cmpDesc(a: number, b: number): number {
  return a > b ? -1 : a < b ? 1 : 0;
}

/**
 * Splits `ids` into buckets of equal key, best bucket first. Order inside a bucket keeps the
 * order of `ids` (stable), which is how input order survives as the final fallback.
 */
function bucketize(ids: EntrantId[], keyOf: (id: EntrantId) => number[]): EntrantId[][] {
  const keyed = ids.map((id, index) => ({ id, index, key: keyOf(id) }));
  const cmp = (a: number[], b: number[]) => {
    for (let i = 0; i < a.length; i++) {
      const c = cmpDesc(a[i], b[i]);
      if (c !== 0) return c;
    }
    return 0;
  };
  keyed.sort((a, b) => cmp(a.key, b.key) || a.index - b.index);
  const buckets: EntrantId[][] = [];
  let prev: number[] | null = null;
  for (const k of keyed) {
    if (prev !== null && cmp(prev, k.key) === 0) buckets[buckets.length - 1].push(k.id);
    else buckets.push([k.id]);
    prev = k.key;
  }
  return buckets;
}

/**
 * Standings table.
 *
 * Ordering is a recursive grouping: the tied set is split by tiebreaker i, and each still
 * tied sub-set continues with tiebreaker i+1. `head_to_head` builds a mini-table (league
 * points, then wins) from only the matches among the tied entrants. When the mini-table
 * splits the set only partially, head-to-head is re-applied to each smaller sub-set (a new
 * mini-table among just those entrants) before moving on to the next tiebreaker; when it
 * does not split the set at all (e.g. a 3-way circle) the next tiebreaker decides.
 *
 * Results that reference an entrant not in `entrants` are ignored. A forfeit is a loss for
 * the forfeiter (and a win for the opponent) whatever `winner` says.
 */
export function computeStandings(
  entrants: EntrantId[],
  results: MatchResult[],
  rules: StandingsRules,
): StandingRow[] {
  const ids = [...new Set(entrants)];
  const table = tallyResults(ids, results, rules);
  const tallyOf = (id: EntrantId) => table.get(id) as Tally;

  const order = (group: EntrantId[], tbIndex: number): EntrantId[] => {
    if (group.length <= 1 || tbIndex >= rules.tiebreakers.length) return group;
    const tb = rules.tiebreakers[tbIndex];
    if (tb === "head_to_head") {
      const mini = tallyResults(group, results, rules);
      const buckets = bucketize(group, (id) => {
        const t = mini.get(id) as Tally;
        return [t.leaguePoints, t.wins];
      });
      if (buckets.length === 1) return order(group, tbIndex + 1);
      // Partial split: each sub-set is strictly smaller, so re-running head-to-head terminates.
      return buckets.flatMap((b) => order(b, tbIndex));
    }
    const buckets = bucketize(group, (id) => [metric(tb, tallyOf(id))]);
    return buckets.flatMap((b) => order(b, tbIndex + 1));
  };

  return order(ids, 0).map((id, i) => {
    const t = tallyOf(id);
    return {
      entrantId: id,
      rank: i + 1,
      played: t.played,
      wins: t.wins,
      losses: t.losses,
      draws: t.draws,
      forfeits: t.forfeits,
      leaguePoints: t.leaguePoints,
      winPct: winPct(t),
      scoreFor: t.scoreFor,
      scoreAgainst: t.scoreAgainst,
      scoreDiff: t.scoreFor - t.scoreAgainst,
      secondaryFor: t.secondaryFor,
      secondaryAgainst: t.secondaryAgainst,
      secondaryDiff: t.secondaryFor - t.secondaryAgainst,
      form: t.form.slice(-5),
    };
  });
}

/** Default standings rules per sport key. */
export const DEFAULT_RULES: Record<string, StandingsRules> = {
  basketball: {
    pointsWin: 2,
    pointsDraw: 0,
    pointsLoss: 1,
    pointsForfeit: 0,
    tiebreakers: ["league_points", "head_to_head", "score_diff", "score_for"],
  },
  // score = sets, secondary = rally points
  volleyball: {
    pointsWin: 1,
    pointsDraw: 0,
    pointsLoss: 0,
    tiebreakers: ["wins", "head_to_head", "score_ratio", "secondary_ratio"],
  },
  badminton: {
    pointsWin: 1,
    pointsDraw: 0,
    pointsLoss: 0,
    tiebreakers: ["wins", "head_to_head", "score_diff", "secondary_diff"],
  },
  pickleball: {
    pointsWin: 1,
    pointsDraw: 0,
    pointsLoss: 0,
    tiebreakers: ["wins", "head_to_head", "score_diff", "secondary_diff"],
  },
  custom: {
    pointsWin: 3,
    pointsDraw: 1,
    pointsLoss: 0,
    tiebreakers: ["league_points", "head_to_head", "score_diff", "score_for"],
  },
};

/**
 * Playoff seed order from finished groups: all group winners first, then all runners-up, …
 * Within one finishing position, entrants are ordered across groups by leaguePoints,
 * winPct, scoreDiff (all descending), then by group order. Feeding this into the standard
 * bracket seeding keeps same-group entrants apart in the early rounds where possible.
 * Groups with fewer than `perGroup` rows simply contribute fewer entrants.
 */
export function qualifiersFromGroups(
  groupStandings: Record<string, StandingRow[]>,
  perGroup: number,
): EntrantId[] {
  const seeds: EntrantId[] = [];
  const groups = Object.keys(groupStandings).map((label) =>
    [...groupStandings[label]].sort((a, b) => a.rank - b.rank),
  );
  for (let pos = 0; pos < perGroup; pos++) {
    const tier = groups
      .map((rows, groupIndex) => ({ row: rows[pos] as StandingRow | undefined, groupIndex }))
      .filter((x): x is { row: StandingRow; groupIndex: number } => x.row !== undefined);
    tier.sort(
      (a, b) =>
        cmpDesc(a.row.leaguePoints, b.row.leaguePoints) ||
        cmpDesc(a.row.winPct, b.row.winPct) ||
        cmpDesc(a.row.scoreDiff, b.row.scoreDiff) ||
        a.groupIndex - b.groupIndex,
    );
    seeds.push(...tier.map((x) => x.row.entrantId));
  }
  return seeds;
}
