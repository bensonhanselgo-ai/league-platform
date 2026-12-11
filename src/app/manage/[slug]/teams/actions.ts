"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { checkbox, formObject, optInt, optText, optUuid, reqText, staffAction, zodError } from "@/components/manage/people/guard";
import { inviteOrGrant } from "@/lib/services/invitations";
import { friendlyError, type ActionResult } from "@/lib/utils";

const teamSchema = z.object({
  name: reqText(80),
  short_name: optText(12),
  primary_color: z.preprocess((v) => (v === "" ? null : v), z.string().regex(/^#[0-9a-fA-F]{6}$/, "Use a hex colour").nullable()),
  logo_url: optText(1000),
  graduation_batch: optInt.refine((v) => v === null || (v >= 1900 && v <= 2100), "Enter a 4-digit year"),
  affiliation: optText(120),
});

function paths(slug: string, teamId?: string) {
  revalidatePath(`/manage/${slug}/teams`);
  if (teamId) revalidatePath(`/manage/${slug}/teams/${teamId}`);
}

export async function createTeam(slug: string, fd: FormData): Promise<ActionResult<{ id: string }>> {
  const g = await staffAction(slug);
  if (!g.ok) return g;
  const parsed = teamSchema.safeParse(formObject(fd));
  if (!parsed.success) return zodError(parsed.error);
  const { data, error } = await g.supabase
    .from("teams")
    .insert({ ...parsed.data, league_id: g.league.id, organization_id: g.league.organization_id, created_by: g.access.user!.id })
    .select("id")
    .single();
  if (error) return { ok: false, error: error.code === "23505" ? "A team with this name already exists in the league." : friendlyError(error) };
  paths(slug);
  return { ok: true, data: { id: data.id }, message: "Team created" };
}

export async function updateTeam(slug: string, teamId: string, fd: FormData): Promise<ActionResult> {
  const g = await staffAction(slug);
  if (!g.ok) return g;
  const parsed = teamSchema.safeParse(formObject(fd));
  if (!parsed.success) return zodError(parsed.error);
  const { error } = await g.supabase.from("teams").update(parsed.data).eq("id", teamId).eq("league_id", g.league.id);
  if (error) return { ok: false, error: error.code === "23505" ? "A team with this name already exists in the league." : friendlyError(error) };
  // keep the entrant names in sync for registered competitions
  await g.supabase.from("entrants").update({ name: parsed.data.name }).eq("team_id", teamId);
  paths(slug, teamId);
  return { ok: true, message: "Team updated" };
}

export async function deleteTeam(slug: string, teamId: string): Promise<ActionResult> {
  const g = await staffAction(slug);
  if (!g.ok) return g;
  const { data: entries } = await g.supabase.from("entrants").select("id").eq("team_id", teamId);
  const ids = (entries ?? []).map((e) => e.id);
  if (ids.length) {
    const list = ids.join(",");
    const { count: played } = await g.supabase
      .from("matches")
      .select("id", { count: "exact", head: true })
      .or(`entrant1_id.in.(${list}),entrant2_id.in.(${list})`)
      .in("status", ["finalized", "forfeit", "completed", "in_progress"]);
    if (played) return { ok: false, error: "This team has played matches; withdraw its entries instead of deleting it." };
  }
  const { error } = await g.supabase.from("teams").delete().eq("id", teamId).eq("league_id", g.league.id);
  if (error) return { ok: false, error: friendlyError(error) };
  revalidatePath(`/manage/${slug}/teams`);
  redirect(`/manage/${slug}/teams`);
}

/* ---------------------------------------------------------------- captain */

export async function assignCaptain(slug: string, teamId: string, fd: FormData): Promise<ActionResult<{ invitePath?: string }>> {
  const g = await staffAction(slug);
  if (!g.ok) return g;
  const parsed = z
    .object({ mode: z.enum(["player", "email"]), player_id: optUuid, email: z.preprocess((v) => (v === "" ? null : v), z.email("Enter a valid email").nullable()) })
    .safeParse(formObject(fd));
  if (!parsed.success) return zodError(parsed.error);
  const { mode, player_id, email } = parsed.data;
  let userId: string | null = null;
  if (mode === "player") {
    if (!player_id) return { ok: false, error: "Choose a player" };
    const { data: p } = await g.supabase.from("players").select("user_id").eq("id", player_id).eq("league_id", g.league.id).maybeSingle();
    if (!p?.user_id) return { ok: false, error: "That player has no linked account yet — invite them by email instead." };
    userId = p.user_id;
  } else if (!email) return { ok: false, error: "Enter an email address" };

  const r = await inviteOrGrant(g.supabase, {
    league: g.league,
    userId,
    email: mode === "email" ? email : null,
    role: "team_captain",
    scopeTeamId: teamId,
    setTeamCaptain: true,
  });
  if (!r.ok) return r;
  paths(slug, teamId);
  revalidatePath(`/manage/${slug}/roles`);
  if (r.data.mode === "granted") return { ok: true, message: "Captain assigned" };
  return { ok: true, data: { invitePath: r.data.path }, message: r.data.reused ? "An invitation already exists — link below" : "Invitation created — share the link" };
}

export async function removeCaptain(slug: string, teamId: string): Promise<ActionResult> {
  const g = await staffAction(slug);
  if (!g.ok) return g;
  const { data: team } = await g.supabase.from("teams").select("captain_user_id").eq("id", teamId).maybeSingle();
  const { error } = await g.supabase.from("teams").update({ captain_user_id: null }).eq("id", teamId);
  if (error) return { ok: false, error: friendlyError(error) };
  if (team?.captain_user_id) {
    await g.supabase.from("league_roles").delete().eq("league_id", g.league.id).eq("role", "team_captain").eq("scope_team_id", teamId).eq("user_id", team.captain_user_id);
  }
  paths(slug, teamId);
  return { ok: true, message: "Captain removed" };
}

/* ---------------------------------------------------------------- entries */

export async function registerTeam(slug: string, teamId: string, fd: FormData): Promise<ActionResult> {
  const g = await staffAction(slug);
  if (!g.ok) return g;
  const parsed = z.object({ competition_id: z.uuid("Choose a competition"), division_id: optUuid, approve: checkbox }).safeParse(formObject(fd));
  if (!parsed.success) return zodError(parsed.error);
  const { data: team } = await g.supabase.from("teams").select("name").eq("id", teamId).eq("league_id", g.league.id).maybeSingle();
  if (!team) return { ok: false, error: "Team not found" };
  const { error } = await g.supabase.from("entrants").insert({
    organization_id: g.league.organization_id,
    league_id: g.league.id,
    competition_id: parsed.data.competition_id,
    division_id: parsed.data.division_id,
    team_id: teamId,
    name: team.name,
    status: parsed.data.approve ? "approved" : "pending",
    created_by: g.access.user!.id,
  });
  if (error) {
    if (error.code === "23505" && error.message.includes("competition_id_name")) return { ok: false, error: "Another entry in this competition already uses this team's name." };
    return { ok: false, error: friendlyError(error) };
  }
  paths(slug, teamId);
  return { ok: true, message: "Team registered" };
}

export async function setEntrantStatus(slug: string, teamId: string, entrantId: string, status: "approved" | "rejected" | "withdrawn" | "pending"): Promise<ActionResult> {
  const g = await staffAction(slug);
  if (!g.ok) return g;
  const { error } = await g.supabase.from("entrants").update({ status }).eq("id", entrantId).eq("league_id", g.league.id);
  if (error) return { ok: false, error: friendlyError(error) };
  paths(slug, teamId);
  return { ok: true, message: `Entry ${status}` };
}

export async function deleteEntrant(slug: string, teamId: string, entrantId: string): Promise<ActionResult> {
  const g = await staffAction(slug);
  if (!g.ok) return g;
  const { count } = await g.supabase
    .from("matches")
    .select("id", { count: "exact", head: true })
    .or(`entrant1_id.eq.${entrantId},entrant2_id.eq.${entrantId}`);
  if (count) return { ok: false, error: "This entry already has fixtures. Withdraw it instead." };
  const { error } = await g.supabase.from("entrants").delete().eq("id", entrantId).eq("league_id", g.league.id);
  if (error) return { ok: false, error: friendlyError(error) };
  paths(slug, teamId);
  return { ok: true, message: "Entry removed" };
}

/* ---------------------------------------------------------------- roster */

export async function addRosterPlayer(slug: string, teamId: string, entrantId: string, fd: FormData): Promise<ActionResult> {
  const g = await staffAction(slug);
  if (!g.ok) return g;
  const parsed = z.object({ player_id: z.uuid("Choose a player"), jersey_number: optText(4), is_captain: checkbox }).safeParse(formObject(fd));
  if (!parsed.success) return zodError(parsed.error);
  const { data: entrant } = await g.supabase.from("entrants").select("competition_id").eq("id", entrantId).eq("league_id", g.league.id).maybeSingle();
  if (!entrant) return { ok: false, error: "Entry not found" };
  let jersey = parsed.data.jersey_number;
  if (!jersey) {
    const { data: p } = await g.supabase.from("players").select("jersey_number").eq("id", parsed.data.player_id).maybeSingle();
    jersey = p?.jersey_number ?? null;
  }
  const { error } = await g.supabase.from("entrant_players").insert({
    entrant_id: entrantId,
    player_id: parsed.data.player_id,
    competition_id: entrant.competition_id,
    league_id: g.league.id,
    organization_id: g.league.organization_id,
    jersey_number: jersey,
    is_captain: parsed.data.is_captain,
  });
  if (error) return { ok: false, error: error.code === "23505" && error.message.includes("pkey") ? "This player is already on the roster." : friendlyError(error) };
  paths(slug, teamId);
  return { ok: true, message: "Player added" };
}

export async function updateRosterPlayer(slug: string, teamId: string, entrantId: string, playerId: string, fd: FormData): Promise<ActionResult> {
  const g = await staffAction(slug);
  if (!g.ok) return g;
  const parsed = z.object({ jersey_number: optText(4) }).safeParse(formObject(fd));
  if (!parsed.success) return zodError(parsed.error);
  const { error } = await g.supabase.from("entrant_players").update({ jersey_number: parsed.data.jersey_number }).eq("entrant_id", entrantId).eq("player_id", playerId);
  if (error) return { ok: false, error: friendlyError(error) };
  paths(slug, teamId);
  return { ok: true, message: "Jersey number saved" };
}

export async function toggleRosterCaptain(slug: string, teamId: string, entrantId: string, playerId: string, value: boolean): Promise<ActionResult> {
  const g = await staffAction(slug);
  if (!g.ok) return g;
  const { error } = await g.supabase.from("entrant_players").update({ is_captain: value }).eq("entrant_id", entrantId).eq("player_id", playerId);
  if (error) return { ok: false, error: friendlyError(error) };
  paths(slug, teamId);
  return { ok: true, message: value ? "Marked as captain" : "Captain flag removed" };
}

export async function removeRosterPlayer(slug: string, teamId: string, entrantId: string, playerId: string): Promise<ActionResult> {
  const g = await staffAction(slug);
  if (!g.ok) return g;
  const { error } = await g.supabase.from("entrant_players").delete().eq("entrant_id", entrantId).eq("player_id", playerId);
  if (error) return { ok: false, error: friendlyError(error) };
  paths(slug, teamId);
  return { ok: true, message: "Player removed from roster" };
}
