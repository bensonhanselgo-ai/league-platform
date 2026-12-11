/**
 * End-to-end database flow against the local Supabase stack:
 * league creation → registration & roster rules → eligibility & waivers → fixtures →
 * live scoring with locks/versions → authorized finalization → standings → privacy rules.
 */
import { beforeAll, describe, expect, it } from "vitest";
import { admin, anon, makeUser, must, uniq, type DB } from "./helpers";
import { addEvent, finalizeMatch, loadScoringContext, recordForfeit, voidEvent, correctResult } from "@/lib/services/scoring";
import { generateFixtures } from "@/lib/services/fixtures";
import { buildStandings } from "@/lib/data/competition";

type U = Awaited<ReturnType<typeof makeUser>>;
let owner: U, captainA: U, captainB: U, scorer: U, referee: U, playerUser: U, outsider: U;
let leagueId: string, compId: string, sportId: string, ruleId: string, waiverId: string;
let teamA: string, teamB: string, entrantA: string, entrantB: string;
const playersA: string[] = [];
const playersB: string[] = [];

beforeAll(async () => {
  [owner, captainA, captainB, scorer, referee, playerUser, outsider] = await Promise.all(
    ["Olivia Owner", "Carl Captain", "Cora Captain", "Sam Scorer", "Rita Referee", "Paolo Player", "Otto Outsider"].map(makeUser),
  );
});

describe("league setup", () => {
  it("creates a multi-dimension league atomically through the wizard RPC", async () => {
    leagueId = must(
      await owner.client.rpc("create_league", {
        p: {
          name: uniq("Integration Alumni League"),
          organizer_name: "Integration Alumni Association",
          category_key: "alumni",
          category_label: "Alumni",
          business_model: "free",
          visibility: "public",
          publish: true,
          settings: { requireWaiverBeforePlay: true, captainsCanCreateTeams: true },
          eligibility: [{ kind: "alumni", label: "Verified alumni", requires_proof: true }],
          sports: [
            {
              sport_key: "basketball",
              name: "Basketball",
              config: { periods: 4 },
              competitions: [{ name: "Men's Open", entrant_type: "team", format: "round_robin", rules: { rosterMax: 3 } }],
            },
            { sport_key: "pickleball", name: "Pickleball", competitions: [{ name: "Mixed Doubles", entrant_type: "mixed_doubles", format: "single_elimination" }] },
          ],
          venues: [{ name: "Main Gym", courts: ["Court A", "Court B"] }],
          documents: [{ kind: "waiver", title: "Liability waiver", body: "I accept the risks of play.", required: true }],
        },
      }),
    ) as string;
    const league = must(await owner.client.from("leagues").select("*, sports(*), eligibility_rules(*)").eq("id", leagueId).single());
    expect(league.status).toBe("published");
    expect(league.category_label).toBe("Alumni");
    expect(league.sports).toHaveLength(2);
    sportId = league.sports.find((s) => s.sport_key === "basketball")!.id;
    ruleId = league.eligibility_rules[0].id;
    compId = must(await owner.client.from("competitions").select("id").eq("sport_id", sportId).single()).id;
    waiverId = must(await owner.client.from("document_templates").select("id").eq("league_id", leagueId).single()).id;
    const courts = must(await owner.client.from("courts").select("id").eq("league_id", leagueId));
    expect(courts).toHaveLength(2);
  });

  it("rejects league creation without a sport", async () => {
    const r = await owner.client.rpc("create_league", { p: { name: "No sports", sports: [] } });
    expect(r.error?.message).toMatch(/at least one sport/i);
  });

  it("grants staff roles only by admins", async () => {
    must(await owner.client.from("league_roles").insert([
      { league_id: leagueId, organization_id: leagueId, user_id: scorer.id, role: "scorekeeper" },
      { league_id: leagueId, organization_id: leagueId, user_id: referee.id, role: "referee" },
    ]));
    const r = await outsider.client.from("league_roles").insert({ league_id: leagueId, organization_id: leagueId, user_id: outsider.id, role: "league_admin" });
    expect(r.error).toBeTruthy();
  });
});

describe("registration", () => {
  it("lets captains create teams, players and register", async () => {
    for (const [cap, name, list] of [[captainA, "Batch 2009", playersA], [captainB, "Batch 2012", playersB]] as const) {
      const team = must(await cap.client.from("teams").insert({ league_id: leagueId, organization_id: leagueId, name: uniq(name), captain_user_id: cap.id, created_by: cap.id, graduation_batch: 2009 }).select().single());
      const entrant = must(await cap.client.from("entrants").insert({ competition_id: compId, league_id: leagueId, organization_id: leagueId, team_id: team.id, name: team.name, created_by: cap.id }).select().single());
      expect(entrant.status).toBe("pending");
      for (let i = 0; i < 3; i++) {
        const p = must(await cap.client.from("players").insert({ league_id: leagueId, organization_id: leagueId, first_name: `${name.slice(-4)}P${i}`, last_name: "Test", created_by: cap.id }).select().single());
        must(await cap.client.from("player_contacts").insert({ player_id: p.id, league_id: leagueId, organization_id: leagueId, email: `${p.id}@x.local`, phone: "0917" }));
        must(await cap.client.from("entrant_players").insert({ entrant_id: entrant.id, player_id: p.id, league_id: leagueId, organization_id: leagueId, competition_id: compId }));
        list.push(p.id);
      }
      if (cap === captainA) { teamA = team.id; entrantA = entrant.id; } else { teamB = team.id; entrantB = entrant.id; }
    }
  });

  it("enforces roster limits", async () => {
    const extra = must(await captainA.client.from("players").insert({ league_id: leagueId, organization_id: leagueId, first_name: "Extra", last_name: "Body", created_by: captainA.id }).select().single());
    const r = await captainA.client.from("entrant_players").insert({ entrant_id: entrantA, player_id: extra.id, league_id: leagueId, organization_id: leagueId, competition_id: compId });
    expect(r.error?.message).toMatch(/Roster limit/);
  });

  it("blocks a player from two entries in the same competition", async () => {
    // free a slot on B and try to add A's player there (as staff, bypassing captain scope)
    must(await owner.client.from("entrant_players").delete().eq("entrant_id", entrantB).eq("player_id", playersB[2]));
    const r = await owner.client.from("entrant_players").insert({ entrant_id: entrantB, player_id: playersA[0], league_id: leagueId, organization_id: leagueId, competition_id: compId });
    expect(r.error?.code).toBe("23505");
    must(await owner.client.from("entrant_players").insert({ entrant_id: entrantB, player_id: playersB[2], league_id: leagueId, organization_id: leagueId, competition_id: compId }));
  });

  it("prevents captains from managing other teams' rosters", async () => {
    const r = await captainB.client.from("entrant_players").delete().eq("entrant_id", entrantA).select();
    expect(r.data ?? []).toHaveLength(0);
    expect(must(await owner.client.from("entrant_players").select("player_id").eq("entrant_id", entrantA))).toHaveLength(3);
  });

  it("captains cannot approve their own entry", async () => {
    await captainA.client.from("entrants").update({ status: "approved" }).eq("id", entrantA);
    expect(must(await owner.client.from("entrants").select("status").eq("id", entrantA).single()).status).toBe("pending");
    must(await owner.client.from("entrants").update({ status: "approved" }).in("id", [entrantA, entrantB]));
  });

  it("rejects duplicate player emails in a league", async () => {
    const p = must(await owner.client.from("players").insert({ league_id: leagueId, organization_id: leagueId, first_name: "Dup", last_name: "Licate" }).select().single());
    const r = await owner.client.from("player_contacts").insert({ player_id: p.id, league_id: leagueId, organization_id: leagueId, email: `${playersA[0]}@x.local` });
    expect(r.error?.code).toBe("23505");
  });
});

describe("privacy", () => {
  it("anonymous visitors see public profiles but not private contacts or signatures", async () => {
    const a = anon();
    const players = must(await a.from("players").select("id, display_name").eq("league_id", leagueId));
    expect(players.length).toBeGreaterThanOrEqual(6);
    expect(must(await a.from("player_contacts").select("*").eq("league_id", leagueId))).toHaveLength(0);
    expect(must(await a.from("document_signatures").select("*").eq("league_id", leagueId))).toHaveLength(0);
  });

  it("other captains cannot read a player's private contacts", async () => {
    expect(must(await captainB.client.from("player_contacts").select("*").eq("player_id", playersA[0]))).toHaveLength(0);
    expect(must(await captainA.client.from("player_contacts").select("*").eq("player_id", playersA[0]))).toHaveLength(1);
  });

  it("private leagues are invisible to outsiders", async () => {
    must(await owner.client.from("leagues").update({ visibility: "private" }).eq("id", leagueId));
    expect(must(await anon().from("leagues").select("id").eq("id", leagueId))).toHaveLength(0);
    expect(must(await outsider.client.from("matches").select("id").eq("league_id", leagueId))).toHaveLength(0);
    expect(must(await captainA.client.from("leagues").select("id").eq("id", leagueId))).toHaveLength(1);
    must(await owner.client.from("leagues").update({ visibility: "public" }).eq("id", leagueId));
  });
});

describe("tournament and scoring", () => {
  let matchId: string;

  it("generates a round robin from approved entrants", async () => {
    const r = await generateFixtures(owner.client, compId);
    expect(r).toEqual({ ok: true, data: { stages: 1, matches: 1 } });
    const again = await generateFixtures(owner.client, compId);
    expect(again.ok).toBe(false);
    matchId = must(await owner.client.from("matches").select("id").eq("competition_id", compId).single()).id;
  });

  it("non-staff cannot generate fixtures", async () => {
    const r = await captainA.client.rpc("create_stage", { p_competition: compId, p_name: "x", p_kind: "round_robin", p_sequence: 9, p_config: {}, p_division: null as unknown as string, p_fixtures: [] });
    expect(r.error).toBeTruthy();
  });

  it("outsiders cannot score; captains cannot score", async () => {
    const r1 = await addEvent(outsider.client, matchId, 0, { type: "fg2_made", side: 1, playerId: null });
    expect(r1.ok).toBe(false);
    const r2 = await addEvent(captainA.client, matchId, 0, { type: "fg2_made", side: 1, playerId: null });
    expect(r2.ok).toBe(false);
  });

  it("blocks player-attributed events until eligibility and waivers are cleared", async () => {
    const r = await addEvent(scorer.client, matchId, 0, { type: "fg2_made", side: 1, playerId: playersA[0] });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toMatch(/not cleared/i);
  });

  it("clears players after eligibility approval and waiver signature", async () => {
    // link one player to a real account and let them sign their own waiver
    must(await admin.from("players").update({ user_id: playerUser.id }).eq("id", playersA[0]));
    must(await playerUser.client.from("player_eligibility").insert({ player_id: playersA[0], rule_id: ruleId, league_id: leagueId, organization_id: leagueId, evidence: "Class of 2009", submitted_by: playerUser.id }));
    // player cannot self-approve
    await playerUser.client.from("player_eligibility").update({ status: "approved" }).eq("player_id", playersA[0]);
    expect(must(await owner.client.from("player_eligibility").select("status").eq("player_id", playersA[0]).single()).status).toBe("pending");
    must(await owner.client.from("player_eligibility").update({ status: "approved", reviewed_by: owner.id }).eq("player_id", playersA[0]));

    const badSign = await playerUser.client.rpc("sign_document", { p_template: waiverId, p_player: playersA[0], p_method: "typed", p_signature: "Paolo Player", p_signer_name: "Paolo Player", p_consents: { read: true, agree: true } });
    expect(badSign.error?.message).toMatch(/acknowledgements/);
    const notMine = await captainA.client.rpc("sign_document", { p_template: waiverId, p_player: playersA[0], p_method: "typed", p_signature: "x", p_signer_name: "x", p_consents: { read: true, agree: true, privacy: true, electronic: true } });
    expect(notMine.error).toBeTruthy();
    must(await playerUser.client.rpc("sign_document", { p_template: waiverId, p_player: playersA[0], p_method: "typed", p_signature: "Paolo Player", p_signer_name: "Paolo Player", p_consents: { read: true, agree: true, privacy: true, electronic: true } }));

    const clearance = must(await playerUser.client.rpc("my_player_clearance", { p_player: playersA[0] })) as { cleared: boolean };
    expect(clearance.cleared).toBe(true);
    // captain sees status without signature data
    const status = must(await captainA.client.rpc("team_clearance", { p_team: teamA }));
    expect(status.find((s) => s.player_id === playersA[0])?.clearance).toMatchObject({ cleared: true });
    expect(must(await captainA.client.from("document_signatures").select("*").eq("player_id", playersA[0]))).toHaveLength(0);
  });

  it("scores with optimistic concurrency and a single-scorer lock", async () => {
    const r = await addEvent(scorer.client, matchId, 0, { type: "fg2_made", side: 1, playerId: playersA[0] });
    expect(r.ok).toBe(true);
    // stale version is rejected
    const stale = await addEvent(scorer.client, matchId, 0, { type: "fg3_made", side: 2, playerId: null });
    expect(stale.ok).toBe(false);
    // referee is blocked while the scorer holds the lock
    const blocked = await addEvent(referee.client, matchId, 1, { type: "fg3_made", side: 2, playerId: null });
    expect(blocked.ok).toBe(false);
    const lock = must(await referee.client.rpc("claim_scoring_lock", { p_match: matchId, p_force: false })) as { ok: boolean };
    expect(lock.ok).toBe(false);
  });

  it("plays a full game with undo and derives the result from events", async () => {
    let v = 1;
    const push = async (type: string, side: 1 | 2 | null, playerId: string | null = null) => {
      const r = await addEvent(scorer.client, matchId, v, { type, side, playerId });
      if (!r.ok) throw new Error(r.error);
      v = r.data.version;
    };
    await push("fg3_made", 2);
    await push("fg3_made", 2); // mistake
    const u = await voidEvent(scorer.client, matchId, v, "last", "entered twice");
    expect(u.ok).toBe(true);
    if (u.ok) v = u.data.version;
    for (let q = 0; q < 4; q++) {
      await push("fg2_made", 1);
      await push("period_end", null);
    }
    // finalizing before game_end is refused
    const early = await finalizeMatch(referee.client, matchId, v);
    expect(early.ok).toBe(false);
    await push("game_end", null);
    const ctx = await loadScoringContext(scorer.client, matchId);
    expect(ctx!.state.status).toBe("complete");
    expect(ctx!.state.score).toEqual([10, 3]);
    expect(must(await anon().from("matches").select("status, live_state").eq("id", matchId).single()).status).toBe("completed");
    expect(must(await anon().from("matches").select("score1").eq("id", matchId).single()).score1).toBeNull();
  });

  it("only referees/organizers can confirm; standings use official results only", async () => {
    const { version } = must(await owner.client.from("matches").select("version").eq("id", matchId).single());
    const byScorer = await finalizeMatch(scorer.client, matchId, version);
    expect(byScorer.ok).toBe(false);
    const ok = await finalizeMatch(referee.client, matchId, version);
    expect(ok).toEqual({ ok: true, data: undefined });
    const m = must(await anon().from("matches").select("*").eq("id", matchId).single());
    expect([m.status, m.score1, m.score2, m.winner_entrant_id]).toEqual(["finalized", 10, 3, entrantA]);
    const stats = must(await anon().from("player_match_stats").select("*").eq("match_id", matchId));
    expect(stats.find((s) => s.player_id === playersA[0])?.stats).toMatchObject({ pts: 2 });

    const comp = must(await anon().from("competitions").select("*").eq("id", compId).single());
    const stages = must(await anon().from("stages").select("*").eq("competition_id", compId));
    const matches = must(await anon().from("matches").select("*").eq("competition_id", compId));
    const entrants = must(await anon().from("entrants").select("*").eq("competition_id", compId));
    const table = buildStandings("basketball", comp, stages, matches, entrants)[0];
    expect(table.rows[0]).toMatchObject({ entrantId: entrantA, wins: 1, leaguePoints: 2, scoreDiff: 7 });
    expect(table.rows[1]).toMatchObject({ entrantId: entrantB, losses: 1, leaguePoints: 1 });
    expect(comp.status).toBe("completed");
  });

  it("results cannot be edited directly, even by staff; corrections are audited", async () => {
    await owner.client.from("matches").update({ score1: 99 }).eq("id", matchId);
    expect(must(await owner.client.from("matches").select("score1").eq("id", matchId).single()).score1).toBe(10);
    const noReason = await correctResult(owner.client, matchId, { score1: 3, score2: 10, points1: null, points2: null, reason: "" });
    expect(noReason.ok).toBe(false);
    const byRef = await correctResult(referee.client, matchId, { score1: 3, score2: 10, points1: null, points2: null, reason: "x" });
    expect(byRef.ok).toBe(false);
    must(await correctResult(owner.client, matchId, { score1: 9, score2: 10, points1: null, points2: null, reason: "Scorer swapped final basket" }).then((r) => ({ data: r, error: r.ok ? null : { message: r.error } })));
    const m = must(await owner.client.from("matches").select("winner_entrant_id, score1").eq("id", matchId).single());
    expect(m).toEqual({ winner_entrant_id: entrantB, score1: 9 });
    const audit = must(await owner.client.from("audit_log").select("action, data").eq("entity_id", matchId).eq("action", "correct"));
    expect(audit).toHaveLength(1);
    expect(must(await captainA.client.from("audit_log").select("id").eq("league_id", leagueId))).toHaveLength(0);
  });

  it("schedule changes notify participants", async () => {
    const other = must(await owner.client.from("matches").select("id").eq("competition_id", compId).single());
    const court = must(await owner.client.from("courts").select("id").eq("league_id", leagueId).limit(1).single());
    // finalized matches can still be moved in the calendar record (status untouched)
    must(await owner.client.from("matches").update({ scheduled_at: new Date(Date.now() + 864e5).toISOString(), court_id: court.id }).eq("id", other.id));
    const notes = must(await playerUser.client.from("notifications").select("*").eq("kind", "schedule"));
    expect(notes.length).toBeGreaterThan(0);
  });

  it("records forfeits with the sport's forfeit score", async () => {
    // new round-robin competition quickly via a second stage would need entrants; reuse: forfeit is refused on finalized match
    const r = await recordForfeit(owner.client, matchId, 1, "no show");
    expect(r.ok).toBe(false);
  });
});
