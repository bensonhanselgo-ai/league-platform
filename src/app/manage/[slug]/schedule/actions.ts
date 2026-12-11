"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { canManageSport, requireStaff } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { autoScheduleCompetition, leagueConflicts } from "@/lib/services/schedule";
import { friendlyError, type ActionResult } from "@/lib/utils";

export type ConflictLite = { type: string; matchIds: string[]; message: string; labels: string[] };

const moveInput = z.object({
  scheduledAt: z.iso.datetime({ offset: true }).nullable(),
  courtId: z.uuid().nullable(),
  durationMinutes: z.number().int().min(5).max(600).optional(),
});

function revalidate(slug: string, competitionId?: string) {
  revalidatePath(`/manage/${slug}/schedule`);
  revalidatePath(`/manage/${slug}`);
  if (competitionId) revalidatePath(`/manage/${slug}/competitions/${competitionId}`);
  revalidatePath(`/l/${slug}`, "layout");
}

/**
 * Manual reschedule (drag & drop or the edit dialog). Conflicts never block the move: the new
 * conflicts involving this match are returned so the UI can warn.
 */
export async function rescheduleMatch(slug: string, matchId: string, input: unknown): Promise<ActionResult<{ conflicts: ConflictLite[] }>> {
  const parsed = moveInput.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid time" };
  const { league, access } = await requireStaff(slug);
  const supabase = await createClient();
  const { data: m } = await supabase.from("matches").select("id, status, league_id, sport_id, competition_id").eq("id", matchId).single();
  if (!m || m.league_id !== league.id || !canManageSport(access, m.sport_id)) return { ok: false, error: "Match not found" };
  if (!["scheduled", "postponed", "cancelled"].includes(m.status)) return { ok: false, error: "Only matches that haven't started can be rescheduled." };
  if (parsed.data.courtId) {
    const { data: court } = await supabase.from("courts").select("id").eq("id", parsed.data.courtId).eq("league_id", league.id).maybeSingle();
    if (!court) return { ok: false, error: "Court not found" };
  }
  const patch: { scheduled_at: string | null; court_id: string | null; duration_minutes?: number; status?: "scheduled" } = {
    scheduled_at: parsed.data.scheduledAt,
    court_id: parsed.data.courtId,
  };
  if (parsed.data.durationMinutes) patch.duration_minutes = parsed.data.durationMinutes;
  if (m.status === "postponed" && parsed.data.scheduledAt) patch.status = "scheduled";
  const { error } = await supabase.from("matches").update(patch).eq("id", matchId);
  if (error) return { ok: false, error: friendlyError(error) };
  const all = await leagueConflicts(supabase, league.id, league.timezone || "Asia/Manila");
  revalidate(slug, m.competition_id);
  return {
    ok: true,
    message: parsed.data.scheduledAt ? "Match rescheduled" : "Match unscheduled",
    data: { conflicts: all.filter((c) => c.matchIds.includes(matchId)).map((c) => ({ type: c.type, matchIds: c.matchIds, message: c.message, labels: c.labels })) },
  };
}

const autoInput = z.object({
  startDate: z.iso.date(),
  endDate: z.iso.date(),
  courtIds: z.array(z.uuid()).max(200),
  onlyUnscheduled: z.boolean(),
  weekdays: z.array(z.number().int().min(0).max(6)).max(7).optional(),
  roundPerDate: z.boolean().optional(),
});

export async function autoScheduleAction(slug: string, competitionId: string, input: unknown): Promise<ActionResult<{ scheduled: number; unscheduled: number }>> {
  const parsed = autoInput.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Check the dates" };
  const { league, access } = await requireStaff(slug);
  const supabase = await createClient();
  const { data: comp } = await supabase.from("competitions").select("id, sport_id, league_id").eq("id", competitionId).single();
  if (!comp || comp.league_id !== league.id || !canManageSport(access, comp.sport_id)) return { ok: false, error: "Competition not found" };
  const r = await autoScheduleCompetition(supabase, competitionId, { ...parsed.data, weekdays: parsed.data.weekdays?.length && parsed.data.weekdays.length < 7 ? parsed.data.weekdays : undefined, courtIds: parsed.data.courtIds.length ? parsed.data.courtIds : undefined, tz: league.timezone || "Asia/Manila" });
  if (!r.ok) return r;
  revalidate(slug, competitionId);
  const { scheduled, unscheduled } = r.data;
  return {
    ok: true,
    data: r.data,
    message: unscheduled ? `Scheduled ${scheduled} matches; ${unscheduled} didn't fit — widen the date range or add courts.` : `Scheduled ${scheduled} matches`,
  };
}
