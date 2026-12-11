/**
 * Scheduling against the database (cross-sport player conflicts, court double-booking, round-per-date)
 * and waiver versioning (editing a document requires re-signing before play).
 */
import { beforeAll, describe, expect, it } from "vitest";
import { makeUser, must, uniq } from "./helpers";
import { generateFixtures } from "@/lib/services/fixtures";
import { autoScheduleCompetition, leagueConflicts } from "@/lib/services/schedule";

let owner: Awaited<ReturnType<typeof makeUser>>;
let player: Awaited<ReturnType<typeof makeUser>>;
let leagueId: string, orgId: string, bbComp: string, pbComp: string, waiverId: string;
let sharedPlayer: string;

const day = (offset: number) => new Date(Date.now() + offset * 864e5).toISOString().slice(0, 10);

beforeAll(async () => {
  owner = await makeUser("Sched Owner");
  player = await makeUser("Two Sport Player");
  leagueId = must(
    await owner.client.rpc("create_league", {
      p: {
        name: uniq("Scheduling League"),
        category_key: "community",
        category_label: "Community",
        publish: true,
        settings: { requireWaiverBeforePlay: true, minRestMinutes: 30 },
        sports: [
          { sport_key: "basketball", name: "Basketball", competitions: [{ name: "Hoops", entrant_type: "team", format: "round_robin", rules: { matchMinutes: 60, restMinutes: 30, gapMinutes: 10 } }] },
          { sport_key: "pickleball", name: "Pickleball", competitions: [{ name: "Doubles", entrant_type: "doubles", format: "round_robin", rules: { matchMinutes: 30, restMinutes: 30, gapMinutes: 0 } }] },
        ],
        venues: [{ name: "Hall", courts: ["Court 1", "Court 2"] }],
        documents: [{ kind: "waiver", title: "Waiver", body: "Version one text.", required: true }],
      },
    }),
  ) as string;
  orgId = must(await owner.client.from("leagues").select("organization_id").eq("id", leagueId).single()).organization_id;
  const comps = must(await owner.client.from("competitions").select("id, name").eq("league_id", leagueId));
  bbComp = comps.find((c) => c.name === "Hoops")!.id;
  pbComp = comps.find((c) => c.name === "Doubles")!.id;
  waiverId = must(await owner.client.from("document_templates").select("id").eq("league_id", leagueId).single()).id;

  const mk = async (first: string, userId?: string) =>
    must(await owner.client.from("players").insert({ league_id: leagueId, organization_id: orgId, first_name: first, last_name: "X", user_id: userId ?? null }).select("id").single()).id;
  sharedPlayer = await mk("Shared", player.id);
  // 4 basketball teams, the shared player on team 1; 4 pickleball pairs, the shared player on pair 1
  for (let t = 0; t < 4; t++) {
    const ids = [t === 0 ? sharedPlayer : await mk(`B${t}a`), await mk(`B${t}b`)];
    const e = must(await owner.client.from("entrants").insert({ competition_id: bbComp, league_id: leagueId, organization_id: orgId, name: `Team ${t}`, status: "approved" }).select("id").single());
    for (const p of ids) must(await owner.client.from("entrant_players").insert({ entrant_id: e.id, player_id: p, league_id: leagueId, organization_id: orgId, competition_id: bbComp }));
  }
  for (let t = 0; t < 4; t++) {
    const ids = [t === 0 ? sharedPlayer : await mk(`P${t}a`), await mk(`P${t}b`)];
    const e = must(await owner.client.from("entrants").insert({ competition_id: pbComp, league_id: leagueId, organization_id: orgId, name: `Pair ${t}`, status: "approved" }).select("id").single());
    for (const p of ids) must(await owner.client.from("entrant_players").insert({ entrant_id: e.id, player_id: p, league_id: leagueId, organization_id: orgId, competition_id: pbComp }));
  }
  expect((await generateFixtures(owner.client, bbComp)).ok).toBe(true);
  expect((await generateFixtures(owner.client, pbComp)).ok).toBe(true);
});

describe("auto-scheduling across sports", () => {
  it("schedules both competitions with no conflicts, respecting a player in two sports", async () => {
    const a = await autoScheduleCompetition(owner.client, bbComp, { startDate: day(1), endDate: day(1) });
    expect(a).toMatchObject({ ok: true, data: { scheduled: 6, unscheduled: 0 } });
    const b = await autoScheduleCompetition(owner.client, pbComp, { startDate: day(1), endDate: day(1) });
    expect(b).toMatchObject({ ok: true, data: { scheduled: 6, unscheduled: 0 } });
    expect(await leagueConflicts(owner.client, leagueId)).toEqual([]);
  });

  it("detects a cross-sport player double booking and a court double booking after a manual move", async () => {
    const bb = must(await owner.client.from("matches").select("id, scheduled_at, court_id, entrant1_id").eq("competition_id", bbComp).order("scheduled_at"));
    const shared = must(await owner.client.from("entrant_players").select("entrant_id").eq("player_id", sharedPlayer));
    const pbShared = must(await owner.client.from("matches").select("id, entrant1_id, entrant2_id").eq("competition_id", pbComp)).find((m) => shared.some((s) => s.entrant_id === m.entrant1_id || s.entrant_id === m.entrant2_id))!;
    const bbShared = bb.find((m) => shared.some((s) => s.entrant_id === m.entrant1_id))!;
    const other = bb.find((m) => m.id !== bbShared.id && m.court_id === bbShared.court_id) ?? bb.find((m) => m.id !== bbShared.id)!;
    // move the shared player's pickleball match onto the same time as their basketball game (on another court)
    const otherCourt = must(await owner.client.from("courts").select("id").eq("league_id", leagueId)).find((c) => c.id !== bbShared.court_id)!;
    must(await owner.client.from("matches").update({ scheduled_at: bbShared.scheduled_at, court_id: otherCourt.id }).eq("id", pbShared.id));
    // and put another basketball game on the same court and time
    must(await owner.client.from("matches").update({ scheduled_at: bbShared.scheduled_at, court_id: bbShared.court_id }).eq("id", other.id));
    const conflicts = await leagueConflicts(owner.client, leagueId);
    const types = new Set(conflicts.map((c) => c.type));
    expect(types.has("player_double_booked")).toBe(true);
    expect(types.has("court_double_booked")).toBe(true);
    expect(conflicts.find((c) => c.type === "player_double_booked")?.subjectId).toBe(sharedPlayer);
  });

  it("round-per-date puts each round on its own play day and only on chosen weekdays", async () => {
    // reschedule the basketball competition: Saturdays only, one round per date
    await owner.client.from("matches").update({ scheduled_at: null, court_id: null }).eq("competition_id", bbComp);
    const r = await autoScheduleCompetition(owner.client, bbComp, { startDate: day(0), endDate: day(40), weekdays: [6], roundPerDate: true });
    expect(r.ok).toBe(true);
    const ms = must(await owner.client.from("matches").select("round, scheduled_at").eq("competition_id", bbComp));
    const byRound = new Map<number, Set<string>>();
    for (const m of ms) {
      const local = new Date(new Date(m.scheduled_at!).getTime() + 8 * 3600e3);
      expect(local.getUTCDay()).toBe(6);
      const key = local.toISOString().slice(0, 10);
      byRound.set(m.round, (byRound.get(m.round) ?? new Set()).add(key));
    }
    const dates = [...byRound.values()].map((s) => [...s]);
    for (const d of dates) expect(d).toHaveLength(1);
    expect(new Set(dates.map((d) => d[0])).size).toBe(byRound.size);
  });
});

describe("waiver versioning", () => {
  it("editing the waiver text requires players to sign the new version", async () => {
    const consents = { read: true, agree: true, privacy: true, electronic: true };
    must(await player.client.rpc("sign_document", { p_template: waiverId, p_player: sharedPlayer, p_method: "typed", p_signature: "Shared X", p_signer_name: "Shared X", p_consents: consents }));
    let c = must(await player.client.rpc("my_player_clearance", { p_player: sharedPlayer })) as { cleared: boolean; documents?: unknown[] };
    expect(c.cleared).toBe(true);
    // metadata-only edit does not invalidate
    must(await owner.client.rpc("upsert_document", { p_league: leagueId, p_template: waiverId, p_kind: "waiver", p_title: "Waiver (renamed)", p_body: "Version one text.", p_required: true }));
    c = must(await player.client.rpc("my_player_clearance", { p_player: sharedPlayer })) as { cleared: boolean };
    expect(c.cleared).toBe(true);
    // text change creates version 2
    must(await owner.client.rpc("upsert_document", { p_league: leagueId, p_template: waiverId, p_kind: "waiver", p_title: "Waiver", p_body: "Version two text.", p_required: true }));
    c = must(await player.client.rpc("my_player_clearance", { p_player: sharedPlayer })) as { cleared: boolean; documents?: unknown[] };
    expect(c.cleared).toBe(false);
    expect(c.documents).toHaveLength(1);
    must(await player.client.rpc("sign_document", { p_template: waiverId, p_player: sharedPlayer, p_method: "drawn", p_signature: "data:image/png;base64,iVBORw0KGgo=", p_signer_name: "Shared X", p_consents: consents }));
    c = must(await player.client.rpc("my_player_clearance", { p_player: sharedPlayer })) as { cleared: boolean };
    expect(c.cleared).toBe(true);
    const sigs = must(await player.client.from("document_signatures").select("content_hash, signature_method").eq("player_id", sharedPlayer));
    expect(sigs).toHaveLength(2);
    expect(new Set(sigs.map((s) => s.content_hash)).size).toBe(2);
  });

  it("non-staff cannot edit documents", async () => {
    const r = await player.client.rpc("upsert_document", { p_league: leagueId, p_template: waiverId, p_kind: "waiver", p_title: "hack", p_body: "x", p_required: false });
    expect(r.error).toBeTruthy();
  });
});
