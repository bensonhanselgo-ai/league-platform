import type { Metadata } from "next";
import { canManageSport, requireStaff } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { MATCH_LIST_SELECT } from "@/lib/data/competition";
import { leagueConflicts } from "@/lib/services/schedule";
import { tzOffsetMinutes } from "@/lib/utils";
import { PageHeader } from "@/components/ui/misc";
import { ScheduleBoard, type BoardMatch } from "@/components/manage/schedule-board";

export const metadata: Metadata = { title: "Schedule" };

export default async function SchedulePage({ params, searchParams }: PageProps<"/manage/[slug]/schedule">) {
  const { slug } = await params;
  const sp = await searchParams;
  const { league, access, sports } = await requireStaff(slug);
  const supabase = await createClient();
  const tz = league.timezone || "Asia/Manila";
  const [{ data: matches }, { data: courts }, { data: comps }, conflicts] = await Promise.all([
    supabase.from("matches").select(MATCH_LIST_SELECT).eq("league_id", league.id).neq("status", "bye").order("scheduled_at", { nullsFirst: false }).order("round").limit(3000),
    supabase.from("courts").select("id, name, open_time, close_time, sport_ids, venue:venues(id, name)").eq("league_id", league.id).order("name"),
    supabase.from("competitions").select("id, name, sport_id, starts_on, ends_on").eq("league_id", league.id).order("name"),
    leagueConflicts(supabase, league.id, tz),
  ]);
  const mySports = sports.filter((s) => canManageSport(access, s.id));
  const myComps = (comps ?? []).filter((c) => canManageSport(access, c.sport_id));
  const myCompIds = new Set(myComps.map((c) => c.id));
  const list = ((matches ?? []) as unknown as BoardMatch[]).filter((m) => myCompIds.has(m.competition_id));

  return (
    <>
      <PageHeader title="Schedule" description="Drag matches between days and courts, or auto-schedule a whole competition. Conflicts are checked across every sport." />
      <ScheduleBoard
        slug={slug}
        tz={tz}
        tzOffset={tzOffsetMinutes(tz)}
        matches={list}
        courts={(courts ?? []).map((c) => ({
          id: c.id,
          name: c.name,
          venueName: (c.venue as { name: string } | null)?.name ?? "",
          open: c.open_time.slice(0, 5),
          close: c.close_time.slice(0, 5),
          sportIds: c.sport_ids ?? [],
        }))}
        competitions={myComps.map((c) => ({ id: c.id, name: c.name, sportId: c.sport_id, startsOn: c.starts_on, endsOn: c.ends_on }))}
        sports={mySports.map((s) => ({ id: s.id, name: s.name, key: s.sport_key }))}
        conflicts={conflicts.map((c) => ({ type: c.type, matchIds: c.matchIds, message: c.message, labels: c.labels }))}
        focusMatchId={typeof sp.match === "string" ? sp.match : undefined}
      />
    </>
  );
}
