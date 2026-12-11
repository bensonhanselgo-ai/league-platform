import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import { autoSchedule, detectConflicts, type Conflict, type CourtAvailability, type SchedMatch } from "@/lib/engine";
import { competitionRules } from "@/lib/data/competition";
import { tzOffsetMinutes } from "@/lib/utils";
import type { ServiceResult } from "./scoring";

type DB = SupabaseClient<Database>;

const ACTIVE = ["scheduled", "in_progress", "completed", "postponed"] as const;

function toMinutes(t: string) {
  const [h, m] = t.split(":").map(Number);
  return h * 60 + (m || 0);
}

function dateRange(from: string, to: string) {
  const out: string[] = [];
  const d = new Date(from + "T00:00:00Z");
  const end = new Date(to + "T00:00:00Z");
  while (d <= end && out.length < 400) {
    out.push(d.toISOString().slice(0, 10));
    d.setUTCDate(d.getUTCDate() + 1);
  }
  return out;
}

/** Builds scheduler inputs for every match of a league: entrants, rostered players, officials. */
async function loadLeagueSched(supabase: DB, leagueId: string) {
  const [{ data: matches }, { data: roster }, { data: officials }, { data: comps }] = await Promise.all([
    supabase.from("matches").select("id, competition_id, entrant1_id, entrant2_id, scheduled_at, court_id, duration_minutes, round, status, label, key").eq("league_id", leagueId),
    supabase.from("entrant_players").select("entrant_id, player_id").eq("league_id", leagueId),
    supabase.from("match_officials").select("match_id, official_id").eq("league_id", leagueId),
    supabase.from("competitions").select("id, name, rules").eq("league_id", leagueId),
  ]);
  const playersByEntrant = new Map<string, string[]>();
  for (const r of roster ?? []) playersByEntrant.set(r.entrant_id, [...(playersByEntrant.get(r.entrant_id) ?? []), r.player_id]);
  const officialsByMatch = new Map<string, string[]>();
  for (const o of officials ?? []) officialsByMatch.set(o.match_id, [...(officialsByMatch.get(o.match_id) ?? []), o.official_id]);
  const compName = new Map((comps ?? []).map((c) => [c.id, c.name]));
  const sched: (SchedMatch & { competitionId: string; status: string })[] = (matches ?? [])
    .filter((m) => (ACTIVE as readonly string[]).includes(m.status))
    .map((m) => {
      const entrantIds = [m.entrant1_id, m.entrant2_id].filter((x): x is string => !!x);
      return {
        id: m.id,
        competitionId: m.competition_id,
        status: m.status,
        entrantIds,
        playerIds: entrantIds.flatMap((e) => playersByEntrant.get(e) ?? []),
        officialIds: officialsByMatch.get(m.id) ?? [],
        durationMinutes: m.duration_minutes,
        scheduledAt: m.scheduled_at,
        courtId: m.court_id,
        priority: m.round,
        label: `${compName.get(m.competition_id) ?? ""} · ${m.label || m.key}`,
      };
    });
  return { sched, comps: comps ?? [] };
}

async function courtAvailability(supabase: DB, leagueId: string, fallbackDates: string[], courtIds?: string[]) {
  let q = supabase.from("courts").select("id, open_time, close_time, available_dates, sport_ids").eq("league_id", leagueId);
  if (courtIds?.length) q = q.in("id", courtIds);
  const { data: courts } = await q;
  return (courts ?? []).map<CourtAvailability & { sportIds: string[] }>((c) => ({
    id: c.id,
    openMinutes: toMinutes(c.open_time),
    closeMinutes: toMinutes(c.close_time),
    dates: c.available_dates?.length ? c.available_dates : fallbackDates,
    sportIds: c.sport_ids ?? [],
  }));
}

export async function leagueConflicts(supabase: DB, leagueId: string, tz = "Asia/Manila"): Promise<(Conflict & { labels: string[] })[]> {
  const { sched } = await loadLeagueSched(supabase, leagueId);
  const { data: league } = await supabase.from("leagues").select("settings").eq("id", leagueId).single();
  const rest = Number((league?.settings as Record<string, unknown> | null)?.minRestMinutes ?? 30);
  const courts = await courtAvailability(supabase, leagueId, []);
  const conflicts = detectConflicts(sched, {
    minRestMinutes: rest,
    // only check hours for courts with explicit availability windows
    courts: courts.map((c) => ({ ...c, dates: c.dates.length ? c.dates : [] })).filter((c) => c.dates.length),
    tzOffsetMinutes: tzOffsetMinutes(tz),
  });
  const label = new Map(sched.map((m) => [m.id, m.label ?? m.id]));
  return conflicts.map((c) => ({ ...c, labels: c.matchIds.map((id) => label.get(id) ?? id) }));
}

/**
 * Auto-schedules every unscheduled, playable match of a competition into free court slots,
 * avoiding conflicts with all other league matches (teams, players in multiple sports, courts, officials, rest).
 */
export async function autoScheduleCompetition(
  supabase: DB,
  competitionId: string,
  input: {
    startDate: string;
    endDate: string;
    courtIds?: string[];
    onlyUnscheduled?: boolean;
    tz?: string;
    /** Restrict play to these weekdays (0 = Sunday … 6 = Saturday). Default: every day. */
    weekdays?: number[];
    /** League-style scheduling: each round gets its own play date (round 1 on the first date, …). */
    roundPerDate?: boolean;
  },
): Promise<ServiceResult<{ scheduled: number; unscheduled: number }>> {
  const { data: comp } = await supabase.from("competitions").select("*").eq("id", competitionId).single();
  if (!comp) return { ok: false, error: "Competition not found" };
  if (input.endDate < input.startDate) return { ok: false, error: "End date must be after start date" };
  const rules = competitionRules(comp);
  const { sched } = await loadLeagueSched(supabase, comp.league_id);
  const mine = sched.filter((m) => m.competitionId === competitionId && m.status === "scheduled" && (!input.onlyUnscheduled || !m.scheduledAt));
  if (!mine.length) return { ok: false, error: "No matches need scheduling." };
  const others = sched.filter((m) => !mine.some((x) => x.id === m.id) && m.scheduledAt);
  const courts = (await courtAvailability(supabase, comp.league_id, dateRange(input.startDate, input.endDate), input.courtIds))
    .filter((c) => !c.sportIds.length || c.sportIds.includes(comp.sport_id))
    .map((c) => ({ ...c, dates: c.dates.filter((d) => d >= input.startDate && d <= input.endDate) }));
  if (!courts.length) return { ok: false, error: "No courts are available for this sport. Add courts under Venues first." };

  const weekdayOk = (d: string) => !input.weekdays?.length || input.weekdays.includes(new Date(d + "T00:00:00Z").getUTCDay());
  const playCourts = courts.map((c) => ({ ...c, dates: c.dates.filter(weekdayOk) }));
  const engineOpts = { gapMinutes: rules.gapMinutes ?? 10, minRestMinutes: rules.restMinutes ?? 30, tzOffsetMinutes: tzOffsetMinutes(input.tz) };
  const prepared = mine.map((m) => ({ ...m, scheduledAt: null, courtId: null, durationMinutes: rules.matchMinutes ?? m.durationMinutes }));

  let result: { assignments: { matchId: string; scheduledAt: string; courtId: string }[]; unscheduled: string[] };
  if (input.roundPerDate) {
    // one play date per round; a round that does not fit spills onto the next date
    const dates = [...new Set(playCourts.flatMap((c) => c.dates))].sort();
    const rounds = [...new Set(prepared.map((m) => m.priority ?? 0))].sort((a, b) => a - b);
    result = { assignments: [], unscheduled: [] };
    const booked: SchedMatch[] = [...others];
    let di = 0;
    for (const r of rounds) {
      let pending = prepared.filter((m) => (m.priority ?? 0) === r);
      while (pending.length && di < dates.length) {
        const day = playCourts.map((c) => ({ ...c, dates: c.dates.includes(dates[di]) ? [dates[di]] : [] })).filter((c) => c.dates.length);
        const part = autoSchedule(pending, booked, { ...engineOpts, courts: day });
        for (const a of part.assignments) {
          result.assignments.push(a);
          const m = pending.find((x) => x.id === a.matchId)!;
          booked.push({ ...m, scheduledAt: a.scheduledAt, courtId: a.courtId });
        }
        pending = pending.filter((m) => part.unscheduled.includes(m.id));
        di++;
      }
      result.unscheduled.push(...pending.map((m) => m.id));
    }
  } else {
    result = autoSchedule(prepared, others, { ...engineOpts, courts: playCourts });
  }
  for (const a of result.assignments) {
    const { error } = await supabase
      .from("matches")
      .update({ scheduled_at: a.scheduledAt, court_id: a.courtId, duration_minutes: rules.matchMinutes ?? undefined })
      .eq("id", a.matchId);
    if (error) return { ok: false, error: error.message };
  }
  return { ok: true, data: { scheduled: result.assignments.length, unscheduled: result.unscheduled.length } };
}
