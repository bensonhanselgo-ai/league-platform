import { describe, expect, it } from "vitest";
import { computeStandings, DEFAULT_RULES, qualifiersFromGroups } from "./standings";
import type { MatchResult, StandingRow, StandingsRules } from "./types";

let seq = 0;
/** win/loss/draw decided by score unless overridden */
function res(e1: string, e2: string, s1: number, s2: number, extra: Partial<MatchResult> = {}): MatchResult {
  seq += 1;
  return {
    id: `m${seq}`,
    entrant1: e1,
    entrant2: e2,
    score1: s1,
    score2: s2,
    winner: s1 > s2 ? e1 : s2 > s1 ? e2 : null,
    ...extra,
  };
}
const order = (rows: StandingRow[]) => rows.map((r) => r.entrantId);
const row = (rows: StandingRow[], id: string) => rows.find((r) => r.entrantId === id) as StandingRow;
const custom = DEFAULT_RULES.custom;
const basketball = DEFAULT_RULES.basketball;

describe("DEFAULT_RULES", () => {
  it("has the documented presets", () => {
    expect(DEFAULT_RULES.basketball).toEqual({
      pointsWin: 2, pointsDraw: 0, pointsLoss: 1, pointsForfeit: 0,
      tiebreakers: ["league_points", "head_to_head", "score_diff", "score_for"],
    });
    expect(DEFAULT_RULES.volleyball).toEqual({
      pointsWin: 1, pointsDraw: 0, pointsLoss: 0,
      tiebreakers: ["wins", "head_to_head", "score_ratio", "secondary_ratio"],
    });
    expect(DEFAULT_RULES.badminton).toEqual({
      pointsWin: 1, pointsDraw: 0, pointsLoss: 0,
      tiebreakers: ["wins", "head_to_head", "score_diff", "secondary_diff"],
    });
    expect(DEFAULT_RULES.pickleball).toEqual(DEFAULT_RULES.badminton);
    expect(DEFAULT_RULES.custom).toEqual({
      pointsWin: 3, pointsDraw: 1, pointsLoss: 0,
      tiebreakers: ["league_points", "head_to_head", "score_diff", "score_for"],
    });
  });
});

describe("computeStandings", () => {
  it("returns all entrants with zero games in input order", () => {
    const rows = computeStandings(["C", "A", "B"], [], custom);
    expect(order(rows)).toEqual(["C", "A", "B"]);
    expect(rows.map((r) => r.rank)).toEqual([1, 2, 3]);
    expect(rows[0]).toEqual({
      entrantId: "C", rank: 1, played: 0, wins: 0, losses: 0, draws: 0, forfeits: 0, leaguePoints: 0,
      winPct: 0, scoreFor: 0, scoreAgainst: 0, scoreDiff: 0, secondaryFor: 0, secondaryAgainst: 0,
      secondaryDiff: 0, form: [],
    });
    expect(computeStandings([], [], custom)).toEqual([]);
  });

  it("tallies wins, losses, draws, scores and secondary points", () => {
    const results = [
      res("A", "B", 3, 1, { points1: 95, points2: 80 }),
      res("B", "C", 2, 2),
      res("C", "A", 0, 1, { points1: 10 }),
    ];
    const rows = computeStandings(["A", "B", "C", "D"], results, custom);
    // B and C: 1 point each, drew each other → score diff (-1 beats -2) puts C ahead
    expect(order(rows)).toEqual(["A", "C", "B", "D"]);
    expect(row(rows, "A")).toMatchObject({
      played: 2, wins: 2, losses: 0, draws: 0, leaguePoints: 6, winPct: 1,
      scoreFor: 4, scoreAgainst: 1, scoreDiff: 3, secondaryFor: 95, secondaryAgainst: 90, secondaryDiff: 5,
      form: ["W", "W"],
    });
    expect(row(rows, "B")).toMatchObject({
      played: 2, wins: 0, losses: 1, draws: 1, leaguePoints: 1, winPct: 0.25,
      scoreFor: 3, scoreAgainst: 5, scoreDiff: -2, secondaryFor: 80, secondaryAgainst: 95, form: ["L", "D"],
    });
    expect(row(rows, "C")).toMatchObject({ played: 2, draws: 1, losses: 1, leaguePoints: 1, scoreDiff: -1, form: ["D", "L"] });
    expect(row(rows, "D")).toMatchObject({ rank: 4, played: 0, winPct: 0 });
  });

  it("forfeit: loss for the forfeiter with pointsForfeit, win for the opponent", () => {
    const results = [
      res("A", "B", 20, 0, { forfeitBy: "B" }),
      res("B", "C", 50, 60), // normal loss: 1 point in basketball
      // forfeit overrides a contradictory `winner`
      res("C", "A", 0, 0, { winner: "C", forfeitBy: "C" }),
    ];
    const rows = computeStandings(["A", "B", "C"], results, basketball);
    expect(row(rows, "A")).toMatchObject({ wins: 2, losses: 0, forfeits: 0, leaguePoints: 4 });
    expect(row(rows, "B")).toMatchObject({ wins: 0, losses: 2, forfeits: 1, leaguePoints: 1, form: ["L", "L"] });
    expect(row(rows, "C")).toMatchObject({ wins: 1, losses: 1, forfeits: 1, leaguePoints: 2, form: ["W", "L"] });
  });

  it("forfeit points default to pointsLoss", () => {
    const rules: StandingsRules = { pointsWin: 2, pointsDraw: 0, pointsLoss: 1, tiebreakers: ["league_points"] };
    const rows = computeStandings(["A", "B"], [res("A", "B", 20, 0, { forfeitBy: "B" })], rules);
    expect(row(rows, "B")).toMatchObject({ forfeits: 1, losses: 1, leaguePoints: 1 });
  });

  it("fewest_forfeits tiebreaker", () => {
    const rules: StandingsRules = { pointsWin: 1, pointsDraw: 0, pointsLoss: 0, tiebreakers: ["wins", "fewest_forfeits"] };
    const results = [res("A", "C", 0, 1, { forfeitBy: "A" }), res("B", "C", 0, 1), res("A", "D", 1, 0), res("B", "D", 1, 0)];
    const rows = computeStandings(["A", "B", "C", "D"], results, rules);
    expect(order(rows).slice(0, 3)).toEqual(["C", "B", "A"]);
  });

  it("form keeps only the last 5 results in results order", () => {
    const results = [
      res("A", "B", 1, 0), res("A", "B", 0, 1), res("A", "B", 1, 1), res("A", "B", 1, 0),
      res("B", "A", 1, 0), res("A", "B", 2, 0), res("A", "B", 0, 3),
    ];
    const rows = computeStandings(["A", "B"], results, custom);
    expect(row(rows, "A").form).toEqual(["D", "W", "L", "W", "L"]);
    expect(row(rows, "B").form).toEqual(["D", "L", "W", "L", "W"]);
  });

  it("ignores results involving entrants outside the list", () => {
    const rows = computeStandings(["A", "B"], [res("A", "X", 5, 0), res("A", "B", 1, 0)], custom);
    expect(row(rows, "A")).toMatchObject({ played: 1, scoreFor: 1 });
  });

  it("2-way tie is decided by head-to-head before score difference", () => {
    // A and B both 2-1. B has the far better score diff but A beat B.
    const results = [
      res("A", "B", 70, 69),
      res("A", "C", 60, 50),
      res("D", "A", 80, 60),
      res("B", "C", 90, 50),
      res("B", "D", 90, 50),
      res("C", "D", 70, 60),
    ];
    const rows = computeStandings(["B", "A", "C", "D"], results, basketball);
    expect(row(rows, "A").leaguePoints).toBe(row(rows, "B").leaguePoints);
    expect(row(rows, "B").scoreDiff).toBeGreaterThan(row(rows, "A").scoreDiff);
    expect(order(rows)).toEqual(["A", "B", "C", "D"]);
    expect(rows.map((r) => r.rank)).toEqual([1, 2, 3, 4]);
    // without head_to_head, score difference puts B first
    const noH2h: StandingsRules = { ...basketball, tiebreakers: ["league_points", "score_diff"] };
    expect(order(computeStandings(["B", "A", "C", "D"], results, noH2h)).slice(0, 2)).toEqual(["B", "A"]);
  });

  it("3-way circular tie falls through to the next tiebreaker (overall score diff)", () => {
    // A>B, B>C, C>A; all beat D. Mini-table is 1-1 each.
    const results = [
      res("A", "B", 60, 50), // A +10
      res("B", "C", 70, 50), // B +20
      res("C", "A", 55, 50), // C +5
      res("A", "D", 60, 59),
      res("B", "D", 60, 59),
      res("C", "D", 90, 59),
    ];
    const rows = computeStandings(["A", "B", "C", "D"], results, basketball);
    // overall diffs: A +10-5+1 = 6, B -10+20+1 = 11, C -20+5+31 = 16
    expect(rows.slice(0, 3).map((r) => r.scoreDiff)).toEqual([16, 11, 6]);
    expect(order(rows)).toEqual(["C", "B", "A", "D"]);
  });

  it("3-way tie split partially by head-to-head re-applies head-to-head to the remaining pair", () => {
    // A, B, C all finish 3-2 (5 entrants... using 6 with double games). Mini-table among {A,B,C}:
    // A beat B and C (2-0); B and C split nothing else → B v C decided by their own game: C beat B.
    // B has a much better overall score diff than C, so only a re-applied h2h puts C ahead.
    const results = [
      res("A", "B", 10, 9),
      res("A", "C", 10, 9),
      res("C", "B", 10, 9),
      // outsiders D, E: make all three finish with 3 wins
      res("D", "A", 10, 0),
      res("E", "A", 10, 0),
      res("A", "F", 10, 9),
      res("B", "D", 50, 0),
      res("B", "E", 50, 0),
      res("B", "F", 50, 0),
      res("C", "D", 10, 9),
      res("C", "E", 10, 9),
      res("F", "C", 10, 9),
    ];
    const rules: StandingsRules = { pointsWin: 1, pointsDraw: 0, pointsLoss: 0, tiebreakers: ["wins", "head_to_head", "score_diff"] };
    const rows = computeStandings(["B", "C", "A", "D", "E", "F"], results, rules);
    expect(["A", "B", "C"].map((e) => row(rows, e).wins)).toEqual([3, 3, 3]);
    expect(row(rows, "B").scoreDiff).toBeGreaterThan(row(rows, "C").scoreDiff);
    expect(order(rows).slice(0, 3)).toEqual(["A", "C", "B"]);
  });

  it("partial split where the best is separated and the rest circle back to later tiebreakers", () => {
    // 4-way tie on wins. Mini-table: A 3-0; B, C, D each 1-2 in a circle (B>C, C>D, D>B).
    // Sub-group {B,C,D}: h2h among them is 1-1 each → score_diff decides.
    const results = [
      res("A", "B", 2, 0), res("A", "C", 2, 0), res("A", "D", 2, 0),
      res("B", "C", 2, 1), res("C", "D", 2, 0), res("D", "B", 2, 1),
      // A loses twice to outsiders so everybody has 3 wins... give B, C, D two wins over outsiders
      res("X", "A", 2, 0), res("Y", "A", 2, 0),
      res("B", "X", 2, 0), res("B", "Y", 2, 0),
      res("C", "X", 2, 0), res("C", "Y", 2, 0),
      res("D", "X", 2, 0), res("D", "Y", 2, 0),
    ];
    const rules: StandingsRules = { pointsWin: 1, pointsDraw: 0, pointsLoss: 0, tiebreakers: ["wins", "head_to_head", "score_diff"] };
    const rows = computeStandings(["D", "C", "B", "A", "X", "Y"], results, rules);
    expect(["A", "B", "C", "D"].map((e) => row(rows, e).wins)).toEqual([3, 3, 3, 3]);
    // diffs: B: -2+1-1+4 = 2, C: -2-1+2+4 = 3, D: -2-2+1+4 = 1
    expect(order(rows).slice(0, 4)).toEqual(["A", "C", "B", "D"]);
  });

  it("head-to-head mini-table uses league points, then wins", () => {
    // custom rules: A drew B twice → h2h equal → falls to score_diff
    const results = [res("A", "B", 1, 1), res("B", "A", 2, 2), res("A", "C", 1, 0), res("B", "C", 5, 0)];
    const rows = computeStandings(["A", "B", "C"], results, custom);
    expect(order(rows)).toEqual(["B", "A", "C"]);
    // double round robin split 1-1 between A and B → next tiebreaker
    const split = [res("A", "B", 1, 0), res("B", "A", 1, 0), res("A", "C", 3, 0), res("B", "C", 1, 0)];
    expect(order(computeStandings(["B", "A", "C"], split, custom))).toEqual(["A", "B", "C"]);
  });

  it("fully tied entrants keep input order and get sequential ranks", () => {
    const results = [res("A", "B", 1, 1)];
    expect(order(computeStandings(["A", "B"], results, custom))).toEqual(["A", "B"]);
    const rows = computeStandings(["B", "A"], results, custom);
    expect(order(rows)).toEqual(["B", "A"]);
    expect(rows.map((r) => r.rank)).toEqual([1, 2]);
  });

  it("win_pct counts draws as half and ranks unequal game counts", () => {
    const rules: StandingsRules = { pointsWin: 3, pointsDraw: 1, pointsLoss: 0, tiebreakers: ["win_pct"] };
    const results = [res("A", "C", 1, 0), res("B", "C", 1, 0), res("B", "D", 1, 1), res("D", "C", 1, 0)];
    const rows = computeStandings(["D", "C", "B", "A"], results, rules);
    expect(row(rows, "A").winPct).toBe(1);
    expect(row(rows, "B").winPct).toBe(0.75);
    expect(row(rows, "D").winPct).toBe(0.75);
    expect(row(rows, "C").winPct).toBe(0);
    expect(order(rows)).toEqual(["A", "D", "B", "C"]);
  });

  it("score_ratio and secondary_ratio (volleyball), Infinity when nothing conceded", () => {
    const v = DEFAULT_RULES.volleyball;
    // Circle A>B>C>A so wins and h2h are level; set ratios: A 5/3, B 4/5... 
    const results = [
      res("A", "B", 3, 0, { points1: 75, points2: 50 }),
      res("B", "C", 3, 2, { points1: 110, points2: 100 }),
      res("C", "A", 3, 2, { points1: 105, points2: 100 }),
    ];
    const rows = computeStandings(["C", "B", "A"], results, v);
    // sets: A 5-3 (1.67), C 5-5 (1.0), B 3-5 (0.6)
    expect(order(rows)).toEqual(["A", "C", "B"]);

    // equal set ratio → rally point ratio decides
    const tied = [
      res("A", "B", 3, 1, { points1: 100, points2: 80 }),
      res("B", "C", 3, 1, { points1: 100, points2: 90 }),
      res("C", "A", 3, 1, { points1: 100, points2: 95 }),
    ];
    const rows2 = computeStandings(["A", "B", "C"], tied, v);
    // ratios: A 195/180 = 1.083, B 180/190 = 0.947, C 190/195 = 0.974
    expect(order(rows2)).toEqual(["A", "C", "B"]);

    const ratioOnly: StandingsRules = { pointsWin: 1, pointsDraw: 0, pointsLoss: 0, tiebreakers: ["score_ratio"] };
    const rows3 = computeStandings(
      ["Z", "A", "B", "C", "D"],
      [res("A", "C", 3, 0), res("B", "C", 9, 1), res("B", "D", 9, 1)],
      ratioOnly,
    );
    // A: 3/0 = Infinity, B: 18/2 = 9, Z: 0/0 = 0, C: 1/12, D: 1/9
    expect(order(rows3)).toEqual(["A", "B", "D", "C", "Z"]);
  });

  it("secondary_diff breaks ties for badminton/pickleball", () => {
    const b = DEFAULT_RULES.badminton;
    const results = [
      res("A", "B", 2, 1, { points1: 60, points2: 50 }),
      res("B", "C", 2, 1, { points1: 60, points2: 55 }),
      res("C", "A", 2, 1, { points1: 63, points2: 50 }),
    ];
    const rows = computeStandings(["A", "B", "C"], results, b);
    // score diffs all 0; secondary: A +10-13 = -3, B -10+5 = -5, C -5+13 = 8
    expect(rows.map((r) => r.secondaryDiff)).toEqual([8, -3, -5]);
    expect(order(rows)).toEqual(["C", "A", "B"]);
  });

  it("score_for is the last basketball tiebreaker", () => {
    const results = [res("A", "B", 80, 70), res("B", "C", 90, 80), res("C", "A", 100, 90)];
    const rows = computeStandings(["A", "B", "C"], results, basketball);
    // all 3 pts, h2h circle, diffs all 0; score_for: C 180, A 170, B 160
    expect(order(rows)).toEqual(["C", "A", "B"]);
  });

  it("does not mutate inputs and de-duplicates entrants", () => {
    const entrants = ["A", "B", "A"];
    const results = [res("A", "B", 1, 0)];
    const snapshot = JSON.stringify(results);
    const rows = computeStandings(entrants, results, custom);
    expect(order(rows)).toEqual(["A", "B"]);
    expect(entrants).toEqual(["A", "B", "A"]);
    expect(JSON.stringify(results)).toBe(snapshot);
  });
});

describe("qualifiersFromGroups", () => {
  const mk = (id: string, rank: number, leaguePoints: number, winPct: number, scoreDiff: number): StandingRow => ({
    entrantId: id, rank, played: 3, wins: 0, losses: 0, draws: 0, forfeits: 0, leaguePoints, winPct,
    scoreFor: 0, scoreAgainst: 0, scoreDiff, secondaryFor: 0, secondaryAgainst: 0, secondaryDiff: 0, form: [],
  });

  it("orders winners first, then runners-up, each tier by points, win pct, diff", () => {
    const groups = {
      A: [mk("A1", 1, 6, 1, 10), mk("A2", 2, 4, 0.66, 3), mk("A3", 3, 0, 0, -13)],
      B: [mk("B1", 1, 6, 1, 25), mk("B2", 2, 4, 0.5, 9), mk("B3", 3, 1, 0, -9)],
      C: [mk("C1", 1, 5, 0.8, 40), mk("C2", 2, 5, 0.7, 1), mk("C3", 3, 1, 0, -2)],
    };
    expect(qualifiersFromGroups(groups, 2)).toEqual(["B1", "A1", "C1", "C2", "A2", "B2"]);
    expect(qualifiersFromGroups(groups, 1)).toEqual(["B1", "A1", "C1"]);
    expect(qualifiersFromGroups(groups, 3).slice(6)).toEqual(["C3", "B3", "A3"]);
    expect(qualifiersFromGroups(groups, 0)).toEqual([]);
  });

  it("falls back to group order on full ties, tolerates short groups and unsorted rows", () => {
    const groups = {
      A: [mk("A2", 2, 3, 0.5, 0), mk("A1", 1, 6, 1, 5)],
      B: [mk("B1", 1, 6, 1, 5)],
    };
    expect(qualifiersFromGroups(groups, 2)).toEqual(["A1", "B1", "A2"]);
  });

  it("works end-to-end with computeStandings", () => {
    const a = computeStandings(["a1", "a2"], [res("a1", "a2", 3, 0)], custom);
    const b = computeStandings(["b1", "b2"], [res("b2", "b1", 5, 0)], custom);
    expect(qualifiersFromGroups({ A: a, B: b }, 2)).toEqual(["b2", "a1", "a2", "b1"]);
  });
});
