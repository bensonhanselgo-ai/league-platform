import { Suspense } from "react";
import { CalendarX2 } from "lucide-react";
import { getLeagueContext } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { MatchCard } from "@/components/competition/match-card";
import { EmptyState } from "@/components/ui/misc";
import { portalMetadata } from "@/components/portal/metadata";
import { isoHoursAgo, leagueCompetitions, listMatches } from "@/components/portal/queries";
import { ScheduleFilters } from "@/components/portal/schedule-filters";
import { PortalPage } from "@/components/portal/ui";
import { localDateKey, localInputToIso, tzOffsetMinutes } from "@/lib/utils";
import type { MatchListItem } from "@/lib/data/competition";

export async function generateMetadata({ params }: PageProps<"/l/[slug]/schedule">) {
  return portalMetadata(params, "Schedule & results");
}

const one = (v: string | string[] | undefined) => (typeof v === "string" ? v : undefined);
const UUID = /^[0-9a-f-]{36}$/i;

export default async function SchedulePage({ params, searchParams }: PageProps<"/l/[slug]/schedule">) {
  const { slug } = await params;
  const sp = await searchParams;
  const { league, sports } = await getLeagueContext(slug);
  const tz = league.timezone;
  const supabase = await createClient();

  const [competitions, { data: venues }, { data: courts }] = await Promise.all([
    leagueCompetitions(league.id),
    supabase.from("venues").select("id, name").eq("league_id", league.id).order("name"),
    supabase.from("courts").select("id, name, venue_id").eq("league_id", league.id).order("name"),
  ]);

  const show = one(sp.show);
  const sport = one(sp.sport);
  const competition = one(sp.competition);
  const place = one(sp.place);
  const date = one(sp.date);

  let courtIds: string[] | undefined;
  if (place?.startsWith("c:") && UUID.test(place.slice(2))) courtIds = [place.slice(2)];
  if (place?.startsWith("v:")) courtIds = (courts ?? []).filter((c) => c.venue_id === place.slice(2)).map((c) => c.id);
  let from: string | undefined;
  let to: string | undefined;
  if (date && /^\d{4}-\d{2}-\d{2}$/.test(date)) {
    const start = localInputToIso(`${date}T00:00`, tzOffsetMinutes(tz, new Date(`${date}T12:00:00Z`)));
    from = start;
    to = new Date(new Date(start).getTime() + 86_400_000).toISOString();
  }
  const statuses =
    show === "results" ? ["finalized", "forfeit", "completed"] : show === "live" ? ["in_progress"] : show === "upcoming" ? ["scheduled", "postponed"] : undefined;
  if (show === "upcoming" && !from) from = isoHoursAgo(3);

  const matches = await listMatches(league.id, {
    statuses,
    sportId: sport && UUID.test(sport) ? sport : undefined,
    competitionId: competition && UUID.test(competition) ? competition : undefined,
    courtIds,
    from,
    to,
    order: show === "results" ? "desc" : "asc",
  });

  const groups = new Map<string, MatchListItem[]>();
  for (const m of matches) {
    const k = m.scheduled_at ? localDateKey(m.scheduled_at, tz) : "tbd";
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k)!.push(m);
  }
  const ordered = [...groups.entries()].sort(([a], [b]) => (a === "tbd" ? 1 : b === "tbd" ? -1 : show === "results" ? b.localeCompare(a) : a.localeCompare(b)));
  const todayKey = localDateKey(new Date().toISOString(), tz);
  const dayLabel = (k: string) => {
    if (k === "tbd") return "Date to be announced";
    const d = new Date(`${k}T12:00:00Z`);
    const label = new Intl.DateTimeFormat("en-PH", { weekday: "long", month: "long", day: "numeric", year: "numeric", timeZone: "UTC" }).format(d);
    return k === todayKey ? `Today · ${label}` : label;
  };

  const options = {
    sports: sports.map((s) => ({ id: s.id, name: s.name })),
    competitions: competitions.map((c) => ({ id: c.id, name: c.name, sportId: c.sport_id })),
    venues: (venues ?? []).map((v) => ({ id: v.id, name: v.name, courts: (courts ?? []).filter((c) => c.venue_id === v.id).map((c) => ({ id: c.id, name: c.name })) })),
  };

  return (
    <PortalPage title="Schedule & results" description={`All times in ${tz.replace(/_/g, " ")}.`}>
      <Suspense>
        <ScheduleFilters options={options} />
      </Suspense>
      {ordered.length === 0 ? (
        <EmptyState icon={<CalendarX2 />} title="No matches found" description={Object.keys(sp).length ? "Try clearing some filters." : "Fixtures will be published here once they are generated and scheduled."} />
      ) : (
        <div className="grid gap-8">
          {ordered.map(([k, list]) => (
            <section key={k} aria-labelledby={`d-${k}`}>
              <h2 id={`d-${k}`} className="sticky top-[6.6rem] z-10 -mx-4 mb-3 bg-background/95 px-4 py-2 font-display text-lg font-semibold backdrop-blur">
                {dayLabel(k)}
                <span className="ml-2 text-sm font-normal text-muted-foreground">{list.length} {list.length === 1 ? "match" : "matches"}</span>
              </h2>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {list.map((m) => (
                  <MatchCard key={m.id} match={m} tz={tz} showCompetition={competitions.length > 1} timeOnly={k !== "tbd"} />
                ))}
              </div>
            </section>
          ))}
        </div>
      )}
    </PortalPage>
  );
}
