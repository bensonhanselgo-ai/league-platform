"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { canManageSport, requireStaff } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import type { Json } from "@/lib/supabase/database.types";

type JsonObj = NonNullable<Json>;
import { SPORT_PRESETS } from "@/lib/sports";
import { friendlyError, localInputToIso, tzOffsetMinutes, type ActionResult } from "@/lib/utils";
import { cleanSportConfig, competitionRulesFromInput, competitionSchema, divisionCriteria, SPORT_KEYS } from "@/components/manage/league-schema";

const sportInput = z.object({ key: z.enum(SPORT_KEYS), name: z.string().trim().min(2, "Name the sport").max(60), config: z.record(z.string(), z.unknown()) });

function revalidate(slug: string, competitionId?: string) {
  revalidatePath(`/manage/${slug}`, "layout");
  if (competitionId) revalidatePath(`/manage/${slug}/competitions/${competitionId}`);
  revalidatePath(`/l/${slug}`, "layout");
}

/** Create or update a sport (dimension 4) and its scoring config. */
export async function saveSport(slug: string, sportId: string | null, input: unknown): Promise<ActionResult<{ id: string }>> {
  const { league, access } = await requireStaff(slug);
  const parsed = sportInput.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Check the form" };
  const { key, name, config } = parsed.data;
  const stored = cleanSportConfig(key, key === "custom" ? { ...config, sportName: name } : config) as JsonObj;
  const supabase = await createClient();
  if (sportId) {
    if (!canManageSport(access, sportId)) return { ok: false, error: "You can only manage your assigned sports." };
    const { error } = await supabase.from("sports").update({ name, config: stored }).eq("id", sportId).eq("league_id", league.id);
    if (error) return { ok: false, error: friendlyError(error) };
    revalidate(slug);
    return { ok: true, data: { id: sportId }, message: "Scoring rules saved" };
  }
  if (!access.isAdmin && access.staffSportIds !== "all") return { ok: false, error: "Only league admins can add sports." };
  const { count } = await supabase.from("sports").select("id", { count: "exact", head: true }).eq("league_id", league.id);
  const { data, error } = await supabase
    .from("sports")
    .insert({ league_id: league.id, organization_id: league.organization_id, sport_key: key, name, config: stored, sort_order: (count ?? 0) + 1 })
    .select("id")
    .single();
  if (error) return { ok: false, error: friendlyError(error) };
  revalidate(slug);
  return { ok: true, data: { id: data.id }, message: `${name} added` };
}

export async function deleteSport(slug: string, sportId: string): Promise<ActionResult> {
  const { league, access } = await requireStaff(slug);
  if (!access.isAdmin) return { ok: false, error: "Only league admins can remove sports." };
  const supabase = await createClient();
  const { count } = await supabase.from("competitions").select("id", { count: "exact", head: true }).eq("sport_id", sportId);
  if ((count ?? 0) > 0) return { ok: false, error: "Delete this sport's competitions first." };
  const { error } = await supabase.from("sports").delete().eq("id", sportId).eq("league_id", league.id);
  if (error) return { ok: false, error: friendlyError(error) };
  revalidate(slug);
  return { ok: true, message: "Sport removed" };
}

/** Create or update a competition with its divisions. */
export async function saveCompetition(slug: string, sportId: string, competitionId: string | null, input: unknown): Promise<ActionResult<{ id: string }>> {
  const { league, access } = await requireStaff(slug);
  if (!canManageSport(access, sportId)) return { ok: false, error: "You can only manage competitions of your assigned sports." };
  const parsed = competitionSchema.safeParse(input);
  if (!parsed.success) {
    const i = parsed.error.issues[0];
    return { ok: false, error: i ? `${i.path.join(".")}: ${i.message}`.replace(/^: /, "") : "Check the form" };
  }
  const c = parsed.data;
  const supabase = await createClient();
  const { data: sport } = await supabase.from("sports").select("id, sport_key").eq("id", sportId).eq("league_id", league.id).single();
  if (!sport) return { ok: false, error: "Sport not found" };
  const preset = SPORT_PRESETS.find((p) => p.key === sport.sport_key);
  if (preset && !preset.entrantTypes.includes(c.entrantType)) return { ok: false, error: `${preset.name} does not support this entry type.` };

  const tz = league.timezone || "Asia/Manila";
  const base = {
    name: c.name.trim(),
    rules_text: c.rulesText,
    registration_deadline: c.registrationDeadline ? localInputToIso(c.registrationDeadline, tzOffsetMinutes(tz)) : null,
    starts_on: c.startsOn || null,
    ends_on: c.endsOn || null,
  };

  let id = competitionId;
  if (competitionId) {
    const { data: existing } = await supabase.from("competitions").select("id, rules, format, entrant_type, sport_id").eq("id", competitionId).single();
    if (!existing || existing.sport_id !== sportId) return { ok: false, error: "Competition not found" };
    const { count: stageCount } = await supabase.from("stages").select("id", { count: "exact", head: true }).eq("competition_id", competitionId);
    if (stageCount && (existing.format !== c.format || existing.entrant_type !== c.entrantType))
      return { ok: false, error: "Reset the fixtures before changing the format or entry type." };
    const rules = competitionRulesFromInput(c, (existing.rules ?? {}) as Record<string, unknown>) as JsonObj;
    const { error } = await supabase.from("competitions").update({ ...base, format: c.format, entrant_type: c.entrantType, rules }).eq("id", competitionId);
    if (error) return { ok: false, error: friendlyError(error) };
  } else {
    const { data: season } = await supabase.from("seasons").select("id").eq("league_id", league.id).eq("is_current", true).maybeSingle();
    const { data, error } = await supabase
      .from("competitions")
      .insert({
        ...base,
        league_id: league.id,
        organization_id: league.organization_id,
        season_id: season?.id ?? null,
        sport_id: sportId,
        format: c.format,
        entrant_type: c.entrantType,
        rules: competitionRulesFromInput(c) as JsonObj,
        status: "registration",
      })
      .select("id")
      .single();
    if (error) return { ok: false, error: friendlyError(error) };
    id = data.id;
  }

  // divisions: update by id, insert new, delete removed
  const { data: currentDivs } = await supabase.from("divisions").select("id").eq("competition_id", id!);
  const keep = new Set(c.divisions.map((d) => d.id).filter(Boolean));
  const remove = (currentDivs ?? []).filter((d) => !keep.has(d.id)).map((d) => d.id);
  if (remove.length) {
    const { error } = await supabase.from("divisions").delete().in("id", remove);
    if (error) return { ok: false, error: friendlyError(error) };
  }
  for (const [i, d] of c.divisions.entries()) {
    const row = { name: d.name.trim(), criteria: divisionCriteria(d) as JsonObj, sort_order: i };
    const { error } = d.id
      ? await supabase.from("divisions").update(row).eq("id", d.id).eq("competition_id", id!)
      : await supabase.from("divisions").insert({ ...row, competition_id: id!, league_id: league.id, organization_id: league.organization_id });
    if (error) return { ok: false, error: friendlyError(error) };
  }

  revalidate(slug, id!);
  return { ok: true, data: { id: id! }, message: competitionId ? "Competition updated" : "Competition created" };
}

export async function deleteCompetition(slug: string, competitionId: string): Promise<ActionResult> {
  const { league, access } = await requireStaff(slug);
  const supabase = await createClient();
  const { data: comp } = await supabase.from("competitions").select("id, sport_id").eq("id", competitionId).eq("league_id", league.id).single();
  if (!comp || !canManageSport(access, comp.sport_id)) return { ok: false, error: "Competition not found" };
  const { count } = await supabase.from("matches").select("id", { count: "exact", head: true }).eq("competition_id", competitionId).in("status", ["in_progress", "completed", "finalized", "forfeit"]);
  if ((count ?? 0) > 0) return { ok: false, error: "This competition has played matches and can't be deleted." };
  const { error } = await supabase.from("competitions").delete().eq("id", competitionId);
  if (error) return { ok: false, error: friendlyError(error) };
  revalidate(slug);
  return { ok: true, message: "Competition deleted" };
}

/** Per-competition scoring overrides (merged over sports.config by the scoring service). */
export async function saveScoringOverrides(slug: string, competitionId: string, overrides: unknown): Promise<ActionResult> {
  const { access } = await requireStaff(slug);
  const parsed = z.record(z.string(), z.union([z.number(), z.string(), z.boolean(), z.null(), z.array(z.unknown())])).safeParse(overrides);
  if (!parsed.success) return { ok: false, error: "Invalid scoring overrides" };
  const supabase = await createClient();
  const { data: comp } = await supabase.from("competitions").select("id, rules, sport_id").eq("id", competitionId).single();
  if (!comp || !canManageSport(access, comp.sport_id)) return { ok: false, error: "Competition not found" };
  const rules = { ...((comp.rules ?? {}) as Record<string, unknown>) };
  if (Object.keys(parsed.data).length) rules.scoringOverrides = parsed.data;
  else delete rules.scoringOverrides;
  const { error } = await supabase.from("competitions").update({ rules: rules as JsonObj }).eq("id", competitionId);
  if (error) return { ok: false, error: friendlyError(error) };
  revalidate(slug, competitionId);
  return { ok: true, message: Object.keys(parsed.data).length ? "Scoring overrides saved" : "Using the sport's default scoring" };
}
