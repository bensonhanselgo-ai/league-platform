/**
 * Bracket progression in the database (place/advance/retract) for single and double elimination
 * with non-power-of-two fields, grand-final reset and official corrections.
 */
import { beforeAll, describe, expect, it } from "vitest";
import { makeUser, must, uniq, type DB } from "./helpers";
import { generateFixtures } from "@/lib/services/fixtures";
import { correctResult, recordForfeit } from "@/lib/services/scoring";

let owner: Awaited<ReturnType<typeof makeUser>>;
let db: DB;

async function setupCompetition(format: "single_elimination" | "double_elimination", n: number, rules: Record<string, string | number | boolean> = {}) {
  const leagueId = must(
    await db.rpc("create_league", {
      p: {
        name: uniq(`Bracket ${format} ${n}`),
        category_key: "semi_commercial",
        category_label: "Semi-commercial",
        business_model: "sponsored",
        sponsorship_enabled: true,
        publish: true,
        settings: { requireWaiverBeforePlay: false },
        sports: [{ sport_key: "pickleball", name: "Pickleball", competitions: [{ name: "Open", entrant_type: "singles", format, rules }] }],
      },
    }),
  ) as string;
  const comp = must(await db.from("competitions").select("id").eq("league_id", leagueId).single());
  const rows = Array.from({ length: n }, (_, i) => ({ competition_id: comp.id, league_id: leagueId, organization_id: leagueId, name: `Seed ${i + 1}`, seed: i + 1, status: "approved" as const }));
  must(await db.from("entrants").insert(rows));
  const r = await generateFixtures(db, comp.id);
  if (!r.ok) throw new Error(r.error);
  return comp.id;
}

const playable = (m: { status: string; entrant1_id: string | null; entrant2_id: string | null }) =>
  m.status === "scheduled" && m.entrant1_id && m.entrant2_id;

/** Plays the bracket to completion; the lower seed number wins unless `upset(match)` says otherwise. */
async function playOut(compId: string, upset: (key: string) => boolean = () => false) {
  const losses = new Map<string, number>();
  for (let guard = 0; guard < 100; guard++) {
    const matches = must(await db.from("matches").select("*, e1:entrants!matches_entrant1_id_fkey(seed), e2:entrants!matches_entrant2_id_fkey(seed)").eq("competition_id", compId).order("round"));
    const next = matches.find(playable);
    if (!next) return { matches, losses };
    const s1 = (next.e1 as { seed: number }).seed, s2 = (next.e2 as { seed: number }).seed;
    let winnerSide: 1 | 2 = s1 < s2 ? 1 : 2;
    if (upset(next.key)) winnerSide = winnerSide === 1 ? 2 : 1;
    const loser = winnerSide === 1 ? next.entrant2_id! : next.entrant1_id!;
    losses.set(loser, (losses.get(loser) ?? 0) + 1);
    const r = await recordForfeit(db, next.id, winnerSide === 1 ? 2 : 1, "simulated");
    if (!r.ok) throw new Error(`${next.key}: ${r.error}`);
  }
  throw new Error("bracket did not terminate");
}

beforeAll(async () => {
  owner = await makeUser("Bracket Owner");
  db = owner.client;
});

describe("single elimination", () => {
  it.each([2, 3, 5, 6, 7, 9])("%i entrants: byes forward, one champion", async (n) => {
    const compId = await setupCompetition("single_elimination", n, { thirdPlaceMatch: n >= 4 });
    const { matches } = await playOut(compId);
    const final = matches.find((m) => m.label === "Final")!;
    expect(final.status).toBe("forfeit");
    expect((final as unknown as { e1: { seed: number } }).e1.seed === 1 || (final as unknown as { e2: { seed: number } }).e2.seed === 1).toBe(true);
    expect(final.winner_entrant_id).toBeTruthy();
    expect(matches.filter((m) => m.status === "scheduled")).toHaveLength(0);
    const comp = must(await db.from("competitions").select("status").eq("id", compId).single());
    expect(comp.status).toBe("completed");
  });
});

describe("double elimination", () => {
  it.each([3, 5, 6, 8])("%i entrants without upsets: champion unbeaten, reset cancelled", async (n) => {
    const compId = await setupCompetition("double_elimination", n, { grandFinalReset: true });
    const { matches, losses } = await playOut(compId);
    const gf1 = matches.find((m) => m.key === "GF-1")!;
    const gf2 = matches.find((m) => m.key === "GF-2")!;
    expect(gf2.status).toBe("cancelled");
    const champ = gf1.winner_entrant_id!;
    expect(losses.get(champ) ?? 0).toBe(0);
    // everyone else is eliminated with exactly two losses
    const entrants = new Set(matches.flatMap((m) => [m.entrant1_id, m.entrant2_id]).filter(Boolean));
    for (const e of entrants) if (e !== champ) expect(losses.get(e as string)).toBe(2);
    expect(matches.filter((m) => m.status !== "bye" && m.status !== "cancelled").length).toBe(2 * n - 2);
  });

  it("losers-bracket champion forces the reset match", async () => {
    const compId = await setupCompetition("double_elimination", 5, { grandFinalReset: true });
    const { matches, losses } = await playOut(compId, (key) => key === "GF-1");
    const gf2 = matches.find((m) => m.key === "GF-2")!;
    expect(gf2.status).toBe("forfeit");
    const champ = gf2.winner_entrant_id!;
    expect(losses.get(champ)).toBe(1);
  });
});

describe("official corrections and progression", () => {
  it("rolls back and re-applies advancement, refusing when the next match was played", async () => {
    const compId = await setupCompetition("single_elimination", 4);
    const ms = must(await db.from("matches").select("*").eq("competition_id", compId).order("round").order("match_number"));
    const semi1 = ms.find((m) => m.round === 1 && m.match_number === 1)!;
    const final = ms.find((m) => m.label === "Final")!;
    // semi 1: entrant1 wins
    must(await recordForfeit(db, semi1.id, 2, "x").then((r) => ({ data: r, error: r.ok ? null : { message: r.error } })));
    let f = must(await db.from("matches").select("entrant1_id").eq("id", final.id).single());
    expect(f.entrant1_id).toBe(semi1.entrant1_id);
    // correct: entrant2 actually won → the final slot is swapped
    const c = await correctResult(db, semi1.id, { score1: 0, score2: 11, points1: null, points2: null, reason: "Wrong side recorded" });
    expect(c.ok).toBe(true);
    f = must(await db.from("matches").select("entrant1_id").eq("id", final.id).single());
    expect(f.entrant1_id).toBe(semi1.entrant2_id);
    // play semi 2 and the final, then a correction of semi 1 must be refused
    const semi2 = ms.find((m) => m.round === 1 && m.match_number === 2)!;
    await recordForfeit(db, semi2.id, 2, "x");
    const fr = await recordForfeit(db, final.id, 2, "x");
    expect(fr.ok).toBe(true);
    const refused = await correctResult(db, semi1.id, { score1: 11, score2: 0, points1: null, points2: null, reason: "again" });
    expect(refused.ok).toBe(false);
    if (!refused.ok) expect(refused.error).toMatch(/already been played/);
    // knockout draws are rejected
    const draw = await correctResult(db, final.id, { score1: 5, score2: 5, points1: null, points2: null, reason: "draw?" });
    expect(draw.ok).toBe(false);
  });
});
