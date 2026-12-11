"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import type { Database } from "@/lib/supabase/database.types";
import { friendlyError, type ActionResult } from "@/lib/utils";
import { isFile, uploadFile } from "@/app/dashboard/_lib/upload";

type Prev = ActionResult<unknown> | undefined;
const opt = (max: number) => z.string().trim().max(max).optional().transform((v) => (v ? v : null));
const first = (e: z.ZodError) => e.issues[0]?.message ?? "Check the form";
const val = (fd: FormData, k: string) => fd.get(k) ?? undefined;

async function leagueFor(slug: string) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { error: "Sign in to register." as const };
  const { data: league } = await supabase.from("leagues").select("id, slug, organization_id, settings, status").eq("slug", slug).maybeSingle();
  if (!league) return { error: "League not found" as const };
  return { supabase, user, league };
}

async function enabledRuleKinds(supabase: Awaited<ReturnType<typeof createClient>>, leagueId: string) {
  const { data } = await supabase.from("eligibility_rules").select("id, kind, label, requires_proof").eq("league_id", leagueId).eq("enabled", true);
  return data ?? [];
}

/* ---------------- my player profile ---------------- */
const profileSchema = z.object({
  slug: z.string().min(1),
  first_name: z.string().trim().min(1, "First name is required").max(60),
  last_name: z.string().trim().min(1, "Last name is required").max(60),
  gender: z.enum(["male", "female", "other", ""]).optional().transform((v) => (v ? v : null)),
  birth_date: z.union([z.literal(""), z.iso.date("Enter a valid date")]).optional().transform((v) => (v ? v : null)),
  phone: opt(40),
  graduation_batch: z.union([z.literal(""), z.coerce.number().int().min(1900).max(2100)]).optional().transform((v) => (v === "" || v === undefined ? null : v)),
  employee_id: opt(60),
  student_id: opt(60),
  member_id: opt(60),
});

export async function createMyPlayer(_: Prev, fd: FormData): Promise<ActionResult> {
  const parsed = profileSchema.safeParse(Object.fromEntries(["slug", "first_name", "last_name", "gender", "birth_date", "phone", "graduation_batch", "employee_id", "student_id", "member_id"].map((k) => [k, val(fd, k)])));
  if (!parsed.success) return { ok: false, error: first(parsed.error) };
  const ctx = await leagueFor(parsed.data.slug);
  if ("error" in ctx) return { ok: false, error: ctx.error! };
  const { supabase, user, league } = ctx;
  const v = parsed.data;
  const { data: player, error } = await supabase
    .from("players")
    .insert({ league_id: league.id, organization_id: league.organization_id, user_id: user.id, created_by: user.id, first_name: v.first_name, last_name: v.last_name, gender: v.gender, graduation_batch: v.graduation_batch })
    .select("id")
    .single();
  if (error) return { ok: false, error: friendlyError(error) };
  const { error: ce } = await supabase.from("player_contacts").insert({
    player_id: player.id, league_id: league.id, organization_id: league.organization_id, email: user.email ?? null, phone: v.phone, birth_date: v.birth_date,
    employee_id: v.employee_id, student_id: v.student_id, member_id: v.member_id,
  });
  if (ce) {
    revalidatePath(`/l/${league.slug}/register`);
    return { ok: false, error: ce.code === "23505" ? "Your profile was created, but a player with your email already exists in this league (probably added by a captain). Ask them to send you an invitation so the records can be linked." : friendlyError(ce) };
  }
  revalidatePath(`/l/${league.slug}/register`);
  revalidatePath("/dashboard");
  return { ok: true, message: "Player profile created" };
}

/* ---------------- individual registration ---------------- */
const indivSchema = z.object({ slug: z.string().min(1), competition_id: z.uuid(), partner_id: z.union([z.literal(""), z.uuid()]).optional() });

export async function registerIndividual(_: Prev, fd: FormData): Promise<ActionResult> {
  const parsed = indivSchema.safeParse({ slug: fd.get("slug"), competition_id: fd.get("competition_id"), partner_id: val(fd, "partner_id") });
  if (!parsed.success) return { ok: false, error: first(parsed.error) };
  const ctx = await leagueFor(parsed.data.slug);
  if ("error" in ctx) return { ok: false, error: ctx.error! };
  const { supabase, user, league } = ctx;
  const { data: me } = await supabase.from("players").select("id, first_name, last_name, gender").eq("league_id", league.id).eq("user_id", user.id).maybeSingle();
  if (!me) return { ok: false, error: "Create your player profile first." };
  const { data: comp } = await supabase.from("competitions").select("id, name, status, entrant_type, registration_deadline, registration_opens_at, league_id, organization_id").eq("id", parsed.data.competition_id).maybeSingle();
  if (!comp || comp.league_id !== league.id) return { ok: false, error: "Competition not found" };
  if (comp.entrant_type === "team") return { ok: false, error: "This is a team competition — register through a team." };
  if (comp.status !== "registration") return { ok: false, error: "Registration for this competition is closed." };
  const now = new Date();
  if (comp.registration_deadline && new Date(comp.registration_deadline) < now) return { ok: false, error: "The registration deadline has passed." };
  if (comp.registration_opens_at && new Date(comp.registration_opens_at) > now) return { ok: false, error: "Registration hasn't opened yet." };

  const pair = comp.entrant_type === "doubles" || comp.entrant_type === "mixed_doubles";
  let partner: { id: string; first_name: string; last_name: string; gender: string | null } | null = null;
  if (pair) {
    if (!parsed.data.partner_id) return { ok: false, error: "Choose your partner." };
    if (parsed.data.partner_id === me.id) return { ok: false, error: "Choose someone other than yourself." };
    const { data: p } = await supabase.from("players").select("id, first_name, last_name, gender, league_id").eq("id", parsed.data.partner_id).maybeSingle();
    if (!p || p.league_id !== league.id) return { ok: false, error: "Partner not found in this league." };
    partner = p;
    if (comp.entrant_type === "mixed_doubles") {
      const genders = [me.gender, p.gender].sort().join("+");
      if (genders !== "female+male") {
        return { ok: false, error: !me.gender || !p.gender ? "Mixed doubles needs one male and one female player — make sure both profiles have a gender set." : "Mixed doubles pairs need one male and one female player." };
      }
    }
  }
  // already entered?
  const ids = [me.id, ...(partner ? [partner.id] : [])];
  const { data: taken } = await supabase.from("entrant_players").select("player_id, entrant:entrants(status)").eq("competition_id", comp.id).in("player_id", ids);
  const active = (taken ?? []).filter((t) => t.entrant?.status !== "withdrawn" && t.entrant?.status !== "rejected");
  if (active.some((t) => t.player_id === me.id)) return { ok: false, error: "You are already registered in this competition." };
  if (active.length) return { ok: false, error: `${partner!.first_name} ${partner!.last_name} is already registered with someone else.` };
  if (taken?.length) return { ok: false, error: "A withdrawn entry still holds one of these players — ask the organizer to remove it." };

  const name = partner ? `${me.first_name} ${me.last_name} / ${partner.first_name} ${partner.last_name}` : `${me.first_name} ${me.last_name}`;
  const { data: entrant, error } = await supabase
    .from("entrants")
    .insert({ competition_id: comp.id, name, status: "pending", created_by: user.id, league_id: comp.league_id, organization_id: comp.organization_id })
    .select("id")
    .single();
  if (error) return { ok: false, error: friendlyError(error) };
  const row = (player_id: string) => ({ entrant_id: entrant.id, player_id, is_captain: player_id === me.id, league_id: comp.league_id, organization_id: comp.organization_id, competition_id: comp.id });
  for (const pid of ids) {
    const { error: re } = await supabase.from("entrant_players").insert(row(pid));
    if (re) {
      // roll back what we can (entrants cannot be deleted by players; withdraw instead)
      await supabase.from("entrant_players").delete().eq("entrant_id", entrant.id);
      await supabase.from("entrants").update({ status: "withdrawn" }).eq("id", entrant.id);
      return { ok: false, error: re.message.includes("Mixed doubles") ? "Mixed doubles pairs need one male and one female player." : friendlyError(re) };
    }
  }
  revalidatePath(`/l/${league.slug}/register`);
  revalidatePath("/dashboard");
  return { ok: true, message: `Registered for ${comp.name} — awaiting organizer approval` };
}

export async function withdrawIndividual(_: Prev, fd: FormData): Promise<ActionResult> {
  const slug = String(fd.get("slug") ?? "");
  const id = z.uuid().safeParse(fd.get("entrant_id"));
  if (!id.success) return { ok: false, error: "Invalid entry" };
  const supabase = await createClient();
  const { error, count } = await supabase.from("entrants").update({ status: "withdrawn" }, { count: "exact" }).eq("id", id.data);
  if (error) return { ok: false, error: friendlyError(error) };
  if (!count) return { ok: false, error: "You can't withdraw this entry." };
  revalidatePath(`/l/${slug}/register`);
  return { ok: true, message: "Entry withdrawn" };
}

/* ---------------- teams ---------------- */
const teamSchema = z.object({
  slug: z.string().min(1),
  name: z.string().trim().min(2, "Team name is too short").max(80),
  short_name: opt(12),
  primary_color: z.union([z.literal(""), z.string().regex(/^#[0-9a-fA-F]{6}$/)]).optional().transform((v) => (v ? v : null)),
  graduation_batch: z.union([z.literal(""), z.coerce.number().int().min(1900).max(2100)]).optional().transform((v) => (v === "" || v === undefined ? null : v)),
  affiliation: opt(120),
  competition_id: z.union([z.literal(""), z.uuid()]).optional(),
  join_roster: z.boolean(),
});

export async function createTeam(_: Prev, fd: FormData): Promise<ActionResult> {
  const parsed = teamSchema.safeParse({ ...Object.fromEntries(["slug", "name", "short_name", "primary_color", "graduation_batch", "affiliation", "competition_id"].map((k) => [k, val(fd, k)])), join_roster: fd.get("join_roster") === "on" });
  if (!parsed.success) return { ok: false, error: first(parsed.error) };
  const ctx = await leagueFor(parsed.data.slug);
  if ("error" in ctx) return { ok: false, error: ctx.error! };
  const { supabase, user, league } = ctx;
  if ((league.settings as { captainsCanCreateTeams?: boolean } | null)?.captainsCanCreateTeams === false) return { ok: false, error: "Teams in this league are created by the organizers." };
  const v = parsed.data;
  const { data: team, error } = await supabase
    .from("teams")
    .insert({ league_id: league.id, organization_id: league.organization_id, name: v.name, short_name: v.short_name, primary_color: v.primary_color, graduation_batch: v.graduation_batch, affiliation: v.affiliation, captain_user_id: user.id, created_by: user.id })
    .select("id, name")
    .single();
  if (error) return { ok: false, error: error.code === "23505" ? "A team with this name already exists in the league." : friendlyError(error) };

  let note = "";
  if (v.competition_id) {
    const { data: comp } = await supabase.from("competitions").select("id, status, entrant_type, registration_deadline, league_id, organization_id").eq("id", v.competition_id).maybeSingle();
    if (comp && comp.league_id === league.id && comp.status === "registration" && comp.entrant_type === "team") {
      const { data: entrant, error: ee } = await supabase
        .from("entrants")
        .insert({ competition_id: comp.id, team_id: team.id, name: team.name, status: "pending", created_by: user.id, league_id: comp.league_id, organization_id: comp.organization_id })
        .select("id")
        .single();
      if (ee) note = ` (registration failed: ${friendlyError(ee)})`;
      else if (v.join_roster) {
        const { data: me } = await supabase.from("players").select("id").eq("league_id", league.id).eq("user_id", user.id).maybeSingle();
        if (me) await supabase.from("entrant_players").insert({ entrant_id: entrant.id, player_id: me.id, is_captain: true, league_id: comp.league_id, organization_id: comp.organization_id, competition_id: comp.id });
      }
    }
  }
  revalidatePath("/dashboard");
  if (note) return { ok: false, error: `Team created${note}. Open the team console to try again.` };
  redirect(`/team/${team.id}?tab=roster`);
}

/* ---------------- eligibility ---------------- */
const eligSchema = z.object({
  slug: z.string().min(1),
  rule_id: z.uuid(),
  notes: z.string().trim().max(2000).default(""),
  graduation_batch: z.union([z.literal(""), z.coerce.number().int().min(1900).max(2100)]).optional(),
  id_number: z.string().trim().max(60).optional(),
  birth_date: z.union([z.literal(""), z.iso.date()]).optional(),
  gender: z.enum(["male", "female", "other", ""]).optional(),
});

export async function submitMyEligibility(_: Prev, fd: FormData): Promise<ActionResult> {
  const parsed = eligSchema.safeParse(Object.fromEntries(["slug", "rule_id", "notes", "graduation_batch", "id_number", "birth_date", "gender"].map((k) => [k, val(fd, k)])));
  if (!parsed.success) return { ok: false, error: first(parsed.error) };
  const ctx = await leagueFor(parsed.data.slug);
  if ("error" in ctx) return { ok: false, error: ctx.error! };
  const { supabase, user, league } = ctx;
  const v = parsed.data;
  const { data: me } = await supabase.from("players").select("id").eq("league_id", league.id).eq("user_id", user.id).maybeSingle();
  if (!me) return { ok: false, error: "Create your player profile first." };
  const rule = (await enabledRuleKinds(supabase, league.id)).find((r) => r.id === v.rule_id);
  if (!rule) return { ok: false, error: "Rule not found" };

  // rule-specific details: stored on the (private) contact record or the player profile, and summarised in the evidence
  const parts: string[] = [];
  const playerPatch: Database["public"]["Tables"]["players"]["Update"] = {};
  const contactPatch: Database["public"]["Tables"]["player_contacts"]["Update"] = {};
  switch (rule.kind) {
    case "alumni":
    case "graduation_batch":
      if (v.graduation_batch === "" || v.graduation_batch === undefined) return { ok: false, error: "Enter your graduation batch (year)." };
      playerPatch.graduation_batch = v.graduation_batch;
      parts.push(`Graduation batch: ${v.graduation_batch}`);
      break;
    case "employee":
    case "student":
    case "member":
      if (!v.id_number) return { ok: false, error: `Enter your ${rule.kind} ID.` };
      contactPatch[`${rule.kind}_id` as "employee_id" | "student_id" | "member_id"] = v.id_number;
      parts.push(`${rule.kind[0].toUpperCase()}${rule.kind.slice(1)} ID: ${v.id_number}`);
      break;
    case "age":
      if (!v.birth_date) return { ok: false, error: "Enter your birth date." };
      contactPatch.birth_date = v.birth_date;
      parts.push(`Birth date: ${v.birth_date}`);
      break;
    case "gender":
      if (!v.gender) return { ok: false, error: "Select your gender." };
      playerPatch.gender = v.gender;
      parts.push(`Gender: ${v.gender}`);
      break;
  }
  if (v.notes) parts.push(v.notes);
  const evidence = parts.join("\n");
  if (evidence.length < 2) return { ok: false, error: "Describe your proof." };

  if (Object.keys(playerPatch).length) {
    const { error } = await supabase.from("players").update(playerPatch).eq("id", me.id);
    if (error) return { ok: false, error: friendlyError(error) };
  }
  if (Object.keys(contactPatch).length) {
    const { data: c } = await supabase.from("player_contacts").select("player_id").eq("player_id", me.id).maybeSingle();
    const { error } = c
      ? await supabase.from("player_contacts").update(contactPatch).eq("player_id", me.id)
      : await supabase.from("player_contacts").insert({ player_id: me.id, league_id: league.id, organization_id: league.organization_id, ...contactPatch });
    if (error) return { ok: false, error: friendlyError(error) };
  }

  let evidence_path: string | undefined;
  const file = fd.get("file");
  if (isFile(file)) {
    const up = await uploadFile(supabase, "private-documents", `${league.id}/${me.id}`, file, "document", 10 * 1024 * 1024);
    if (!up.ok) return { ok: false, error: up.error };
    evidence_path = up.path;
  }
  const { data: existing } = await supabase.from("player_eligibility").select("id, status").eq("player_id", me.id).eq("rule_id", rule.id).maybeSingle();
  if (existing?.status === "approved") return { ok: false, error: "Already approved." };
  const { error } = existing
    ? await supabase.from("player_eligibility").update({ status: "pending", evidence, ...(evidence_path ? { evidence_path } : {}), submitted_by: user.id, reviewed_by: null, reviewed_at: null, review_note: "" }).eq("id", existing.id)
    : await supabase.from("player_eligibility").insert({ league_id: league.id, organization_id: league.organization_id, player_id: me.id, rule_id: rule.id, status: "pending", evidence, evidence_path: evidence_path ?? null, submitted_by: user.id });
  if (error) return { ok: false, error: friendlyError(error) };
  revalidatePath(`/l/${league.slug}/register`);
  revalidatePath("/dashboard");
  return { ok: true, message: `${rule.label}: submitted for review` };
}
