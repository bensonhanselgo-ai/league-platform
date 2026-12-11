"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { canManageSport, requireStaff } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { generateFixtures, generatePlayoffs } from "@/lib/services/fixtures";
import { recordForfeit } from "@/lib/services/scoring";
import { friendlyError, type ActionResult } from "@/lib/utils";

async function loadComp(slug: string, competitionId: string) {
  const ctx = await requireStaff(slug);
  const supabase = await createClient();
  const { data: comp } = await supabase.from("competitions").select("id, league_id, organization_id, sport_id, entrant_type, name").eq("id", competitionId).maybeSingle();
  if (!comp || comp.league_id !== ctx.league.id || !canManageSport(ctx.access, comp.sport_id)) return { ...ctx, supabase, comp: null };
  return { ...ctx, supabase, comp };
}

function revalidate(slug: string, competitionId: string) {
  revalidatePath(`/manage/${slug}`, "layout");
  revalidatePath(`/manage/${slug}/competitions/${competitionId}`);
  revalidatePath(`/l/${slug}`, "layout");
}

const NOT_FOUND = { ok: false as const, error: "Competition not found or not yours to manage." };

/* ------------------------------------------------------------------ entrants */
export async function setEntrantStatus(slug: string, competitionId: string, entrantId: string, status: "approved" | "rejected" | "withdrawn" | "pending"): Promise<ActionResult> {
  if (!["approved", "rejected", "withdrawn", "pending"].includes(status)) return { ok: false, error: "Invalid status" };
  const { supabase, comp } = await loadComp(slug, competitionId);
  if (!comp) return NOT_FOUND;
  const { error } = await supabase.from("entrants").update({ status }).eq("id", entrantId).eq("competition_id", competitionId);
  if (error) return { ok: false, error: friendlyError(error) };
  revalidate(slug, competitionId);
  return { ok: true, message: { approved: "Entry approved", rejected: "Entry rejected", withdrawn: "Entry withdrawn", pending: "Moved back to pending" }[status] };
}

const entrantUpdates = z
  .array(
    z.object({
      id: z.uuid(),
      seed: z.number().int().min(1).max(999).nullable().optional(),
      division_id: z.uuid().nullable().optional(),
      group_label: z.string().trim().max(10).nullable().optional(),
    }),
  )
  .max(500);

/** Batch update of seeds, divisions and group labels. */
export async function updateEntrants(slug: string, competitionId: string, updates: unknown): Promise<ActionResult> {
  const parsed = entrantUpdates.safeParse(updates);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid changes" };
  const { supabase, comp } = await loadComp(slug, competitionId);
  if (!comp) return NOT_FOUND;
  for (const u of parsed.data) {
    const patch: { seed?: number | null; division_id?: string | null; group_label?: string | null } = {};
    if (u.seed !== undefined) patch.seed = u.seed;
    if (u.division_id !== undefined) patch.division_id = u.division_id;
    if (u.group_label !== undefined) patch.group_label = u.group_label ? u.group_label.toUpperCase() : null;
    if (!Object.keys(patch).length) continue;
    const { error } = await supabase.from("entrants").update(patch).eq("id", u.id).eq("competition_id", competitionId);
    if (error) return { ok: false, error: friendlyError(error) };
  }
  revalidate(slug, competitionId);
  return { ok: true, message: "Entries updated" };
}

const addEntrantInput = z.discriminatedUnion("mode", [
  z.object({ mode: z.literal("team"), teamId: z.uuid(), playerIds: z.array(z.uuid()).max(100), divisionId: z.uuid().nullable() }),
  z.object({ mode: z.literal("players"), playerIds: z.array(z.uuid()).min(1, "Choose at least one player").max(2), name: z.string().trim().max(120), divisionId: z.uuid().nullable() }),
]);

/** Staff adds an approved entry directly: an existing team, or one/two individual players. */
export async function addEntrant(slug: string, competitionId: string, input: unknown): Promise<ActionResult> {
  const parsed = addEntrantInput.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Check the form" };
  const { supabase, comp, league, access } = await loadComp(slug, competitionId);
  if (!comp) return NOT_FOUND;
  const v = parsed.data;
  let name: string;
  let teamId: string | null = null;
  if (v.mode === "team") {
    if (comp.entrant_type !== "team") return { ok: false, error: "This competition takes individual entries." };
    const { data: team } = await supabase.from("teams").select("id, name").eq("id", v.teamId).eq("league_id", league.id).single();
    if (!team) return { ok: false, error: "Team not found" };
    name = team.name;
    teamId = team.id;
  } else {
    if (comp.entrant_type === "team") return { ok: false, error: "This competition takes team entries." };
    const need = comp.entrant_type === "singles" ? 1 : 2;
    if (v.playerIds.length !== need) return { ok: false, error: `Choose ${need} player${need === 1 ? "" : "s"}.` };
    const { data: players } = await supabase.from("players").select("id, first_name, last_name").in("id", v.playerIds).eq("league_id", league.id);
    if ((players ?? []).length !== need) return { ok: false, error: "Player not found" };
    const ordered = v.playerIds.map((id) => players!.find((p) => p.id === id)!);
    name = v.name || (need === 1 ? `${ordered[0].first_name} ${ordered[0].last_name}` : ordered.map((p) => p.last_name).join(" / "));
  }
  const { data: entrant, error } = await supabase
    .from("entrants")
    .insert({ competition_id: competitionId, league_id: league.id, organization_id: league.organization_id, name, team_id: teamId, status: "approved", division_id: v.divisionId, created_by: access.user!.id })
    .select("id")
    .single();
  if (error) return { ok: false, error: friendlyError(error) };
  if (v.playerIds.length) {
    const { error: rErr } = await supabase
      .from("entrant_players")
      .insert(v.playerIds.map((pid) => ({ entrant_id: entrant.id, player_id: pid, competition_id: competitionId, league_id: league.id, organization_id: league.organization_id })));
    if (rErr) {
      await supabase.from("entrants").delete().eq("id", entrant.id);
      return { ok: false, error: friendlyError(rErr) };
    }
  }
  revalidate(slug, competitionId);
  return { ok: true, message: `${name} added` };
}

/* ------------------------------------------------------------------ fixtures */
export async function generateFixturesAction(slug: string, competitionId: string): Promise<ActionResult> {
  const { supabase, comp } = await loadComp(slug, competitionId);
  if (!comp) return NOT_FOUND;
  const r = await generateFixtures(supabase, competitionId);
  if (!r.ok) return r;
  revalidate(slug, competitionId);
  revalidatePath(`/manage/${slug}/schedule`);
  return { ok: true, message: `Generated ${r.data.matches} matches${r.data.stages > 1 ? ` in ${r.data.stages} divisions` : ""}` };
}

export async function resetStage(slug: string, competitionId: string, stageId: string): Promise<ActionResult> {
  const { supabase, comp } = await loadComp(slug, competitionId);
  if (!comp) return NOT_FOUND;
  const { data: st } = await supabase.from("stages").select("id, competition_id").eq("id", stageId).single();
  if (!st || st.competition_id !== competitionId) return { ok: false, error: "Stage not found" };
  const { error } = await supabase.rpc("delete_stage", { p_stage: stageId });
  if (error) return { ok: false, error: friendlyError(error) };
  // a fully reset competition goes back to registration
  const { count } = await supabase.from("stages").select("id", { count: "exact", head: true }).eq("competition_id", competitionId);
  if (!count) await supabase.from("competitions").update({ status: "registration" }).eq("id", competitionId);
  revalidate(slug, competitionId);
  revalidatePath(`/manage/${slug}/schedule`);
  return { ok: true, message: "Stage reset — fixtures removed" };
}

export async function generatePlayoffsAction(slug: string, competitionId: string, divisionId: string | null): Promise<ActionResult> {
  const { supabase, comp } = await loadComp(slug, competitionId);
  if (!comp) return NOT_FOUND;
  const r = await generatePlayoffs(supabase, competitionId, divisionId);
  if (!r.ok) return r;
  revalidate(slug, competitionId);
  return { ok: true, message: `Playoffs created (${r.data.matches} matches)` };
}

/* ------------------------------------------------------------------ match status */
const ALLOWED: Record<string, string[]> = {
  postponed: ["scheduled"],
  cancelled: ["scheduled", "postponed"],
  scheduled: ["postponed", "cancelled"],
};

/** Direct status change for the transitions the DB allows outside the result workflow. */
export async function setMatchStatus(slug: string, matchId: string, status: "scheduled" | "postponed" | "cancelled"): Promise<ActionResult> {
  const { league, access } = await requireStaff(slug);
  if (!ALLOWED[status]) return { ok: false, error: "Invalid status" };
  const supabase = await createClient();
  const { data: m } = await supabase.from("matches").select("id, status, league_id, sport_id, competition_id").eq("id", matchId).single();
  if (!m || m.league_id !== league.id || !canManageSport(access, m.sport_id)) return { ok: false, error: "Match not found" };
  if (!ALLOWED[status].includes(m.status)) return { ok: false, error: `A ${m.status.replace("_", " ")} match can't be set to ${status}.` };
  const { error } = await supabase.from("matches").update({ status }).eq("id", matchId);
  if (error) return { ok: false, error: friendlyError(error) };
  revalidate(slug, m.competition_id);
  revalidatePath(`/manage/${slug}/schedule`);
  return { ok: true, message: { scheduled: "Match restored", postponed: "Match postponed", cancelled: "Match cancelled" }[status] };
}

export async function forfeitMatch(slug: string, matchId: string, side: 1 | 2, reason: string): Promise<ActionResult> {
  const { league, access } = await requireStaff(slug);
  if (side !== 1 && side !== 2) return { ok: false, error: "Choose which side forfeited" };
  const supabase = await createClient();
  const { data: m } = await supabase.from("matches").select("id, league_id, sport_id, competition_id").eq("id", matchId).single();
  if (!m || m.league_id !== league.id || !canManageSport(access, m.sport_id)) return { ok: false, error: "Match not found" };
  const r = await recordForfeit(supabase, matchId, side, reason.trim().slice(0, 500) || "Forfeit");
  if (!r.ok) return r;
  revalidate(slug, m.competition_id);
  revalidatePath(`/manage/${slug}/schedule`);
  return { ok: true, message: "Forfeit recorded" };
}
