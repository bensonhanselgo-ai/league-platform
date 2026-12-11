/**
 * Demo data: four leagues on the same architecture.
 *   1. metro-rec-hoops          basketball-only recreational league (round robin, no waiver requirement)
 *   2. san-lorenzo-alumni-games multi-sport alumni league (basketball, volleyball, badminton, pickleball)
 *   3. cebu-pickleball-open     sponsored semi-commercial pickleball tournament (double elimination)
 *   4. techcorp-volleyball      private corporate volleyball league
 *
 * Everything goes through the real RPCs and services (create_league, generateFixtures, autoSchedule,
 * addEvent, finalizeMatch, sign_document…), so the demo exercises the same code paths as the app.
 * Idempotent: removes the demo leagues and recreates them. Run with `npm run seed`.
 */
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { readFileSync } from "node:fs";
import path from "node:path";
import type { Database, Json } from "../src/lib/supabase/database.types";
import { generateFixtures, generatePlayoffs } from "../src/lib/services/fixtures";
import { autoScheduleCompetition } from "../src/lib/services/schedule";
import { addEvent, finalizeMatch, loadScoringContext, recordForfeit } from "../src/lib/services/scoring";
import type { MatchState, Side } from "../src/lib/sports";

type DB = SupabaseClient<Database>;

for (const line of readFileSync(path.resolve(__dirname, "../.env.local"), "utf8").split("\n")) {
  const m = line.match(/^([A-Z_]+)=(.*)$/);
  if (m && !process.env[m[1]]) process.env[m[1]] = m[2];
}
const URL = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const ANON = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;
const opts = { auth: { persistSession: false, autoRefreshToken: false } };
const admin = createClient<Database>(URL, process.env.SUPABASE_SERVICE_ROLE_KEY!, opts);
const PASSWORD = "password123";
const SLUGS = ["metro-rec-hoops", "san-lorenzo-alumni-games", "cebu-pickleball-open", "techcorp-volleyball"];

// deterministic randomness so the demo looks the same every time
let seedState = 20261211;
const rand = () => {
  seedState = (seedState * 1664525 + 1013904223) % 4294967296;
  return seedState / 4294967296;
};
const pick = <T,>(xs: T[]) => xs[Math.floor(rand() * xs.length)];
const log = (...a: unknown[]) => console.log("•", ...a);

function must<T>(r: { data: T; error: { message: string } | null }, what: string): NonNullable<T> {
  if (r.error) throw new Error(`${what}: ${r.error.message}`);
  return r.data as NonNullable<T>;
}
function ok<T>(r: { ok: true; data: T } | { ok: false; error: string }, what: string): T {
  if (!r.ok) throw new Error(`${what}: ${r.error}`);
  return r.data;
}

/* ------------------------------------------------------------------ users */
const userCache = new Map<string, { id: string; client: DB }>();
let allUsers: { id: string; email?: string }[] | null = null;

async function user(email: string, fullName: string) {
  if (userCache.has(email)) return userCache.get(email)!;
  if (!allUsers) {
    allUsers = [];
    for (let page = 1; ; page++) {
      const { data } = await admin.auth.admin.listUsers({ page, perPage: 1000 });
      allUsers.push(...data.users);
      if (data.users.length < 1000) break;
    }
  }
  let id = allUsers.find((u) => u.email === email)?.id;
  if (!id) {
    const { data, error } = await admin.auth.admin.createUser({ email, password: PASSWORD, email_confirm: true, user_metadata: { full_name: fullName } });
    if (error) throw error;
    id = data.user!.id;
  }
  await admin.from("profiles").update({ full_name: fullName }).eq("id", id);
  const client = createClient<Database>(URL, ANON, opts);
  const { error } = await client.auth.signInWithPassword({ email, password: PASSWORD });
  if (error) throw new Error(`sign in ${email}: ${error.message}`);
  const u = { id, client };
  userCache.set(email, u);
  return u;
}

/* ------------------------------------------------------------------ names */
const FIRST_M = ["Miguel", "Paolo", "Rafael", "Carlo", "Jericho", "Marco", "Joshua", "Gabriel", "Andres", "Luis", "Kevin", "Ramon", "Enzo", "Bryan", "Daniel", "Joaquin", "Nico", "Adrian", "Lorenzo", "Mark", "Jasper", "Vince", "Aldrin", "Christian"];
const FIRST_F = ["Andrea", "Bea", "Camille", "Danica", "Erika", "Francine", "Gabbie", "Hannah", "Isabel", "Jasmine", "Katrina", "Louise", "Mika", "Nadine", "Patricia", "Regina", "Sofia", "Trisha", "Yssa", "Alyssa"];
const LAST = ["Santos", "Reyes", "Cruz", "Bautista", "Garcia", "Mendoza", "Torres", "Villanueva", "Ramos", "Aquino", "Navarro", "Castillo", "Flores", "Domingo", "Lim", "Tan", "Gonzales", "Dela Cruz", "Salazar", "Rivera", "Mercado", "Pascual", "Soriano", "Valdez"];
let nameIdx = 0;
function personName(gender: "male" | "female") {
  const f = gender === "male" ? FIRST_M[nameIdx % FIRST_M.length] : FIRST_F[nameIdx % FIRST_F.length];
  const l = LAST[(nameIdx * 7 + 3) % LAST.length];
  nameIdx++;
  return { first: f, last: l };
}

/* ------------------------------------------------------------------ helpers */
type LeagueCtx = { id: string; org: string; slug: string; staff: DB };

async function league(staff: DB, payload: Record<string, unknown>): Promise<LeagueCtx> {
  const id = must(await staff.rpc("create_league", { p: payload as Json }), "create_league") as string;
  const l = must(await staff.from("leagues").select("organization_id, slug").eq("id", id).single(), "league");
  return { id, org: l.organization_id, slug: l.slug, staff };
}

async function competition(L: LeagueCtx, name: string) {
  return must(await L.staff.from("competitions").select("*").eq("league_id", L.id).eq("name", name).single(), `competition ${name}`);
}

async function grant(L: LeagueCtx, userId: string, role: Database["public"]["Enums"]["league_role"], extra: { scope_team_id?: string; scope_sport_id?: string } = {}) {
  must(await L.staff.from("league_roles").insert({ league_id: L.id, organization_id: L.org, user_id: userId, role, ...extra }), `grant ${role}`);
}

type PlayerSpec = { first: string; last: string; gender: "male" | "female"; batch?: number; jersey?: string; position?: string; email?: string; userId?: string };

async function createPlayer(L: LeagueCtx, p: PlayerSpec) {
  const row = must(
    await L.staff
      .from("players")
      .insert({ league_id: L.id, organization_id: L.org, first_name: p.first, last_name: p.last, gender: p.gender, graduation_batch: p.batch ?? null, jersey_number: p.jersey ?? null, position: p.position ?? null, user_id: p.userId ?? null })
      .select("id")
      .single(),
    "player",
  );
  must(await L.staff.from("player_contacts").insert({ player_id: row.id, league_id: L.id, organization_id: L.org, email: p.email ?? `${p.first}.${p.last}.${row.id.slice(0, 6)}@players.demo.local`.toLowerCase().replace(/\s+/g, ""), phone: `+63 917 ${String(1000000 + Math.floor(rand() * 8999999)).slice(0, 7)}` }), "contact");
  return row.id;
}

async function team(L: LeagueCtx, name: string, opts: { color?: string; batch?: number; affiliation?: string; captain?: string } = {}) {
  return must(
    await L.staff
      .from("teams")
      .insert({ league_id: L.id, organization_id: L.org, name, short_name: name.split(" ").map((w) => w[0]).join("").slice(0, 4).toUpperCase(), primary_color: opts.color ?? null, graduation_batch: opts.batch ?? null, affiliation: opts.affiliation ?? null, captain_user_id: opts.captain ?? null })
      .select("id")
      .single(),
    `team ${name}`,
  ).id;
}

async function enter(L: LeagueCtx, compId: string, name: string, playerIds: string[], opts: { teamId?: string; seed?: number; divisionId?: string; status?: "approved" | "pending" } = {}) {
  const e = must(
    await L.staff
      .from("entrants")
      .insert({ competition_id: compId, league_id: L.id, organization_id: L.org, name, team_id: opts.teamId ?? null, seed: opts.seed ?? null, division_id: opts.divisionId ?? null, status: opts.status ?? "approved" })
      .select("id")
      .single(),
    `entrant ${name}`,
  );
  for (const [i, pid] of playerIds.entries()) {
    must(await L.staff.from("entrant_players").insert({ entrant_id: e.id, player_id: pid, league_id: L.id, organization_id: L.org, competition_id: compId, is_captain: i === 0 }), "roster");
  }
  return e.id;
}

/** Approves every eligibility rule needing review and signs required documents for players with accounts. */
async function clearPlayers(L: LeagueCtx, players: { id: string; client?: DB; name: string; evidence?: string }[]) {
  const rules = must(await L.staff.from("eligibility_rules").select("id, kind").eq("league_id", L.id), "rules").filter((r) => !["open", "invited"].includes(r.kind));
  const docs = must(await L.staff.from("document_templates").select("id").eq("league_id", L.id).eq("required", true), "docs");
  for (const p of players) {
    for (const r of rules) {
      must(await L.staff.from("player_eligibility").upsert({ player_id: p.id, rule_id: r.id, league_id: L.id, organization_id: L.org, status: "approved", evidence: p.evidence ?? "Verified against registry", reviewed_at: new Date().toISOString() }, { onConflict: "player_id,rule_id" }), "eligibility");
    }
    if (p.client) {
      for (const d of docs) {
        must(await p.client.rpc("sign_document", { p_template: d.id, p_player: p.id, p_method: "typed", p_signature: p.name, p_signer_name: p.name, p_consents: { read: true, agree: true, privacy: true, electronic: true }, p_ip: "127.0.0.1", p_user_agent: "seed" }), "sign");
      }
    }
  }
}

/* ------------------------------------------------------------------ match simulation */
async function rosterOf(db: DB, entrantId: string) {
  return must(await db.from("entrant_players").select("player_id").eq("entrant_id", entrantId), "roster").map((r) => r.player_id);
}

/**
 * Plays a match through the scoring service, event by event. `strength` biases side 1.
 * Player attribution is optional (cleared players only) so box scores are realistic.
 */
async function simulate(db: DB, matchId: string, opts: { finalize?: boolean; stopAfter?: number; attribute?: boolean } = {}) {
  const ctx = (await loadScoringContext(db, matchId))!;
  const sport = ctx.sportKey;
  const r1 = await rosterOf(db, ctx.match.entrant1_id!);
  const r2 = await rosterOf(db, ctx.match.entrant2_id!);
  const roster = (s: Side) => (s === 1 ? r1 : r2);
  const lock = must(await db.rpc("claim_scoring_lock", { p_match: matchId, p_force: true }), "lock") as { ok: boolean };
  if (!lock.ok) throw new Error("lock");
  let version = ctx.match.version;
  let state: MatchState = ctx.state;
  const bias = 0.42 + rand() * 0.16;
  let n = 0;
  const push = async (type: string, side: Side | null, playerId: string | null = null, payload: Record<string, unknown> = {}) => {
    const r = await addEvent(db, matchId, version, { type, side, playerId: opts.attribute === false ? null : playerId, payload });
    if (!r.ok) return false;
    version = r.data.version;
    state = r.data.state;
    n++;
    return true;
  };
  const side = (): Side => (rand() < bias ? 1 : 2);

  if (sport === "basketball") {
    for (const s of [1, 2] as Side[]) await push("lineup", s, null, { playerIds: roster(s).slice(0, 5) });
    let guard = 0;
    while (state.status !== "complete" && guard++ < 12) {
      const possessions = 14 + Math.floor(rand() * 6);
      for (let i = 0; i < possessions; i++) {
        if (opts.stopAfter && n >= opts.stopAfter) return;
        const s = side();
        const shooter = pick(roster(s).slice(0, 5));
        const roll = rand();
        if (roll < 0.45) {
          await push("fg2_made", s, shooter);
          if (rand() < 0.55) await push("assist", s, pick(roster(s).filter((p) => p !== shooter).slice(0, 4)));
        } else if (roll < 0.62) await push("fg3_made", s, shooter);
        else if (roll < 0.72) { await push("ft_made", s, shooter); if (rand() < 0.7) await push("ft_made", s, shooter); else await push("ft_miss", s, shooter); }
        else {
          await push(rand() < 0.6 ? "fg2_miss" : "fg3_miss", s, shooter);
          const o = rand() < 0.3 ? s : ((3 - s) as Side);
          await push(o === s ? "reb_off" : "reb_def", o, pick(roster(o).slice(0, 5)));
        }
        if (rand() < 0.12) await push("steal", (3 - s) as Side, pick(roster((3 - s) as Side).slice(0, 5)));
        if (rand() < 0.08) await push("block", (3 - s) as Side, pick(roster((3 - s) as Side).slice(0, 5)));
        if (rand() < 0.1) await push("turnover", s, pick(roster(s).slice(0, 5)));
        if (rand() < 0.15) await push("foul", s, pick(roster(s).slice(0, 5)), { kind: "personal" });
      }
      await push("period_end", null);
      const tied = state.score[0] === state.score[1];
      const segs = state.segments.filter((x) => x.complete).length;
      if (segs >= 4 && !tied) await push("game_end", null);
    }
  } else if (sport === "volleyball") {
    let guard = 0;
    while (state.status !== "complete" && guard++ < 400) {
      if (opts.stopAfter && n >= opts.stopAfter) return;
      const s = side();
      const r = rand();
      if (r < 0.5) await push("point", s, pick(roster(s)), { kind: "kill" });
      else if (r < 0.58) await push("point", s, pick(roster(s)), { kind: "ace" });
      else if (r < 0.68) await push("point", s, pick(roster(s)), { kind: "block" });
      else if (r < 0.82) await push("attack_error", (3 - s) as Side, pick(roster((3 - s) as Side)));
      else await push("point", s, null, { kind: "opponent_error" });
      if (rand() < 0.3) await push("dig", s, pick(roster(s)));
    }
  } else {
    // badminton / pickleball: rally by rally
    await push("set_server", 1, roster(1)[0] ?? null);
    let guard = 0;
    while (state.status !== "complete" && guard++ < 900) {
      if (opts.stopAfter && n >= opts.stopAfter) return;
      const s = side();
      const kinds = sport === "badminton" ? ["smash", "drop", "clear", "net", "opponent_error"] : ["winner", "ace", "opponent_error", "other"];
      await push("rally", s, pick(roster(s)), { kind: pick(kinds) });
    }
  }
  if (opts.finalize !== false && state.status === "complete") ok(await finalizeMatch(FINALIZER, matchId, version), "finalize");
}

async function playUntil(db: DB, competitionId: string, untilIso: string, live = 0) {
  let liveLeft = live;
  for (let guard = 0; guard < 200; guard++) {
    const m = must(await db.from("matches").select("id, status, entrant1_id, entrant2_id, scheduled_at").eq("competition_id", competitionId).eq("status", "scheduled").not("entrant1_id", "is", null).not("entrant2_id", "is", null).order("scheduled_at", { nullsFirst: false }).limit(1), "next")[0];
    if (!m || !m.scheduled_at) return;
    if (m.scheduled_at > untilIso) {
      if (liveLeft-- > 0) await simulate(db, m.id, { stopAfter: 40, finalize: false });
      return;
    }
    await simulate(db, m.id);
  }
}

/** Official results are confirmed by the referee account, as in real operations. */
let FINALIZER: DB;

/** Calendar date in the leagues' time zone (Asia/Manila, UTC+8), offset by d days. */
const daysFromNow = (d: number) => new Date(Date.now() + 8 * 3600e3 + d * 864e5).toISOString().slice(0, 10);
const nowIso = () => new Date().toISOString();

const WAIVER = `ASSUMPTION OF RISK, WAIVER AND RELEASE OF LIABILITY

1. I voluntarily participate in league activities, including games, practices and related events. I understand that sports involve inherent risks of injury, including sprains, fractures, concussion and, in rare cases, serious injury.
2. I confirm that I am physically fit to participate and have no medical condition that would make participation unsafe, or that I have obtained medical clearance.
3. To the fullest extent permitted by law, I release the league organizers, officials, volunteers, sponsors and venue owners from claims arising from ordinary negligence in connection with my participation.
4. I authorize the organizers to obtain emergency medical treatment for me if I am unable to consent.
5. I agree to follow the league rules, the code of conduct and the instructions of officials.

DATA PRIVACY. I consent to the collection and processing of my personal information (name, contact details, team membership, game statistics and this signed waiver) for league administration, scheduling, statistics and safety, in accordance with the Data Privacy Act of 2012 (Republic Act No. 10173). Public pages show only my name, team, photo (if provided) and game statistics. I may request access to or correction of my data from the league administrator.

ELECTRONIC SIGNATURE. I agree that my electronic signature has the same legal effect as a handwritten signature under the Electronic Commerce Act of 2000 (Republic Act No. 8792).`;

const CONDUCT = `CODE OF CONDUCT

Respect opponents, officials, volunteers and spectators. No violence, harassment, discrimination or abusive language. Officials' decisions are final; protests go through the team captain to the tournament committee. Players ejected from a game are suspended for the next scheduled game pending review. Alcohol and gambling are prohibited at all venues.`;

/* ------------------------------------------------------------------ main */
async function main() {
  console.time("seed");
  // 0) clean previous demo data
  const old = must(await admin.from("leagues").select("id, organization_id").in("slug", SLUGS), "old");
  if (old.length) {
    await admin.from("organizations").delete().in("id", old.map((l) => l.organization_id));
    log(`removed ${old.length} previous demo leagues`);
  }

  // 1) staff accounts
  const A = await user("admin@demo.local", "Alex Admin");
  const O = await user("organizer@demo.local", "Olivia Organizer");
  const C = await user("captain@demo.local", "Carlos Captain");
  const S = await user("scorer@demo.local", "Sam Scorekeeper");
  const R = await user("referee@demo.local", "Rita Referee");
  const P = await user("player@demo.local", "Paolo Player");
  FINALIZER = R.client;
  log("demo accounts ready");

  /* ============================================ 1. recreational basketball */
  {
    const L = await league(A.client, {
      name: "Metro Rec Hoops",
      slug: "metro-rec-hoops",
      organizer_name: "Metro Rec Sports",
      description: "Friendly weeknight 5-on-5 basketball for working adults. Cost-sharing court rental, everyone plays.",
      category_key: "recreational",
      category_label: "Recreational",
      business_model: "cost_sharing",
      primary_color: "#1d3557",
      secondary_color: "#f4a261",
      location: "Pasig City, Metro Manila",
      visibility: "public",
      publish: true,
      season_name: "Season 4",
      settings: { requireWaiverBeforePlay: false, captainsCanCreateTeams: true, publicShowsRosters: true, publicShowsPlayerStats: true, minRestMinutes: 45 },
      eligibility: [{ kind: "open", label: "Open to everyone 18+" }, { kind: "age", label: "18 years and older", config: { minAge: 18 } }],
      sports: [{ sport_key: "basketball", name: "Basketball", config: { periods: 4, periodMinutes: 10 }, competitions: [{ name: "Open Division", entrant_type: "team", format: "league_playoffs", rules: { rounds: 1, playoffTeams: 4, thirdPlaceMatch: false, matchMinutes: 60, restMinutes: 60, gapMinutes: 15, rosterMin: 5, rosterMax: 12 }, rules_text: "FIBA rules with 10-minute quarters. Top 4 after the round robin advance to single-elimination playoffs." }] }],
      venues: [{ name: "Kapitolyo Sports Center", address: "Kapitolyo, Pasig", courts: ["Main Court", "Court 2"] }],
      documents: [{ kind: "code_of_conduct", title: "Code of conduct", body: CONDUCT, required: false }],
    });
    await grant(L, S.id, "scorekeeper");
    await grant(L, R.id, "referee");
    const comp = await competition(L, "Open Division");
    const teams = [["Pasig Pacers", "#e63946"], ["Kapitolyo Kings", "#457b9d"], ["Ortigas Outlaws", "#2a9d8f"], ["Ugong Underdogs", "#8d5524"], ["Rosario Rockets", "#6a4c93"], ["Caniogan Comets", "#ff7f11"]];
    for (const [i, [name, color]] of teams.entries()) {
      const tid = await team(L, name, { color, captain: i === 0 ? C.id : undefined, affiliation: "Independent" });
      if (i === 0) await grant(L, C.id, "team_captain", { scope_team_id: tid });
      const ids: string[] = [];
      for (let j = 0; j < 8; j++) ids.push(await createPlayer(L, { ...personName("male"), gender: "male", jersey: String([4, 7, 8, 11, 12, 15, 21, 23][j]), position: ["PG", "SG", "SF", "PF", "C", "G", "F", "C"][j] }));
      await enter(L, comp.id, name, ids, { teamId: tid, seed: i + 1 });
      await clearPlayers(L, ids.map((id) => ({ id, name, evidence: "Valid ID shown at registration" })));
    }
    ok(await generateFixtures(A.client, comp.id), "fixtures");
    ok(await autoScheduleCompetition(A.client, comp.id, { startDate: daysFromNow(-12), endDate: daysFromNow(30), weekdays: [2, 4], roundPerDate: true }), "schedule");
    await playUntil(S.client, comp.id, nowIso(), 1);
    await A.client.from("announcements").insert([
      { league_id: L.id, organization_id: L.org, title: "Season 4 tips off!", body: "Welcome back, everyone. Games run Tuesday and Thursday nights. Please arrive 15 minutes early for warm-ups.", pinned: true, published_at: new Date(Date.now() - 20 * 864e5).toISOString(), created_by: A.id },
      { league_id: L.id, organization_id: L.org, title: "Court 2 lights repaired", body: "All games on Court 2 will proceed as scheduled.", published_at: new Date(Date.now() - 3 * 864e5).toISOString(), created_by: A.id },
    ]);
    log("1/4 metro-rec-hoops");
  }

  /* ============================================ 2. multi-sport alumni */
  {
    const L = await league(A.client, {
      name: "San Lorenzo Alumni Games",
      slug: "san-lorenzo-alumni-games",
      organizer_name: "San Lorenzo Academy Alumni Association",
      organization_kind: "alumni association",
      description: "The annual homecoming games of San Lorenzo Academy graduates — batch rivalries across four sports.",
      category_key: "alumni",
      category_label: "Alumni",
      business_model: "free",
      primary_color: "#0b3d2e",
      secondary_color: "#c8a24a",
      location: "San Lorenzo Academy, Quezon City",
      visibility: "public",
      publish: true,
      season_name: "Homecoming 2026",
      settings: { requireWaiverBeforePlay: true, captainsCanCreateTeams: true, publicShowsRosters: true, publicShowsPlayerStats: true, minRestMinutes: 30 },
      eligibility: [
        { kind: "alumni", label: "Verified San Lorenzo alumni", requires_proof: true, config: { description: "Diploma, yearbook page or alumni ID" } },
        { kind: "graduation_batch", label: "Graduation batch 1995–2020", config: { minBatch: 1995, maxBatch: 2020 } },
      ],
      sports: [
        { sport_key: "basketball", name: "Basketball", config: { periods: 4, periodMinutes: 8 }, competitions: [{ name: "Batch Cup", entrant_type: "team", format: "groups_playoffs", rules: { groupCount: 2, qualifiersPerGroup: 2, thirdPlaceMatch: true, matchMinutes: 50, restMinutes: 45, rosterMax: 12 }, rules_text: "Two groups; top two per group advance to the crossover semifinals." }] },
        { sport_key: "volleyball", name: "Volleyball", config: { bestOf: 3, setPoints: 25, finalSetPoints: 15 }, competitions: [{ name: "Mixed Volleyball", entrant_type: "team", format: "round_robin", rules: { matchMinutes: 60, rosterMax: 12 } }] },
        { sport_key: "badminton", name: "Badminton", config: { bestOf: 3, gamePoints: 21 }, competitions: [{ name: "Open Singles", entrant_type: "singles", format: "single_elimination", rules: { matchMinutes: 40, thirdPlaceMatch: false } }] },
        { sport_key: "pickleball", name: "Pickleball", config: { bestOf: 1, gamePoints: 11, scoring: "side_out" }, competitions: [{ name: "Doubles", entrant_type: "doubles", format: "round_robin", rules: { matchMinutes: 30 } }] },
      ],
      venues: [{ name: "SLA Gymnasium", address: "Katipunan Ave, Quezon City", courts: ["Main Court", "Side Court"] }, { name: "SLA Covered Courts", address: "Campus grounds", courts: ["Badminton 1", "Badminton 2", "Pickleball 1"] }],
      documents: [
        { kind: "waiver", title: "Liability waiver & data privacy consent", body: WAIVER, required: true },
        { kind: "code_of_conduct", title: "Alumni code of conduct", body: CONDUCT, required: false },
      ],
    });
    await grant(L, O.id, "tournament_organizer");
    await grant(L, S.id, "scorekeeper");
    await grant(L, R.id, "referee");
    for (const [u, kind] of [[R, "referee"], [S, "scorekeeper"]] as const) {
      await A.client.from("officials").insert({ league_id: L.id, organization_id: L.org, user_id: u.id, name: u === R ? "Rita Referee" : "Sam Scorekeeper", kind });
    }
    const batches = [2005, 2009, 2010, 2012, 2014, 2016];
    // canonical player identities: one per person, reused across sports
    const people: { id: string; name: string; gender: "male" | "female"; batch: number; client?: DB }[] = [];
    let k = 0;
    for (const batch of batches) {
      for (let j = 0; j < 9; j++) {
        const gender = j < 6 ? "male" : "female";
        const n = personName(gender);
        const acct = await user(`${n.first}.${n.last}.${batch}.${k++}@players.demo.local`.toLowerCase().replace(/\s+/g, ""), `${n.first} ${n.last}`);
        const isPaolo = batch === 2010 && j === 0;
        const u = isPaolo ? P : acct;
        const id = await createPlayer(L, { first: isPaolo ? "Paolo" : n.first, last: isPaolo ? "Player" : n.last, gender, batch, jersey: String(j + 3), userId: u.id, email: isPaolo ? "player@demo.local" : undefined });
        people.push({ id, name: isPaolo ? "Paolo Player" : `${n.first} ${n.last}`, gender, batch, client: u.client });
      }
    }
    await clearPlayers(L, people.map((p) => ({ id: p.id, client: p.client, name: p.name, evidence: `Batch ${p.batch} yearbook` })));
    // leave a couple of pending eligibility/waiver gaps for the demo review queue
    const late = await createPlayer(L, { first: "Late", last: "Registrant", gender: "male", batch: 2016 });
    const rules = must(await A.client.from("eligibility_rules").select("id").eq("league_id", L.id), "rules");
    await A.client.from("player_eligibility").insert({ player_id: late, rule_id: rules[0].id, league_id: L.id, organization_id: L.org, evidence: "Batch 2016 — yearbook photo to follow" });

    // basketball: batch teams
    const bb = await competition(L, "Batch Cup");
    for (const [i, batch] of batches.entries()) {
      const tid = await team(L, `Batch ${batch}`, { batch, color: ["#264653", "#2a9d8f", "#e9c46a", "#f4a261", "#e76f51", "#6d597a"][i], captain: batch === 2010 ? C.id : undefined });
      if (batch === 2010) {
        await grant(L, C.id, "team_captain", { scope_team_id: tid });
      }
      const roster = people.filter((p) => p.batch === batch && p.gender === "male").map((p) => p.id);
      await enter(L, bb.id, `Batch ${batch}`, roster, { teamId: tid, seed: i + 1 });
    }
    ok(await generateFixtures(A.client, bb.id), "bb fixtures");
    ok(await autoScheduleCompetition(A.client, bb.id, { startDate: daysFromNow(-4), endDate: daysFromNow(10), weekdays: [6, 0], roundPerDate: true }), "bb schedule");
    await playUntil(S.client, bb.id, nowIso(), 1);

    // volleyball: mixed batch teams (reuse identities)
    const vb = await competition(L, "Mixed Volleyball");
    for (const batch of batches.slice(0, 4)) {
      const t = must(await A.client.from("teams").select("id").eq("league_id", L.id).eq("name", `Batch ${batch}`).single(), "t");
      const ps = people.filter((p) => p.batch === batch);
      await enter(L, vb.id, `Batch ${batch}`, [...ps.filter((p) => p.gender === "female"), ...ps.filter((p) => p.gender === "male").slice(3)].map((p) => p.id), { teamId: t.id });
    }
    ok(await generateFixtures(A.client, vb.id), "vb fixtures");
    ok(await autoScheduleCompetition(A.client, vb.id, { startDate: daysFromNow(-4), endDate: daysFromNow(12), weekdays: [6, 0], roundPerDate: true }), "vb schedule");
    await playUntil(S.client, vb.id, nowIso());

    // badminton singles
    const bd = await competition(L, "Open Singles");
    const singles = people.filter((p) => p.gender === "male" && p.batch >= 2012).slice(0, 6);
    for (const [i, p] of singles.entries()) await enter(L, bd.id, p.name, [p.id], { seed: i + 1 });
    ok(await generateFixtures(A.client, bd.id), "bd fixtures");
    ok(await autoScheduleCompetition(A.client, bd.id, { startDate: daysFromNow(-6), endDate: daysFromNow(6) }), "bd schedule");
    await playUntil(S.client, bd.id, nowIso());

    // pickleball doubles: Paolo plays basketball AND pickleball with the same identity
    const pb = await competition(L, "Doubles");
    const paolo = people.find((p) => p.name === "Paolo Player")!;
    const pairs: [typeof paolo, typeof paolo][] = [[paolo, people.find((p) => p.batch === 2010 && p.gender === "female")!]];
    const pool = people.filter((p) => p.batch !== 2010 && p.gender === "female");
    for (let i = 0; i < 4; i++) pairs.push([pool[i * 2], pool[i * 2 + 1]]);
    for (const [a, b] of pairs) await enter(L, pb.id, `${a.name.split(" ")[1]} / ${b.name.split(" ")[1]}`, [a.id, b.id]);
    ok(await generateFixtures(A.client, pb.id), "pb fixtures");
    ok(await autoScheduleCompetition(A.client, pb.id, { startDate: daysFromNow(-5), endDate: daysFromNow(8) }), "pb schedule");
    await playUntil(S.client, pb.id, nowIso());

    // assign officials to upcoming basketball games
    const off = must(await A.client.from("officials").select("id, kind").eq("league_id", L.id), "off");
    const upcoming = must(await A.client.from("matches").select("id").eq("competition_id", bb.id).eq("status", "scheduled").limit(4), "upc");
    for (const m of upcoming) for (const o of off) await A.client.from("match_officials").insert({ match_id: m.id, official_id: o.id, league_id: L.id, organization_id: L.org, role: o.kind });

    await A.client.from("announcements").insert([
      { league_id: L.id, organization_id: L.org, title: "Homecoming Games 2026 schedule is out", body: "Check the schedule page for your batch's games across all four sports. Remember to sign the waiver before game day!", pinned: true, published_at: new Date(Date.now() - 12 * 864e5).toISOString(), event_at: new Date(Date.now() + 9 * 864e5).toISOString(), event_location: "SLA Gymnasium", created_by: A.id },
      { league_id: L.id, organization_id: L.org, scope: "captains", is_public: false, title: "Captains' meeting", body: "Batch captains: short meeting after the Saturday games to finalize playoff rosters.", published_at: new Date(Date.now() - 2 * 864e5).toISOString(), created_by: A.id },
      { league_id: L.id, organization_id: L.org, scope: "sport", sport_id: bb.sport_id, title: "Basketball: crossover semifinals format", body: "Group A winner plays Group B runner-up and vice versa.", published_at: new Date(Date.now() - 1 * 864e5).toISOString(), created_by: O.id },
    ]);
    log("2/4 san-lorenzo-alumni-games");
  }

  /* ============================================ 3. sponsored pickleball open */
  {
    const L = await league(A.client, {
      name: "Cebu Pickleball Open",
      slug: "cebu-pickleball-open",
      organizer_name: "Visayas Paddle Sports",
      description: "The Visayas' biggest open pickleball tournament: mixed doubles and men's doubles, with cash prizes for the podium.",
      category_key: "semi_commercial",
      category_label: "Semi-commercial",
      business_model: "sponsored",
      sponsorship_enabled: true,
      primary_color: "#0f4c81",
      secondary_color: "#f2c14e",
      location: "Cebu City",
      visibility: "public",
      publish: true,
      season_name: "2026 Open",
      settings: { requireWaiverBeforePlay: true, captainsCanCreateTeams: true, publicShowsRosters: true, publicShowsPlayerStats: true, scorekeepersCanFinalize: true, minRestMinutes: 20 },
      eligibility: [{ kind: "open", label: "Open registration" }],
      sports: [{ sport_key: "pickleball", name: "Pickleball", config: { bestOf: 1, gamePoints: 11, winBy: 2, scoring: "side_out" }, competitions: [
        { name: "Mixed Doubles", entrant_type: "mixed_doubles", format: "double_elimination", rules: { grandFinalReset: true, matchMinutes: 30, restMinutes: 20, gapMinutes: 5 }, rules_text: "Double elimination. Games to 11, win by 2. Grand final reset if the losers-bracket champion wins the first final." },
        { name: "Men's Doubles", entrant_type: "doubles", format: "single_elimination", rules: { thirdPlaceMatch: true, matchMinutes: 30, restMinutes: 20, gapMinutes: 5 } },
      ] }],
      venues: [{ name: "IT Park Paddle Hub", address: "Cebu IT Park, Lahug", courts: ["Court 1", "Court 2", "Court 3", "Court 4"] }],
      documents: [{ kind: "waiver", title: "Tournament waiver & data privacy consent", body: WAIVER, required: true }],
    });
    await grant(L, S.id, "scorekeeper");
    await grant(L, R.id, "referee");
    const sponsors = must(await A.client.from("sponsors").insert([
      { league_id: L.id, organization_id: L.org, name: "Island Paddle Co.", tier: "title", website_url: "https://example.com/island-paddle", description: "Official paddle and title sponsor of the Cebu Pickleball Open.", sort_order: 1 },
      { league_id: L.id, organization_id: L.org, name: "Lahug Sports Clinic", tier: "gold", website_url: "https://example.com/lahug-clinic", description: "On-site physiotherapy for all players.", sort_order: 2 },
      { league_id: L.id, organization_id: L.org, name: "Mango Fresh Drinks", tier: "silver", description: "Official hydration partner.", sort_order: 3 },
      { league_id: L.id, organization_id: L.org, name: "Visayas Sports Radio", tier: "media", description: "Media partner.", sort_order: 4 },
    ]).select("id, tier"), "sponsors");
    const title = sponsors.find((s) => s.tier === "title")!.id;
    const gold = sponsors.find((s) => s.tier === "gold")!.id;
    const mixed = await competition(L, "Mixed Doubles");
    const mens = await competition(L, "Men's Doubles");
    await A.client.from("sponsor_placements").insert([
      { league_id: L.id, organization_id: L.org, sponsor_id: title, placement: "league_title", label: "Presented by" },
      { league_id: L.id, organization_id: L.org, sponsor_id: title, placement: "scoreboard", label: "Scoreboard by" },
      { league_id: L.id, organization_id: L.org, sponsor_id: gold, placement: "competition", competition_id: mixed.id, label: "Mixed Doubles presented by" },
      { league_id: L.id, organization_id: L.org, sponsor_id: sponsors[2].id, placement: "homepage" },
    ]);
    await A.client.from("awards").insert([
      { league_id: L.id, organization_id: L.org, competition_id: mixed.id, sponsor_id: title, title: "Mixed Doubles Champions", prize: "₱30,000 + Island Paddle Pro paddles", sort_order: 1 },
      { league_id: L.id, organization_id: L.org, competition_id: mixed.id, title: "Mixed Doubles Runners-up", prize: "₱15,000", sort_order: 2 },
      { league_id: L.id, organization_id: L.org, competition_id: mens.id, sponsor_id: gold, title: "Men's Doubles Champions", prize: "₱20,000", sort_order: 3 },
    ]);
    const players: { id: string; name: string; client: DB; gender: "male" | "female" }[] = [];
    for (let i = 0; i < 28; i++) {
      const gender = i < 18 ? "male" : "female";
      const n = personName(gender);
      const u = await user(`${n.first}.${n.last}.cpo${i}@players.demo.local`.toLowerCase().replace(/\s+/g, ""), `${n.first} ${n.last}`);
      players.push({ id: await createPlayer(L, { ...n, gender, userId: u.id }), name: `${n.first} ${n.last}`, client: u.client, gender });
    }
    await clearPlayers(L, players);
    const men = players.filter((p) => p.gender === "male");
    const women = players.filter((p) => p.gender === "female");
    for (let i = 0; i < 6; i++) await enter(L, mixed.id, `${men[i].name.split(" ")[1]} / ${women[i].name.split(" ")[1]}`, [men[i].id, women[i].id], { seed: i + 1 });
    for (let i = 0; i < 6; i++) await enter(L, mens.id, `${men[6 + i * 2].name.split(" ")[1]} / ${men[7 + i * 2].name.split(" ")[1]}`, [men[6 + i * 2].id, men[7 + i * 2].id], { seed: i + 1 });
    ok(await generateFixtures(A.client, mixed.id), "mixed fixtures");
    ok(await generateFixtures(A.client, mens.id), "mens fixtures");
    ok(await autoScheduleCompetition(A.client, mixed.id, { startDate: daysFromNow(-1), endDate: daysFromNow(5), roundPerDate: true }), "mixed schedule");
    ok(await autoScheduleCompetition(A.client, mens.id, { startDate: daysFromNow(-1), endDate: daysFromNow(4), roundPerDate: true }), "mens schedule");
    // day 1 is played; day 2 (today/tomorrow) is upcoming with one match live; men's has one forfeit
    const mm = must(await S.client.from("matches").select("id").eq("competition_id", mens.id).eq("status", "scheduled").not("entrant1_id", "is", null).not("entrant2_id", "is", null).order("scheduled_at").limit(1), "mm");
    if (mm[0]) ok(await recordForfeit(A.client, mm[0].id, 2, "Pair withdrew — injury"), "forfeit");
    await playUntil(S.client, mixed.id, nowIso(), 1);
    await playUntil(S.client, mens.id, nowIso());
    await A.client.from("announcements").insert([
      { league_id: L.id, organization_id: L.org, title: "Island Paddle Co. demo booth", body: "Try the new Pro series paddles at the Island Paddle booth beside Court 1 all weekend.", sponsor_id: title, pinned: true, published_at: new Date(Date.now() - 864e5).toISOString(), created_by: A.id },
      { league_id: L.id, organization_id: L.org, title: "Check-in opens at 7:30 AM", body: "Please check in at the tournament desk at least 30 minutes before your first match.", published_at: new Date(Date.now() - 2 * 864e5).toISOString(), event_at: new Date(Date.now() + 864e5).toISOString(), event_location: "IT Park Paddle Hub", created_by: A.id },
    ]);
    log("3/4 cebu-pickleball-open");
  }

  /* ============================================ 4. corporate volleyball (private) */
  {
    const L = await league(A.client, {
      name: "TechCorp Volleyball League",
      slug: "techcorp-volleyball",
      organizer_name: "TechCorp Employee Sports Club",
      organization_kind: "company",
      description: "Inter-department volleyball for TechCorp employees. Private to staff and their families.",
      category_key: "corporate",
      category_label: "Corporate",
      business_model: "free",
      primary_color: "#3a0ca3",
      secondary_color: "#4cc9f0",
      location: "TechCorp Campus, Taguig",
      visibility: "private",
      publish: true,
      season_name: "Q4 2026",
      settings: { requireWaiverBeforePlay: false, captainsCanCreateTeams: false, publicShowsRosters: false, publicShowsPlayerStats: false },
      eligibility: [{ kind: "employee", label: "Active TechCorp employee", requires_proof: false, config: { domain: "techcorp.example" } }],
      sports: [{ sport_key: "volleyball", name: "Volleyball", config: { bestOf: 3, setPoints: 25, finalSetPoints: 15 }, competitions: [{ name: "Inter-department", entrant_type: "team", format: "round_robin", rules: { rounds: 2, matchMinutes: 60, rosterMax: 12 } }] }],
      venues: [{ name: "TechCorp Wellness Center", address: "BGC, Taguig", courts: ["Volleyball Court"] }],
    });
    await grant(L, S.id, "scorekeeper");
    await grant(L, R.id, "referee");
    const comp = await competition(L, "Inter-department");
    for (const dept of ["Engineering", "Sales", "Finance", "People Ops"]) {
      const tid = await team(L, dept, { affiliation: `TechCorp ${dept}` });
      const ids: string[] = [];
      for (let j = 0; j < 8; j++) {
        const g = j % 2 ? "female" : "male";
        ids.push(await createPlayer(L, { ...personName(g), gender: g, jersey: String(j + 1) }));
      }
      await enter(L, comp.id, dept, ids, { teamId: tid });
      await clearPlayers(L, ids.map((id) => ({ id, name: dept, evidence: "Employee ID verified by HR" })));
    }
    ok(await generateFixtures(A.client, comp.id), "fixtures");
    ok(await autoScheduleCompetition(A.client, comp.id, { startDate: daysFromNow(-14), endDate: daysFromNow(28), weekdays: [3], roundPerDate: true }), "schedule");
    await playUntil(S.client, comp.id, nowIso());
    log("4/4 techcorp-volleyball (private)");
  }

  // the alumni league's group stage → playoffs (only once every group match is official)
  const alumni = must(await admin.from("leagues").select("id").eq("slug", "san-lorenzo-alumni-games").single(), "alumni");
  const bb = must(await admin.from("competitions").select("id").eq("league_id", alumni.id).eq("name", "Batch Cup").single(), "bb");
  const pending = must(await admin.from("matches").select("id").eq("competition_id", bb.id).in("status", ["scheduled", "in_progress", "completed"]), "p");
  if (!pending.length) {
    const r = await generatePlayoffs(A.client, bb.id, null);
    if (r.ok) log("alumni basketball playoffs generated");
  }

  console.timeEnd("seed");
  console.log("\nDemo accounts (password: password123): admin@, organizer@, captain@, scorer@, referee@, player@demo.local");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
