"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { friendlyError, type ActionResult } from "@/lib/utils";
import { isFile, uploadFile } from "@/app/dashboard/_lib/upload";

type Prev = ActionResult<unknown> | undefined;
const opt = (max: number) => z.string().trim().max(max).optional().transform((v) => (v ? v : null));
const first = (e: z.ZodError) => e.issues[0]?.message ?? "Check the form";

/** Loads the team with the user-bound client and confirms (UI-level) that the user may manage it. RLS enforces it again on every write. */
async function teamFor(teamId: string) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { error: "Not signed in" as const };
  const { data: team } = await supabase.from("teams").select("id, name, league_id, organization_id").eq("id", teamId).maybeSingle();
  if (!team) return { error: "Team not found" as const };
  const { data: can } = await supabase.rpc("can_manage_team", { p_team: teamId });
  if (!can) return { error: "Only the team captain or league staff can do that." as const };
  return { supabase, user, team };
}

function done(teamId: string, message?: string): ActionResult {
  revalidatePath(`/team/${teamId}`);
  return { ok: true, message };
}

/* ---------------- team profile ---------------- */
const teamSchema = z.object({
  team_id: z.uuid(),
  name: z.string().trim().min(2, "Team name is too short").max(80),
  short_name: opt(12),
  primary_color: z.union([z.literal(""), z.string().regex(/^#[0-9a-fA-F]{6}$/, "Pick a valid colour")]).optional().transform((v) => (v ? v : null)),
  affiliation: opt(120),
});

export async function updateTeam(_: Prev, fd: FormData): Promise<ActionResult> {
  const parsed = teamSchema.safeParse(Object.fromEntries(["team_id", "name", "short_name", "primary_color", "affiliation"].map((k) => [k, fd.get(k) ?? undefined])));
  if (!parsed.success) return { ok: false, error: first(parsed.error) };
  const ctx = await teamFor(parsed.data.team_id);
  if ("error" in ctx) return { ok: false, error: ctx.error! };
  const { team_id, ...patch } = parsed.data;
  const update: { name: string; short_name: string | null; primary_color: string | null; affiliation: string | null; logo_url?: string | null } = patch;
  const logo = fd.get("logo");
  if (isFile(logo)) {
    const up = await uploadFile(ctx.supabase, "public-assets", `${ctx.team.league_id}/teams/${team_id}`, logo, "image");
    if (!up.ok) return { ok: false, error: up.error };
    update.logo_url = up.publicUrl ?? null;
  }
  const { error } = await ctx.supabase.from("teams").update(update).eq("id", team_id);
  if (error) return { ok: false, error: friendlyError(error) };
  return done(team_id, "Team profile saved");
}

/* ---------------- registration ---------------- */
const registerSchema = z.object({ team_id: z.uuid(), competition_id: z.uuid(), copy_from: z.union([z.literal(""), z.uuid()]).optional() });

export async function registerTeam(_: Prev, fd: FormData): Promise<ActionResult> {
  const parsed = registerSchema.safeParse({ team_id: fd.get("team_id"), competition_id: fd.get("competition_id"), copy_from: fd.get("copy_from") ?? undefined });
  if (!parsed.success) return { ok: false, error: first(parsed.error) };
  const ctx = await teamFor(parsed.data.team_id);
  if ("error" in ctx) return { ok: false, error: ctx.error! };
  const { supabase, user, team } = ctx;
  const { data: comp } = await supabase.from("competitions").select("id, status, entrant_type, registration_deadline, registration_opens_at, league_id, organization_id").eq("id", parsed.data.competition_id).maybeSingle();
  if (!comp || comp.league_id !== team.league_id) return { ok: false, error: "Competition not found" };
  if (comp.status !== "registration") return { ok: false, error: "Registration for this competition is closed." };
  if (comp.entrant_type !== "team") return { ok: false, error: "This competition is for individual players or pairs." };
  if (comp.registration_deadline && new Date(comp.registration_deadline) < new Date()) return { ok: false, error: "The registration deadline has passed." };
  if (comp.registration_opens_at && new Date(comp.registration_opens_at) > new Date()) return { ok: false, error: "Registration hasn't opened yet." };
  const { data: entrant, error } = await supabase
    .from("entrants")
    .insert({ competition_id: comp.id, team_id: team.id, name: team.name, status: "pending", created_by: user.id, league_id: comp.league_id, organization_id: comp.organization_id })
    .select("id")
    .single();
  if (error) return { ok: false, error: friendlyError(error) };
  let copied = 0;
  let skipped = 0;
  if (parsed.data.copy_from) {
    const { data: src } = await supabase.from("entrant_players").select("player_id, jersey_number, is_captain").eq("entrant_id", parsed.data.copy_from);
    for (const r of src ?? []) {
      const { error: e } = await supabase.from("entrant_players").insert({ entrant_id: entrant.id, player_id: r.player_id, jersey_number: r.jersey_number, is_captain: r.is_captain, league_id: comp.league_id, organization_id: comp.organization_id, competition_id: comp.id });
      if (e) skipped++;
      else copied++;
    }
  }
  revalidatePath(`/team/${team.id}`);
  return { ok: true, message: `Registered — awaiting organizer approval${copied ? ` · ${copied} players copied` : ""}${skipped ? ` · ${skipped} skipped (already on another entry or roster full)` : ""}` };
}

export async function withdrawEntry(_: Prev, fd: FormData): Promise<ActionResult> {
  const teamId = String(fd.get("team_id") ?? "");
  const entrantId = z.uuid().safeParse(fd.get("entrant_id"));
  if (!entrantId.success) return { ok: false, error: "Invalid entry" };
  const ctx = await teamFor(teamId);
  if ("error" in ctx) return { ok: false, error: ctx.error! };
  const { error } = await ctx.supabase.from("entrants").update({ status: "withdrawn" }).eq("id", entrantId.data).eq("team_id", teamId);
  if (error) return { ok: false, error: friendlyError(error) };
  return done(teamId, "Entry withdrawn");
}

/* ---------------- roster ---------------- */
async function entrantFor(supabase: Awaited<ReturnType<typeof createClient>>, entrantId: string, teamId: string) {
  const { data } = await supabase.from("entrants").select("id, team_id, league_id, organization_id, competition_id").eq("id", entrantId).maybeSingle();
  return data && data.team_id === teamId ? data : null;
}

const addExistingSchema = z.object({ team_id: z.uuid(), entrant_id: z.uuid(), player_id: z.uuid(), jersey_number: opt(4) });

export async function addExistingPlayer(_: Prev, fd: FormData): Promise<ActionResult> {
  const parsed = addExistingSchema.safeParse({ team_id: fd.get("team_id"), entrant_id: fd.get("entrant_id"), player_id: fd.get("player_id"), jersey_number: fd.get("jersey_number") ?? undefined });
  if (!parsed.success) return { ok: false, error: "Choose a player to add" };
  const ctx = await teamFor(parsed.data.team_id);
  if ("error" in ctx) return { ok: false, error: ctx.error! };
  const e = await entrantFor(ctx.supabase, parsed.data.entrant_id, parsed.data.team_id);
  if (!e) return { ok: false, error: "Entry not found" };
  const { error } = await ctx.supabase.from("entrant_players").insert({
    entrant_id: e.id, player_id: parsed.data.player_id, jersey_number: parsed.data.jersey_number, league_id: e.league_id, organization_id: e.organization_id, competition_id: e.competition_id,
  });
  if (error) return { ok: false, error: friendlyError(error) };
  return done(parsed.data.team_id, "Player added to the roster");
}

const createPlayerSchema = z.object({
  team_id: z.uuid(),
  entrant_id: z.uuid(),
  first_name: z.string().trim().min(1, "First name is required").max(60),
  last_name: z.string().trim().min(1, "Last name is required").max(60),
  gender: z.enum(["male", "female", "other", ""]).optional().transform((v) => (v ? v : null)),
  email: z.union([z.literal(""), z.email("Enter a valid email")]).optional().transform((v) => (v ? v.toLowerCase() : null)),
  jersey_number: opt(4),
  graduation_batch: z.union([z.literal(""), z.coerce.number().int().min(1900).max(2100)]).optional().transform((v) => (v === "" || v === undefined ? null : v)),
  invite: z.boolean(),
});

export async function createPlayer(_: Prev, fd: FormData): Promise<ActionResult<{ inviteToken?: string; playerName: string }>> {
  const parsed = createPlayerSchema.safeParse({
    team_id: fd.get("team_id"), entrant_id: fd.get("entrant_id"), first_name: fd.get("first_name"), last_name: fd.get("last_name"),
    gender: fd.get("gender") ?? undefined, email: fd.get("email") ?? undefined, jersey_number: fd.get("jersey_number") ?? undefined,
    graduation_batch: fd.get("graduation_batch") ?? undefined, invite: fd.get("invite") === "on",
  });
  if (!parsed.success) return { ok: false, error: first(parsed.error) };
  const v = parsed.data;
  if (v.invite && !v.email) return { ok: false, error: "Add the player's email to send an invitation." };
  const ctx = await teamFor(v.team_id);
  if ("error" in ctx) return { ok: false, error: ctx.error! };
  const { supabase, user, team } = ctx;
  const e = await entrantFor(supabase, v.entrant_id, v.team_id);
  if (!e) return { ok: false, error: "Entry not found" };

  const { data: player, error } = await supabase
    .from("players")
    .insert({ league_id: team.league_id, organization_id: team.organization_id, first_name: v.first_name, last_name: v.last_name, gender: v.gender, graduation_batch: v.graduation_batch, jersey_number: v.jersey_number, created_by: user.id })
    .select("id")
    .single();
  if (error) return { ok: false, error: friendlyError(error) };

  if (v.email) {
    const { error: ce } = await supabase.from("player_contacts").insert({ player_id: player.id, league_id: team.league_id, organization_id: team.organization_id, email: v.email });
    // NB: captains cannot delete players (no RLS delete policy), so a duplicate email leaves an
    // unrostered player identity behind; staff can merge/delete it.
    if (ce) return { ok: false, error: ce.code === "23505" ? "A player with this email already exists in this league — search for them by name and add the existing player instead." : friendlyError(ce) };
  }
  const { error: re } = await supabase.from("entrant_players").insert({ entrant_id: e.id, player_id: player.id, jersey_number: v.jersey_number, league_id: e.league_id, organization_id: e.organization_id, competition_id: e.competition_id });
  if (re) return { ok: false, error: `Player created, but could not be added to the roster: ${friendlyError(re)}` };

  let inviteToken: string | undefined;
  if (v.invite && v.email) {
    const { data: inv, error: ie } = await supabase
      .from("invitations")
      .insert({ league_id: team.league_id, organization_id: team.organization_id, email: v.email, role: "player", player_id: player.id, team_id: team.id, invited_by: user.id })
      .select("token")
      .single();
    if (ie) return { ok: false, error: `Player added, but the invitation failed: ${friendlyError(ie)}` };
    inviteToken = inv.token;
  }
  revalidatePath(`/team/${team.id}`);
  return { ok: true, message: `${v.first_name} ${v.last_name} added`, data: { inviteToken, playerName: `${v.first_name} ${v.last_name}` } };
}

const inviteSchema = z.object({ team_id: z.uuid(), player_id: z.uuid(), email: z.email("Enter a valid email").transform((s) => s.toLowerCase()) });

export async function invitePlayer(_: Prev, fd: FormData): Promise<ActionResult<{ inviteToken: string }>> {
  const parsed = inviteSchema.safeParse({ team_id: fd.get("team_id"), player_id: fd.get("player_id"), email: fd.get("email") });
  if (!parsed.success) return { ok: false, error: first(parsed.error) };
  const ctx = await teamFor(parsed.data.team_id);
  if ("error" in ctx) return { ok: false, error: ctx.error! };
  const { supabase, user, team } = ctx;
  const { data: p } = await supabase.from("players").select("id, user_id, league_id").eq("id", parsed.data.player_id).maybeSingle();
  if (!p || p.league_id !== team.league_id) return { ok: false, error: "Player not found" };
  if (p.user_id) return { ok: false, error: "This player already has an account linked." };
  // keep the contact email in sync for unclaimed players (allowed for their captains)
  const { data: existing } = await supabase.from("player_contacts").select("player_id, email").eq("player_id", p.id).maybeSingle();
  if (!existing) await supabase.from("player_contacts").insert({ player_id: p.id, league_id: team.league_id, organization_id: team.organization_id, email: parsed.data.email });
  else if (!existing.email) await supabase.from("player_contacts").update({ email: parsed.data.email }).eq("player_id", p.id);
  const { data: inv, error } = await supabase
    .from("invitations")
    .insert({ league_id: team.league_id, organization_id: team.organization_id, email: parsed.data.email, role: "player", player_id: p.id, team_id: team.id, invited_by: user.id })
    .select("token")
    .single();
  if (error) return { ok: false, error: friendlyError(error) };
  revalidatePath(`/team/${team.id}`);
  return { ok: true, message: "Invitation created — share the link with the player", data: { inviteToken: inv.token } };
}

const rosterEntrySchema = z.object({ team_id: z.uuid(), entrant_id: z.uuid(), player_id: z.uuid(), jersey_number: opt(4), is_captain: z.boolean() });

export async function updateRosterEntry(_: Prev, fd: FormData): Promise<ActionResult> {
  const parsed = rosterEntrySchema.safeParse({ team_id: fd.get("team_id"), entrant_id: fd.get("entrant_id"), player_id: fd.get("player_id"), jersey_number: fd.get("jersey_number") ?? undefined, is_captain: fd.get("is_captain") === "on" });
  if (!parsed.success) return { ok: false, error: first(parsed.error) };
  const ctx = await teamFor(parsed.data.team_id);
  if ("error" in ctx) return { ok: false, error: ctx.error! };
  if (!(await entrantFor(ctx.supabase, parsed.data.entrant_id, parsed.data.team_id))) return { ok: false, error: "Entry not found" };
  const { error } = await ctx.supabase.from("entrant_players").update({ jersey_number: parsed.data.jersey_number, is_captain: parsed.data.is_captain })
    .eq("entrant_id", parsed.data.entrant_id).eq("player_id", parsed.data.player_id);
  if (error) return { ok: false, error: friendlyError(error) };
  return done(parsed.data.team_id, "Roster updated");
}

export async function removeFromRoster(_: Prev, fd: FormData): Promise<ActionResult> {
  const parsed = z.object({ team_id: z.uuid(), entrant_id: z.uuid(), player_id: z.uuid() }).safeParse({ team_id: fd.get("team_id"), entrant_id: fd.get("entrant_id"), player_id: fd.get("player_id") });
  if (!parsed.success) return { ok: false, error: first(parsed.error) };
  const ctx = await teamFor(parsed.data.team_id);
  if ("error" in ctx) return { ok: false, error: ctx.error! };
  if (!(await entrantFor(ctx.supabase, parsed.data.entrant_id, parsed.data.team_id))) return { ok: false, error: "Entry not found" };
  const { error, count } = await ctx.supabase.from("entrant_players").delete({ count: "exact" }).eq("entrant_id", parsed.data.entrant_id).eq("player_id", parsed.data.player_id);
  if (error) return { ok: false, error: friendlyError(error) };
  if (!count) return { ok: false, error: "Could not remove the player (no permission or already removed)." };
  return done(parsed.data.team_id, "Player removed from the roster");
}

/* ---------------- eligibility ---------------- */
const eligSchema = z.object({ team_id: z.uuid(), player_id: z.uuid(), rule_id: z.uuid(), evidence: z.string().trim().min(2, "Describe the proof (e.g. batch, ID number)").max(2000) });

export async function submitTeamEligibility(_: Prev, fd: FormData): Promise<ActionResult> {
  const parsed = eligSchema.safeParse({ team_id: fd.get("team_id"), player_id: fd.get("player_id"), rule_id: fd.get("rule_id"), evidence: fd.get("evidence") });
  if (!parsed.success) return { ok: false, error: first(parsed.error) };
  const ctx = await teamFor(parsed.data.team_id);
  if ("error" in ctx) return { ok: false, error: ctx.error! };
  const { supabase, user, team } = ctx;
  let evidence_path: string | undefined;
  const file = fd.get("file");
  if (isFile(file)) {
    const up = await uploadFile(supabase, "private-documents", `${team.league_id}/${parsed.data.player_id}`, file, "document", 10 * 1024 * 1024);
    if (!up.ok) return { ok: false, error: up.error };
    evidence_path = up.path;
  }
  const r = await upsertEligibility(supabase, { league_id: team.league_id, organization_id: team.organization_id, player_id: parsed.data.player_id, rule_id: parsed.data.rule_id, evidence: parsed.data.evidence, evidence_path, user_id: user.id });
  if (!r.ok) return r;
  return done(team.id, "Eligibility submitted for review");
}

/** Insert (elig_submit) or re-submit a non-approved record (elig_resubmit). */
async function upsertEligibility(
  supabase: Awaited<ReturnType<typeof createClient>>,
  v: { league_id: string; organization_id: string; player_id: string; rule_id: string; evidence: string; evidence_path?: string; user_id: string },
): Promise<ActionResult> {
  const { data: existing } = await supabase.from("player_eligibility").select("id, status").eq("player_id", v.player_id).eq("rule_id", v.rule_id).maybeSingle();
  if (existing?.status === "approved") return { ok: false, error: "Already approved — nothing to submit." };
  if (existing) {
    const { error, count } = await supabase.from("player_eligibility").update({ status: "pending", evidence: v.evidence, ...(v.evidence_path ? { evidence_path: v.evidence_path } : {}), submitted_by: v.user_id, reviewed_by: null, reviewed_at: null, review_note: "" }, { count: "exact" }).eq("id", existing.id);
    if (error) return { ok: false, error: friendlyError(error) };
    if (!count) return { ok: false, error: "You can't update this submission." };
    return { ok: true };
  }
  const { error } = await supabase.from("player_eligibility").insert({ league_id: v.league_id, organization_id: v.organization_id, player_id: v.player_id, rule_id: v.rule_id, status: "pending", evidence: v.evidence, evidence_path: v.evidence_path ?? null, submitted_by: v.user_id });
  if (error) return { ok: false, error: friendlyError(error) };
  return { ok: true };
}

/* ---------------- announcements ---------------- */
const annSchema = z.object({ team_id: z.uuid(), title: z.string().trim().min(3, "Add a title").max(140), body: z.string().trim().max(4000).default("") });

export async function postTeamAnnouncement(_: Prev, fd: FormData): Promise<ActionResult> {
  const parsed = annSchema.safeParse({ team_id: fd.get("team_id"), title: fd.get("title"), body: fd.get("body") ?? "" });
  if (!parsed.success) return { ok: false, error: first(parsed.error) };
  const ctx = await teamFor(parsed.data.team_id);
  if ("error" in ctx) return { ok: false, error: ctx.error! };
  const { supabase, user, team } = ctx;
  const { error } = await supabase.from("announcements").insert({
    league_id: team.league_id, organization_id: team.organization_id, scope: "team", team_id: team.id, title: parsed.data.title, body: parsed.data.body,
    is_public: false, created_by: user.id, published_at: new Date().toISOString(),
  });
  if (error) return { ok: false, error: friendlyError(error) };
  return done(team.id, "Announcement posted to your team");
}
