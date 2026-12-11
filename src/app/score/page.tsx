import type { Metadata } from "next";
import Link from "next/link";
import { ChevronRight, ClipboardList, MapPin } from "lucide-react";
import { requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { MATCH_LIST_SELECT, STATUS_LABELS, type MatchListItem } from "@/lib/data/competition";
import { SiteHeader } from "@/components/shell/site-header";
import { Badge } from "@/components/ui/badge";
import { EmptyState, PageHeader } from "@/components/ui/misc";
import { cn, DEFAULT_TZ, formatDateTime, localDateKey } from "@/lib/utils";

export const metadata: Metadata = { title: "My scoring assignments" };

type Item = MatchListItem & { league: { name: string; slug: string; timezone: string } | null; assigned: boolean };

const SCORING_ROLES = ["scorekeeper", "referee", "tournament_organizer", "league_admin"] as const;
const OPEN_STATUSES = ["scheduled", "in_progress", "completed"] as const;

/** Live/awaiting matches of any date, plus scheduled matches from ~36 hours ago on (overdue ones stay visible). */
function timeWindow() {
  const now = Date.now();
  return { now: new Date(now).toISOString(), since: new Date(now - 36 * 3600_000).toISOString() };
}

export default async function ScoringAssignmentsPage() {
  const user = await requireUser("/score");
  const supabase = await createClient();

  const [{ data: roles }, { data: officials }, { data: orgs }] = await Promise.all([
    supabase.from("league_roles").select("league_id, role, scope_sport_id").eq("user_id", user.id).in("role", [...SCORING_ROLES]),
    supabase.from("officials").select("id").eq("user_id", user.id),
    supabase.from("organization_members").select("organization_id, role").eq("user_id", user.id).in("role", ["owner", "admin"]),
  ]);

  const officialIds = (officials ?? []).map((o) => o.id);
  const { data: assignments } = officialIds.length
    ? await supabase.from("match_officials").select("match_id").in("official_id", officialIds)
    : { data: [] as { match_id: string }[] };
  const assignedIds = new Set((assignments ?? []).map((a) => a.match_id));

  // Org admins are staff in every league of their organizations.
  const orgIds = (orgs ?? []).map((o) => o.organization_id);
  const { data: orgLeagues } = orgIds.length
    ? await supabase.from("leagues").select("id").in("organization_id", orgIds)
    : { data: [] as { id: string }[] };

  const grants = [
    ...(roles ?? []).map((r) => ({ league: r.league_id, sport: r.scope_sport_id })),
    ...(orgLeagues ?? []).map((l) => ({ league: l.id, sport: null as string | null })),
  ];
  const leagueIds = [...new Set(grants.map((g) => g.league))];

  let items: Item[] = [];
  if (leagueIds.length || assignedIds.size) {
    const filters = [
      leagueIds.length ? `league_id.in.(${leagueIds.join(",")})` : null,
      assignedIds.size ? `id.in.(${[...assignedIds].join(",")})` : null,
    ].filter(Boolean);
    const { since } = timeWindow();
    const { data } = await supabase
      .from("matches")
      .select(`${MATCH_LIST_SELECT}, league:leagues(name, slug, timezone)`)
      .or(filters.join(","))
      .in("status", [...OPEN_STATUSES])
      .or(`status.neq.scheduled,scheduled_at.gte.${since},scheduled_at.is.null`)
      .order("scheduled_at", { ascending: true, nullsFirst: false })
      .limit(200);
    items = ((data ?? []) as unknown as Omit<Item, "assigned">[])
      .map((m) => ({ ...m, assigned: assignedIds.has(m.id) }))
      .filter((m) => m.assigned || grants.some((g) => g.league === m.league_id && (!g.sport || g.sport === m.sport_id)));
  }

  const live = items.filter((m) => m.status === "in_progress" || m.status === "completed");
  const tz = items[0]?.league?.timezone || DEFAULT_TZ;
  const today = localDateKey(timeWindow().now, tz);
  const upcoming = items.filter((m) => m.status === "scheduled");
  const todays = upcoming.filter((m) => m.scheduled_at && localDateKey(m.scheduled_at, m.league?.timezone || tz) === today);
  const later = upcoming.filter((m) => !todays.includes(m) && (!m.scheduled_at || localDateKey(m.scheduled_at, m.league?.timezone || tz) > today));

  return (
    <>
      <SiteHeader />
      <main className="mx-auto w-full max-w-3xl flex-1 px-4 py-6">
        <PageHeader eyebrow="Scorekeeping" title="My scoring assignments" description="Matches you can score across your leagues. Tap a match to open the console." />
        {items.length === 0 ? (
          <EmptyState
            icon={<ClipboardList />}
            title="No matches to score"
            description="When an organizer assigns you as an official or gives you a scorekeeper or referee role, your matches show up here."
          />
        ) : (
          <div className="grid gap-8">
            <Section title="In progress & awaiting confirmation" items={live} />
            <Section title="Today" items={todays} />
            <Section title="Upcoming" items={later} />
          </div>
        )}
      </main>
    </>
  );
}

function Section({ title, items }: { title: string; items: Item[] }) {
  if (items.length === 0) return null;
  return (
    <section>
      <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-muted-foreground">
        {title} <span className="font-normal">({items.length})</span>
      </h2>
      <ul className="grid gap-2">
        {items.map((m) => (
          <li key={m.id}>
            <MatchRowLink m={m} />
          </li>
        ))}
      </ul>
    </section>
  );
}

function MatchRowLink({ m }: { m: Item }) {
  const ready = !!m.entrant1_id && !!m.entrant2_id;
  const live = (m.live_state ?? {}) as { score?: [number, number]; segments?: { score: [number, number] }[]; currentSegment?: number; sport?: string };
  const seg = live.segments?.[live.currentSegment ?? 0];
  const setSport = live.sport && live.sport !== "basketball" && live.sport !== "custom";
  const shown = m.status !== "scheduled" ? (setSport && seg ? seg.score : live.score) : null;
  const tz = m.league?.timezone || DEFAULT_TZ;
  const where = [m.court?.name, m.court?.venue?.name].filter(Boolean).join(" · ");
  const body = (
    <div className={cn("flex min-h-16 items-center gap-3 rounded-xl border bg-card p-3 transition-colors", ready && "hover:bg-muted")}>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
          <span className="truncate">{m.league?.name}</span>
          <span>·</span>
          <span className="truncate">{m.competition?.name}</span>
          {m.assigned ? <Badge variant="outline" className="h-5">Assigned</Badge> : null}
        </div>
        <div className="truncate font-semibold">
          {m.e1?.name ?? "TBD"} <span className="font-normal text-muted-foreground">vs</span> {m.e2?.name ?? "TBD"}
        </div>
        <div className="flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
          <span>{formatDateTime(m.scheduled_at, tz)}</span>
          {where ? (
            <span className="inline-flex items-center gap-0.5">
              <MapPin className="size-3" /> {where}
            </span>
          ) : null}
          {m.sport ? <span>{m.sport.name}</span> : null}
        </div>
      </div>
      <div className="flex shrink-0 flex-col items-end gap-1">
        <Badge variant={m.status === "in_progress" ? "live" : m.status === "completed" ? "warning" : "secondary"}>{STATUS_LABELS[m.status]}</Badge>
        {shown ? (
          <span className="font-score text-lg font-bold tabular-nums">
            {shown[0]}–{shown[1]}
          </span>
        ) : null}
      </div>
      {ready ? <ChevronRight className="size-5 shrink-0 text-muted-foreground" /> : null}
    </div>
  );
  return ready ? (
    <Link href={`/score/${m.id}`} aria-label={`Score ${m.e1?.name} vs ${m.e2?.name}`}>
      {body}
    </Link>
  ) : (
    <div aria-disabled className="opacity-60">
      {body}
    </div>
  );
}
