import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, CheckCircle2, Circle, ClipboardCheck, Radio, Trophy } from "lucide-react";
import { canManageSport, requireStaff } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { MATCH_LIST_SELECT } from "@/lib/data/competition";
import { localDateKey, localInputToIso, tzOffsetMinutes } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState, PageHeader, Stat } from "@/components/ui/misc";
import { MatchRow, type ConsoleMatch } from "@/components/manage/match-row";

export const metadata: Metadata = { title: "Overview" };

export default async function OverviewPage({ params }: PageProps<"/manage/[slug]">) {
  const { slug } = await params;
  const { league, access, sports, settings } = await requireStaff(slug);
  const supabase = await createClient();
  const tz = league.timezone || "Asia/Manila";
  const base = `/manage/${slug}`;
  const offset = tzOffsetMinutes(tz);
  const todayStart = localInputToIso(`${localDateKey(new Date().toISOString(), tz)}T00:00`, offset);
  const todayEnd = new Date(new Date(todayStart).getTime() + 86_400_000).toISOString();

  const [comps, venues, courts, entrants, stages, matches, docs, pendingElig, todayMatches, awaiting] = await Promise.all([
    supabase.from("competitions").select("id, name, sport_id, status, format").eq("league_id", league.id),
    supabase.from("venues").select("id", { count: "exact", head: true }).eq("league_id", league.id),
    supabase.from("courts").select("id", { count: "exact", head: true }).eq("league_id", league.id),
    supabase.from("entrants").select("id, name, status, competition_id, created_at").eq("league_id", league.id),
    supabase.from("stages").select("id, competition_id").eq("league_id", league.id),
    supabase.from("matches").select("id, status, scheduled_at, court_id, competition_id").eq("league_id", league.id),
    supabase.from("document_templates").select("id, kind, active").eq("league_id", league.id).eq("active", true),
    supabase.from("player_eligibility").select("id", { count: "exact", head: true }).eq("league_id", league.id).eq("status", "pending"),
    supabase
      .from("matches")
      .select(MATCH_LIST_SELECT)
      .eq("league_id", league.id)
      .or(`status.eq.in_progress,and(scheduled_at.gte.${todayStart},scheduled_at.lt.${todayEnd})`)
      .order("scheduled_at", { nullsFirst: false })
      .limit(30),
    supabase.from("matches").select(MATCH_LIST_SELECT).eq("league_id", league.id).eq("status", "completed").order("updated_at", { ascending: false }).limit(20),
  ]);

  const mySports = sports.filter((s) => canManageSport(access, s.id));
  const myComps = (comps.data ?? []).filter((c) => canManageSport(access, c.sport_id));
  const myCompIds = new Set(myComps.map((c) => c.id));
  const compName = new Map(myComps.map((c) => [c.id, c.name]));
  const ents = (entrants.data ?? []).filter((e) => myCompIds.has(e.competition_id));
  const approved = ents.filter((e) => e.status === "approved").length;
  const pending = ents.filter((e) => e.status === "pending");
  const ms = (matches.data ?? []).filter((m) => myCompIds.has(m.competition_id));
  const playable = ms.filter((m) => m.status !== "bye" && m.status !== "cancelled");
  const scheduled = playable.filter((m) => m.scheduled_at && m.court_id).length;
  const compsWithFixtures = new Set((stages.data ?? []).map((s) => s.competition_id));
  const waivers = (docs.data ?? []).filter((d) => d.kind === "waiver").length;

  const checklist = [
    { done: mySports.length > 0, label: "Enable sports", detail: `${mySports.length} sport${mySports.length === 1 ? "" : "s"}`, href: `${base}/competitions` },
    { done: myComps.length > 0, label: "Create competitions", detail: `${myComps.length} competition${myComps.length === 1 ? "" : "s"}`, href: `${base}/competitions` },
    { done: (venues.count ?? 0) > 0 && (courts.count ?? 0) > 0, label: "Add venues & courts", detail: `${venues.count ?? 0} venues · ${courts.count ?? 0} courts`, href: `${base}/venues` },
    { done: approved >= 2, label: "Approve entrants", detail: `${approved} approved · ${pending.length} pending`, href: `${base}/competitions` },
    { done: myComps.length > 0 && myComps.every((c) => compsWithFixtures.has(c.id)), label: "Generate fixtures", detail: `${myComps.filter((c) => compsWithFixtures.has(c.id)).length}/${myComps.length} competitions`, href: `${base}/competitions` },
    { done: playable.length > 0 && scheduled === playable.length, label: "Schedule matches", detail: `${scheduled}/${playable.length} matches have a time & court`, href: `${base}/schedule` },
    {
      done: !settings.requireWaiverBeforePlay || waivers > 0,
      label: "Publish a waiver",
      detail: settings.requireWaiverBeforePlay ? `${waivers} active waiver${waivers === 1 ? "" : "s"}` : "Not required",
      href: `${base}/documents`,
    },
  ];
  const doneCount = checklist.filter((c) => c.done).length;
  const live = ((todayMatches.data ?? []) as unknown as ConsoleMatch[]).filter((m) => !m.competition || myCompIds.has(m.competition.id));
  const awaitingList = ((awaiting.data ?? []) as unknown as ConsoleMatch[]).filter((m) => !m.competition || myCompIds.has(m.competition.id));

  return (
    <>
      <PageHeader
        eyebrow="Organizer console"
        title={league.name}
        description={`${league.category_label} · ${league.location || "No location set"}`}
        actions={
          <>
            <Button asChild variant="outline">
              <Link href={`${base}/schedule`}>Schedule</Link>
            </Button>
            <Button asChild variant="brand">
              <Link href={`${base}/competitions`}>
                <Trophy /> Competitions
              </Link>
            </Button>
          </>
        }
      />

      <div className="mb-6 grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Competitions" value={myComps.length} hint={`${mySports.length} sports`} />
        <Stat label="Entrants" value={approved} hint={`${pending.length} pending approval`} />
        <Stat label="Matches" value={playable.length} hint={`${playable.filter((m) => m.status === "finalized" || m.status === "forfeit").length} official results`} />
        <Stat label="Live now" value={live.filter((m) => m.status === "in_progress").length} hint={`${awaitingList.length} awaiting confirmation`} />
      </div>

      <div className="grid gap-6 lg:grid-cols-[1fr_1fr]">
        <Card>
          <CardHeader>
            <CardTitle>Setup checklist</CardTitle>
            <CardDescription>
              {doneCount} of {checklist.length} done
            </CardDescription>
            <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-muted">
              <div className="h-full rounded-full bg-brand" style={{ width: `${(doneCount / checklist.length) * 100}%` }} />
            </div>
          </CardHeader>
          <CardContent>
            <ul className="grid gap-1">
              {checklist.map((c) => (
                <li key={c.label}>
                  <Link href={c.href} className="flex items-center gap-3 rounded-lg px-2 py-2 hover:bg-muted">
                    {c.done ? <CheckCircle2 className="size-5 shrink-0 text-success" /> : <Circle className="size-5 shrink-0 text-muted-foreground" />}
                    <span className="flex-1">
                      <span className={c.done ? "text-muted-foreground line-through decoration-1" : "font-medium"}>{c.label}</span>
                      <span className="block text-xs text-muted-foreground">{c.detail}</span>
                    </span>
                    <ArrowRight className="size-4 text-muted-foreground" />
                  </Link>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <ClipboardCheck className="size-4" /> Pending approvals
            </CardTitle>
          </CardHeader>
          <CardContent className="grid gap-3">
            <Link href={`${base}/eligibility`} className="flex items-center justify-between rounded-lg border px-3 py-2.5 hover:bg-muted">
              <span className="text-sm">Eligibility reviews</span>
              <Badge variant={(pendingElig.count ?? 0) > 0 ? "warning" : "secondary"}>{pendingElig.count ?? 0}</Badge>
            </Link>
            {pending.length ? (
              <ul className="grid gap-1.5">
                {pending.slice(0, 8).map((e) => (
                  <li key={e.id}>
                    <Link href={`${base}/competitions/${e.competition_id}?tab=entrants`} className="flex items-center justify-between gap-2 rounded-lg border px-3 py-2 text-sm hover:bg-muted">
                      <span className="min-w-0 truncate">
                        <span className="font-medium">{e.name}</span> <span className="text-muted-foreground">· {compName.get(e.competition_id)}</span>
                      </span>
                      <Badge variant="warning">Review</Badge>
                    </Link>
                  </li>
                ))}
                {pending.length > 8 ? <li className="px-1 text-xs text-muted-foreground">+{pending.length - 8} more</li> : null}
              </ul>
            ) : (
              <p className="text-sm text-muted-foreground">No entries waiting for approval.</p>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Radio className="size-4 text-live" /> Today & live
            </CardTitle>
          </CardHeader>
          <CardContent className="grid gap-2">
            {live.length ? (
              live.map((m) => <MatchRow key={m.id} m={m} tz={tz} href={`/score/${m.id}`} />)
            ) : (
              <EmptyState title="No matches today" description="Matches scheduled for today and live games appear here." className="py-6" />
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Results awaiting confirmation</CardTitle>
            <CardDescription>Completed by scorekeepers; confirm to make them official.</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-2">
            {awaitingList.length ? (
              awaitingList.map((m) => (
                <MatchRow
                  key={m.id}
                  m={m}
                  tz={tz}
                  action={
                    <Button asChild size="sm" variant="brand">
                      <Link href={`/score/${m.id}`}>Review</Link>
                    </Button>
                  }
                />
              ))
            ) : (
              <p className="text-sm text-muted-foreground">Nothing to confirm.</p>
            )}
          </CardContent>
        </Card>
      </div>
    </>
  );
}
