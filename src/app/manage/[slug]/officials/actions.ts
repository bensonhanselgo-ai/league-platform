"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { canManageSport, requireStaff } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { leagueConflicts } from "@/lib/services/schedule";
import { friendlyError, type ActionResult } from "@/lib/utils";

const KINDS = ["referee", "scorekeeper", "umpire", "line_judge", "other"] as const;
const officialInput = z.object({
  name: z.string().trim().min(2, "Enter the official's name").max(120),
  kind: z.enum(KINDS),
  email: z.union([z.literal(""), z.email("Enter a valid email")]),
});

/**
 * Resolves an email to an existing account id with the service-role client. Only called after the
 * caller was verified as league staff through the user-bound client (CONVENTIONS rule 1). The
 * profile_private email is only a candidate; the match is confirmed against auth.users.
 */
async function resolveUserId(email: string): Promise<string | null> {
  const admin = createAdminClient();
  const target = email.trim().toLowerCase();
  const { data: candidates } = await admin.from("profile_private").select("profile_id").ilike("email", target.replace(/[%_\\]/g, "\\$&")).limit(5);
  for (const c of candidates ?? []) {
    const { data } = await admin.auth.admin.getUserById(c.profile_id);
    if (data.user?.email?.toLowerCase() === target) return data.user.id;
  }
  return null;
}

function done(slug: string) {
  revalidatePath(`/manage/${slug}/officials`);
  revalidatePath(`/manage/${slug}/schedule`);
}

export async function saveOfficial(slug: string, officialId: string | null, input: unknown): Promise<ActionResult> {
  const parsed = officialInput.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Check the form" };
  const { league } = await requireStaff(slug);
  const supabase = await createClient();
  // permission check through the user client before any service-role lookup
  const { data: isStaff } = await supabase.rpc("is_league_staff", { p_league: league.id });
  if (!isStaff) return { ok: false, error: "Only league staff can manage officials." };
  let userId: string | null = null;
  if (parsed.data.email) {
    userId = await resolveUserId(parsed.data.email);
    if (!userId) return { ok: false, error: "No account uses that email yet. Save without an email, or ask them to sign up first." };
  }
  const row: { name: string; kind: (typeof KINDS)[number]; user_id?: string | null } = { name: parsed.data.name, kind: parsed.data.kind };
  if (userId || !officialId) row.user_id = userId;
  const { error } = officialId
    ? await supabase.from("officials").update(row).eq("id", officialId).eq("league_id", league.id)
    : await supabase.from("officials").insert({ ...row, league_id: league.id, organization_id: league.organization_id });
  if (error) return { ok: false, error: friendlyError(error) };
  done(slug);
  return { ok: true, message: officialId ? "Official updated" : "Official added" };
}

export async function deleteOfficial(slug: string, officialId: string): Promise<ActionResult> {
  const { league } = await requireStaff(slug);
  const supabase = await createClient();
  const { error } = await supabase.from("officials").delete().eq("id", officialId).eq("league_id", league.id);
  if (error) return { ok: false, error: friendlyError(error) };
  done(slug);
  return { ok: true, message: "Official removed" };
}

export async function assignOfficial(slug: string, matchId: string, officialId: string, role: string): Promise<ActionResult<{ warnings: string[] }>> {
  const { league, access } = await requireStaff(slug);
  const supabase = await createClient();
  const [{ data: m }, { data: o }] = await Promise.all([
    supabase.from("matches").select("id, league_id, sport_id").eq("id", matchId).single(),
    supabase.from("officials").select("id, league_id").eq("id", officialId).single(),
  ]);
  if (!m || m.league_id !== league.id || !canManageSport(access, m.sport_id)) return { ok: false, error: "Match not found" };
  if (!o || o.league_id !== league.id) return { ok: false, error: "Official not found" };
  const { error } = await supabase
    .from("match_officials")
    .insert({ match_id: matchId, official_id: officialId, role: role.trim().slice(0, 40) || "referee", league_id: league.id, organization_id: league.organization_id });
  if (error) return { ok: false, error: error.code === "23505" ? "Already assigned to this match." : friendlyError(error) };
  const conflicts = await leagueConflicts(supabase, league.id, league.timezone || "Asia/Manila");
  const warnings = conflicts.filter((c) => c.type === "official_double_booked" && c.subjectId === officialId && c.matchIds.includes(matchId)).map((c) => c.message);
  done(slug);
  return { ok: true, data: { warnings }, message: "Official assigned" };
}

export async function unassignOfficial(slug: string, matchId: string, officialId: string): Promise<ActionResult> {
  const { league } = await requireStaff(slug);
  const supabase = await createClient();
  const { error } = await supabase.from("match_officials").delete().eq("match_id", matchId).eq("official_id", officialId).eq("league_id", league.id);
  if (error) return { ok: false, error: friendlyError(error) };
  done(slug);
  return { ok: true, message: "Official removed from match" };
}
