"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { formObject, optInt, optText, reqText, staffAction, zodError } from "@/components/manage/people/guard";
import { invitePlayerToClaim } from "@/lib/services/invitations";
import { friendlyError, type ActionResult } from "@/lib/utils";

const optEmail = z.preprocess((v) => (typeof v === "string" && v.trim() === "" ? null : typeof v === "string" ? v.trim().toLowerCase() : v), z.email("Enter a valid email").nullable());
const optDate = z.preprocess((v) => (v === "" || v === undefined ? null : v), z.iso.date("Use a valid date").nullable());

const playerSchema = z.object({
  first_name: reqText(60),
  last_name: reqText(60),
  gender: z.preprocess((v) => (v === "" ? null : v), z.enum(["male", "female", "other"]).nullable()),
  graduation_batch: optInt.refine((v) => v === null || (v >= 1900 && v <= 2100), "Enter a 4-digit year"),
  jersey_number: optText(4),
  position: optText(40),
  photo_url: optText(1000),
  bio: z.preprocess((v) => (typeof v === "string" ? v.trim() : ""), z.string().max(2000)).optional(),
  is_public: z.preprocess((v) => v === undefined ? undefined : v === "on" || v === "true", z.boolean().optional()),
});
const contactSchema = z.object({
  email: optEmail,
  phone: optText(40),
  birth_date: optDate,
  employee_id: optText(60),
  student_id: optText(60),
  member_id: optText(60),
});

export type DuplicateMatch = { id: string; name: string; reason: "email" | "name_birthdate" | "name" };

/** Duplicate detection before create: same email (hard block — DB unique) and same name + birth date (warning). */
export async function checkPlayerDuplicates(slug: string, fd: FormData): Promise<ActionResult<{ duplicates: DuplicateMatch[] }>> {
  const g = await staffAction(slug);
  if (!g.ok) return g;
  const o = formObject(fd);
  const first = String(o.first_name ?? "").trim();
  const last = String(o.last_name ?? "").trim();
  const email = String(o.email ?? "").trim().toLowerCase();
  const birth = String(o.birth_date ?? "").trim();
  const dups: DuplicateMatch[] = [];
  if (email) {
    const { data } = await g.supabase.from("player_contacts").select("player_id, players(display_name)").eq("league_id", g.league.id).eq("email", email);
    for (const c of data ?? []) dups.push({ id: c.player_id, name: (c.players as { display_name: string | null } | null)?.display_name ?? "Player", reason: "email" });
  }
  if (first && last) {
    const { data } = await g.supabase
      .from("players")
      .select("id, display_name, player_contacts(birth_date)")
      .eq("league_id", g.league.id)
      .ilike("first_name", first.replace(/[%_]/g, ""))
      .ilike("last_name", last.replace(/[%_]/g, ""));
    for (const p of data ?? []) {
      if (dups.some((d) => d.id === p.id)) continue;
      const pc = p.player_contacts as { birth_date: string | null } | { birth_date: string | null }[] | null;
      const bd = Array.isArray(pc) ? pc[0]?.birth_date : pc?.birth_date;
      if (birth && bd === birth) dups.push({ id: p.id, name: p.display_name ?? "Player", reason: "name_birthdate" });
      else dups.push({ id: p.id, name: p.display_name ?? "Player", reason: "name" });
    }
  }
  return { ok: true, data: { duplicates: dups } };
}

export async function createPlayer(slug: string, fd: FormData): Promise<ActionResult<{ id: string }>> {
  const g = await staffAction(slug);
  if (!g.ok) return g;
  const o = formObject(fd);
  const p = playerSchema.safeParse(o);
  const c = contactSchema.safeParse(o);
  if (!p.success) return zodError(p.error);
  if (!c.success) return zodError(c.error);
  if (c.data.email) {
    const { data: clash } = await g.supabase.from("player_contacts").select("player_id").eq("league_id", g.league.id).eq("email", c.data.email).maybeSingle();
    if (clash) return { ok: false, error: "A player with this email already exists in this league." };
  }
  const { data, error } = await g.supabase
    .from("players")
    .insert({ ...p.data, bio: p.data.bio ?? "", is_public: p.data.is_public ?? true, league_id: g.league.id, organization_id: g.league.organization_id, created_by: g.access.user!.id })
    .select("id")
    .single();
  if (error) return { ok: false, error: friendlyError(error) };
  const hasContact = Object.values(c.data).some((v) => v !== null);
  if (hasContact) {
    const { error: ce } = await g.supabase.from("player_contacts").insert({ ...c.data, player_id: data.id, league_id: g.league.id, organization_id: g.league.organization_id });
    if (ce) {
      await g.supabase.from("players").delete().eq("id", data.id);
      return { ok: false, error: friendlyError(ce) };
    }
  }
  revalidatePath(`/manage/${slug}/players`);
  return { ok: true, data: { id: data.id }, message: "Player created" };
}

export async function updatePlayer(slug: string, playerId: string, fd: FormData): Promise<ActionResult> {
  const g = await staffAction(slug);
  if (!g.ok) return g;
  const o = formObject(fd);
  const p = playerSchema.safeParse(o);
  const c = contactSchema.safeParse(o);
  if (!p.success) return zodError(p.error);
  if (!c.success) return zodError(c.error);
  const { error } = await g.supabase.from("players").update(p.data).eq("id", playerId).eq("league_id", g.league.id);
  if (error) return { ok: false, error: friendlyError(error) };
  const { error: ce } = await g.supabase
    .from("player_contacts")
    .upsert({ ...c.data, player_id: playerId, league_id: g.league.id, organization_id: g.league.organization_id, updated_at: new Date().toISOString() });
  if (ce) return { ok: false, error: friendlyError(ce) };
  revalidatePath(`/manage/${slug}/players/${playerId}`);
  revalidatePath(`/manage/${slug}/players`);
  return { ok: true, message: "Player saved" };
}

export async function deletePlayer(slug: string, playerId: string): Promise<ActionResult> {
  const g = await staffAction(slug);
  if (!g.ok) return g;
  const { count } = await g.supabase.from("player_match_stats").select("match_id", { count: "exact", head: true }).eq("player_id", playerId);
  if (count) return { ok: false, error: "This player has recorded match statistics and cannot be deleted. Remove them from rosters instead." };
  const { error } = await g.supabase.from("players").delete().eq("id", playerId).eq("league_id", g.league.id);
  if (error) return { ok: false, error: friendlyError(error) };
  revalidatePath(`/manage/${slug}/players`);
  redirect(`/manage/${slug}/players`);
}

export async function invitePlayer(slug: string, playerId: string, fd: FormData): Promise<ActionResult<{ path: string }>> {
  const g = await staffAction(slug);
  if (!g.ok) return g;
  const parsed = z.object({ email: z.email("Enter a valid email") }).safeParse(formObject(fd));
  if (!parsed.success) return zodError(parsed.error);
  const r = await invitePlayerToClaim(g.supabase, { league: g.league, playerId, email: parsed.data.email });
  if (!r.ok) return r;
  // remember the email on the private contact record when none is set
  await g.supabase
    .from("player_contacts")
    .upsert({ player_id: playerId, league_id: g.league.id, organization_id: g.league.organization_id, email: parsed.data.email.toLowerCase() }, { onConflict: "player_id", ignoreDuplicates: true });
  revalidatePath(`/manage/${slug}/players/${playerId}`);
  revalidatePath(`/manage/${slug}/roles`);
  return { ok: true, data: { path: r.data.path }, message: r.data.reused ? "An invitation already exists — link below" : "Invitation created — share the link" };
}

/**
 * Merge a duplicate player into the canonical one: rosters, eligibility records, signatures,
 * contact details and the linked account move over, then the duplicate is deleted.
 * Runs as sequential updates through the user client (RLS applies); refused when both players
 * are rostered in the same competition or the duplicate already has match statistics.
 */
export async function mergePlayers(slug: string, canonicalId: string, fd: FormData): Promise<ActionResult> {
  const g = await staffAction(slug);
  if (!g.ok) return g;
  const parsed = z.object({ duplicate_id: z.uuid("Choose the duplicate player") }).safeParse(formObject(fd));
  if (!parsed.success) return zodError(parsed.error);
  const dupId = parsed.data.duplicate_id;
  if (dupId === canonicalId) return { ok: false, error: "Choose a different player to merge." };
  const sb = g.supabase;

  const [{ data: players }, { data: rosters }, { data: elig }, { data: sigs }, { data: contacts }, { count: stats }, { count: events }] = await Promise.all([
    sb.from("players").select("*").in("id", [canonicalId, dupId]).eq("league_id", g.league.id),
    sb.from("entrant_players").select("entrant_id, player_id, competition_id").in("player_id", [canonicalId, dupId]),
    sb.from("player_eligibility").select("id, player_id, rule_id, status, created_at").in("player_id", [canonicalId, dupId]),
    sb.from("document_signatures").select("id, player_id, version_id").in("player_id", [canonicalId, dupId]),
    sb.from("player_contacts").select("*").in("player_id", [canonicalId, dupId]),
    sb.from("player_match_stats").select("match_id", { count: "exact", head: true }).eq("player_id", dupId),
    sb.from("scoring_events").select("id", { count: "exact", head: true }).eq("player_id", dupId),
  ]);
  const canon = players?.find((p) => p.id === canonicalId);
  const dup = players?.find((p) => p.id === dupId);
  if (!canon || !dup) return { ok: false, error: "Both players must belong to this league." };
  if (stats || events) return { ok: false, error: "The duplicate already has match statistics or scoring events; it cannot be merged without losing them." };
  if (canon.user_id && dup.user_id && canon.user_id !== dup.user_id) return { ok: false, error: "Both players are linked to different accounts. Unlink one first." };

  const canonComps = new Set((rosters ?? []).filter((r) => r.player_id === canonicalId).map((r) => r.competition_id));
  const clash = (rosters ?? []).find((r) => r.player_id === dupId && canonComps.has(r.competition_id));
  if (clash) return { ok: false, error: "Both players are registered in the same competition. Remove one of them from that roster first." };

  // 1. rosters
  const { error: re } = await sb.from("entrant_players").update({ player_id: canonicalId }).eq("player_id", dupId);
  if (re) return { ok: false, error: `Moving rosters failed: ${friendlyError(re)}` };

  // 2. eligibility (keep the better record when both exist: approved > pending > rejected, then newest)
  const rank = { approved: 3, pending: 2, rejected: 1 } as const;
  for (const d of (elig ?? []).filter((e) => e.player_id === dupId)) {
    const c = (elig ?? []).find((e) => e.player_id === canonicalId && e.rule_id === d.rule_id);
    if (c) {
      const keepDup = rank[d.status] > rank[c.status] || (rank[d.status] === rank[c.status] && d.created_at > c.created_at);
      const { error } = await sb.from("player_eligibility").delete().eq("id", keepDup ? c.id : d.id);
      if (error) return { ok: false, error: `Merging eligibility failed: ${friendlyError(error)}` };
      if (!keepDup) continue;
    }
    const { error } = await sb.from("player_eligibility").update({ player_id: canonicalId }).eq("id", d.id);
    if (error) return { ok: false, error: `Moving eligibility failed: ${friendlyError(error)}` };
  }

  // 3. signatures (a version already signed by the canonical player stays with the canonical record)
  const canonVersions = new Set((sigs ?? []).filter((s) => s.player_id === canonicalId).map((s) => s.version_id));
  for (const s of (sigs ?? []).filter((x) => x.player_id === dupId && !canonVersions.has(x.version_id))) {
    const { error } = await sb.from("document_signatures").update({ player_id: canonicalId }).eq("id", s.id);
    if (error) return { ok: false, error: `Moving signatures failed: ${friendlyError(error)}` };
  }

  // 4. contact details: fill gaps on the canonical record
  const cc = contacts?.find((c) => c.player_id === canonicalId);
  const dc = contacts?.find((c) => c.player_id === dupId);
  if (dc) {
    const merged = {
      email: cc?.email ?? dc.email,
      phone: cc?.phone ?? dc.phone,
      birth_date: cc?.birth_date ?? dc.birth_date,
      employee_id: cc?.employee_id ?? dc.employee_id,
      student_id: cc?.student_id ?? dc.student_id,
      member_id: cc?.member_id ?? dc.member_id,
    };
    await sb.from("player_contacts").delete().eq("player_id", dupId);
    const { error } = await sb.from("player_contacts").upsert({ ...merged, player_id: canonicalId, league_id: g.league.id, organization_id: g.league.organization_id });
    if (error) return { ok: false, error: `Merging contacts failed: ${friendlyError(error)}` };
  }

  // 5. linked account + profile gaps
  const patch: { gender?: string | null; graduation_batch?: number | null; jersey_number?: string | null; position?: string | null; photo_url?: string | null; user_id?: string | null } = {};
  for (const k of ["gender", "graduation_batch", "jersey_number", "position", "photo_url"] as const) if (canon[k] == null && dup[k] != null) Object.assign(patch, { [k]: dup[k] });
  if (!canon.user_id && dup.user_id) {
    const { error } = await sb.from("players").update({ user_id: null }).eq("id", dupId);
    if (error) return { ok: false, error: friendlyError(error) };
    patch.user_id = dup.user_id;
  }
  if (Object.keys(patch).length) {
    const { error } = await sb.from("players").update(patch).eq("id", canonicalId);
    if (error) return { ok: false, error: friendlyError(error) };
  }

  // 6. pending invitations follow, then delete the duplicate
  await sb.from("invitations").update({ player_id: canonicalId }).eq("player_id", dupId).is("accepted_at", null);
  const { error: de } = await sb.from("players").delete().eq("id", dupId);
  if (de) return { ok: false, error: `Records moved but deleting the duplicate failed: ${friendlyError(de)}` };

  revalidatePath(`/manage/${slug}/players`);
  revalidatePath(`/manage/${slug}/players/${canonicalId}`);
  return { ok: true, message: `Merged ${dup.display_name} into ${canon.display_name}` };
}

export async function addEligibilityRecord(slug: string, playerId: string, fd: FormData): Promise<ActionResult> {
  const g = await staffAction(slug);
  if (!g.ok) return g;
  const parsed = z
    .object({ rule_id: z.uuid("Choose a rule"), status: z.enum(["pending", "approved", "rejected"]), evidence: optText(2000), review_note: optText(1000), evidence_path: optText(500) })
    .safeParse(formObject(fd));
  if (!parsed.success) return zodError(parsed.error);
  const reviewed = parsed.data.status !== "pending";
  const { error } = await g.supabase.from("player_eligibility").upsert(
    {
      player_id: playerId,
      rule_id: parsed.data.rule_id,
      league_id: g.league.id,
      organization_id: g.league.organization_id,
      status: parsed.data.status,
      evidence: parsed.data.evidence ?? "",
      evidence_path: parsed.data.evidence_path,
      review_note: parsed.data.review_note ?? "",
      submitted_by: g.access.user!.id,
      reviewed_by: reviewed ? g.access.user!.id : null,
      reviewed_at: reviewed ? new Date().toISOString() : null,
    },
    { onConflict: "player_id,rule_id" },
  );
  if (error) return { ok: false, error: friendlyError(error) };
  revalidatePath(`/manage/${slug}/players/${playerId}`);
  revalidatePath(`/manage/${slug}/eligibility`);
  return { ok: true, message: "Eligibility record saved" };
}

export async function unlinkAccount(slug: string, playerId: string): Promise<ActionResult> {
  const g = await staffAction(slug);
  if (!g.ok) return g;
  const { error } = await g.supabase.from("players").update({ user_id: null }).eq("id", playerId).eq("league_id", g.league.id);
  if (error) return { ok: false, error: friendlyError(error) };
  revalidatePath(`/manage/${slug}/players/${playerId}`);
  return { ok: true, message: "Account unlinked" };
}

