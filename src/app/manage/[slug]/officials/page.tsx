import type { Metadata } from "next";
import { canManageSport, requireStaff } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { MATCH_LIST_SELECT, type MatchListItem } from "@/lib/data/competition";
import { leagueConflicts } from "@/lib/services/schedule";
import { formatDateTime, localDateKey } from "@/lib/utils";
import { PageHeader } from "@/components/ui/misc";
import { OfficialsManager, type OfficialItem, type OfficialMatch } from "@/components/manage/officials-manager";

export const metadata: Metadata = { title: "Officials" };

function hoursAgoIso(h: number) {
  return new Date(new Date().getTime() - h * 3600_000).toISOString();
}

export default async function OfficialsPage({ params }: PageProps<"/manage/[slug]/officials">) {
  const { slug } = await params;
  const { league, access } = await requireStaff(slug);
  const supabase = await createClient();
  const tz = league.timezone || "Asia/Manila";
  const [{ data: officials }, { data: assignments }, { data: matches }, conflicts] = await Promise.all([
    supabase.from("officials").select("id, name, kind, user_id, profile:profiles(full_name)").eq("league_id", league.id).order("name"),
    supabase.from("match_officials").select("match_id, official_id, role").eq("league_id", league.id),
    supabase
      .from("matches")
      .select(MATCH_LIST_SELECT)
      .eq("league_id", league.id)
      .in("status", ["scheduled", "postponed", "in_progress"])
      .not("scheduled_at", "is", null)
      .gte("scheduled_at", hoursAgoIso(6))
      .order("scheduled_at")
      .limit(300),
    leagueConflicts(supabase, league.id, tz),
  ]);
  const ms = ((matches ?? []) as unknown as MatchListItem[]).filter((m) => canManageSport(access, m.sport_id));
  const upcomingIds = new Set(ms.map((m) => m.id));
  const officialConflicts = conflicts.filter((c) => c.type === "official_double_booked");

  const items: OfficialItem[] = (officials ?? []).map((o) => ({
    id: o.id,
    name: o.name,
    kind: o.kind as OfficialItem["kind"],
    linkedName: o.user_id ? ((o.profile as { full_name: string } | null)?.full_name || "Linked account") : null,
    assignments: (assignments ?? []).filter((a) => a.official_id === o.id && upcomingIds.has(a.match_id)).length,
  }));
  const rows: OfficialMatch[] = ms.map((m) => ({
    id: m.id,
    when: formatDateTime(m.scheduled_at, tz),
    dayKey: localDateKey(m.scheduled_at!, tz),
    title: `${m.e1?.name ?? "TBD"} vs ${m.e2?.name ?? "TBD"}`,
    competition: m.competition?.name ?? "",
    court: m.court ? `${m.court.venue?.name ? m.court.venue.name + " · " : ""}${m.court.name}` : "",
    officials: (assignments ?? []).filter((a) => a.match_id === m.id).map((a) => ({ id: a.official_id, role: a.role })),
    doubleBooked: officialConflicts.filter((c) => c.matchIds.includes(m.id)).map((c) => c.subjectId),
  }));

  return (
    <>
      <PageHeader title="Officials" description="Referees, umpires, line judges and scorekeepers, and who works which match." />
      <OfficialsManager slug={slug} officials={items} matches={rows} />
    </>
  );
}
