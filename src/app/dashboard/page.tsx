import type { Metadata } from "next";
import Link from "next/link";
import {
  ArrowRight, Bell, CalendarDays, ChevronRight, ClipboardList, FileSignature, GitBranch, Mail, Megaphone, Plus, Search,
  Settings2, Shield, Trophy, UserRound, Users, Whistle,
} from "lucide-react";
import { SiteHeader } from "@/components/shell/site-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Avatar, EmptyState } from "@/components/ui/misc";
import { SportIcon } from "@/components/league/sport-icon";
import { ClearanceBadge } from "@/components/dashboard/clearance";
import { MatchRow } from "@/components/dashboard/match-row";
import { MarkReadOnView } from "@/components/dashboard/mark-read-on-view";
import { StandingsSnapshot } from "@/components/dashboard/standings-snapshot";
import { requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { ROLE_LABELS } from "@/lib/auth";
import { cn, formatDateTime } from "@/lib/utils";
import { loadDashboard } from "./_lib/load";
import { markAnnouncementsRead } from "./actions";
import { AcceptInviteButton } from "./_components";

export const metadata: Metadata = { title: "My dashboard" };

const SPORT_NAMES: Record<string, string> = { basketball: "Basketball", volleyball: "Volleyball", badminton: "Badminton", pickleball: "Pickleball", custom: "Other" };

export default async function DashboardPage({ searchParams }: PageProps<"/dashboard">) {
  const user = await requireUser("/dashboard");
  const { sport: sportParam } = await searchParams;
  const supabase = await createClient();
  const d = await loadDashboard(supabase, user);

  const name = user.profile?.display_name || user.profile?.full_name || user.email;
  const leagueList = [...d.leagues.values()];
  const tzOf = (leagueId: string | undefined) => (leagueId && d.leagues.get(leagueId)?.timezone) || d.defaultTz;
  const leagueName = (leagueId: string | undefined) => (leagueId ? d.leagues.get(leagueId)?.name : undefined);
  const leagueSlug = (leagueId: string) => d.leagues.get(leagueId)?.slug;
  const mine = new Set(d.myEntrantIds);

  // Sport chips: only sports the user actually has
  const sportKeys = Array.from(new Set([
    ...d.competitions.map((c) => c.sport?.sport_key).filter((x): x is string => !!x),
    ...d.stats.map((s) => s.sportKey),
  ]));
  const sportNameByKey = new Map<string, string>();
  for (const c of d.competitions) if (c.sport) sportNameByKey.set(c.sport.sport_key, c.sport.sport_key === "custom" ? c.sport.name : SPORT_NAMES[c.sport.sport_key] ?? c.sport.name);
  const sport = typeof sportParam === "string" && sportKeys.includes(sportParam) ? sportParam : null;
  const bySport = <T,>(xs: T[], key: (x: T) => string | undefined | null) => (sport ? xs.filter((x) => key(x) === sport) : xs);

  const upcoming = bySport(d.upcoming, (m) => m.sport?.sport_key).filter((m) => m.status !== "completed").slice(0, 6);
  const awaiting = bySport(d.upcoming, (m) => m.sport?.sport_key).filter((m) => m.status === "completed");
  const results = bySport(d.results, (m) => m.sport?.sport_key).slice(0, 6);
  const officiating = bySport(d.officiating, (m) => m.sport?.sport_key).slice(0, 5);
  const stats = bySport(d.stats, (s) => s.sportKey);
  const standings = bySport(d.standings, (s) => s.sportKey).slice(0, 4);
  const brackets = bySport(d.brackets, (b) => b.sportKey);

  const needsAction = d.players
    .map((p) => ({ p, c: d.clearances.get(p.id) ?? null }))
    .filter(({ c }) => c && !c.cleared);
  const unreadAnn = d.announcements.filter((a) => a.unread).map((a) => a.id);
  const teamNames = Array.from(new Map([...d.playTeams, ...d.captainTeams].map((t) => [t.id, t])).values());

  const isNew = d.players.length === 0 && d.roleLinks.length === 0 && d.invitations.length === 0 && leagueList.length === 0;

  if (isNew) {
    return (
      <>
        <SiteHeader />
        <main className="mx-auto w-full max-w-3xl flex-1 px-4 py-10">
          <div className="mb-8 text-center">
            <Avatar name={name} src={user.profile?.avatar_url} size={72} className="mx-auto mb-4" />
            <h1 className="font-display text-3xl font-semibold">Welcome, {name.split(" ")[0]}</h1>
            <p className="mt-2 text-muted-foreground">You are not part of any league yet. Join one to see your games, stats and waivers here — or start your own.</p>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <Link href="/leagues" className="group rounded-xl border bg-card p-6 transition-shadow hover:shadow-lg">
              <Search className="mb-3 size-7 text-accent" />
              <div className="font-display text-xl font-semibold">Join a league</div>
              <p className="mt-1 text-sm text-muted-foreground">Browse public leagues and register as a player, a pair or a team.</p>
              <span className="mt-4 inline-flex items-center gap-1 text-sm font-medium">Browse leagues <ArrowRight className="size-4 transition-transform group-hover:translate-x-0.5" /></span>
            </Link>
            <Link href="/leagues/new" className="group rounded-xl border bg-primary p-6 text-primary-foreground transition-shadow hover:shadow-lg">
              <Plus className="mb-3 size-7 text-accent" />
              <div className="font-display text-xl font-semibold">Create a league</div>
              <p className="mt-1 text-sm text-primary-foreground/75">Set up sports, competitions, waivers and eligibility rules in a few minutes.</p>
              <span className="mt-4 inline-flex items-center gap-1 text-sm font-medium">Get started <ArrowRight className="size-4 transition-transform group-hover:translate-x-0.5" /></span>
            </Link>
          </div>
          <p className="mt-8 text-center text-sm text-muted-foreground">Got an invitation from a team captain? Open the link in the email — it will show up here once you sign in with that address.</p>
        </main>
      </>
    );
  }

  return (
    <>
      <SiteHeader />
      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:py-8">
        {/* Profile */}
        <section className="relative mb-6 overflow-hidden rounded-2xl border bg-primary text-primary-foreground">
          <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_85%_-20%,var(--accent),transparent_55%)] opacity-35" aria-hidden />
          <div className="relative flex flex-col gap-5 p-5 sm:flex-row sm:items-center sm:p-7">
            <Avatar name={name} src={user.profile?.avatar_url || d.players.find((p) => p.photo_url)?.photo_url} size={76} className="ring-4 ring-white/15" />
            <div className="min-w-0 flex-1">
              <div className="text-xs font-semibold uppercase tracking-[0.16em] text-primary-foreground/60">My dashboard</div>
              <h1 className="font-display text-2xl font-semibold sm:text-3xl">{name}</h1>
              <div className="mt-3 flex flex-wrap gap-1.5">
                {leagueList.map((l) => (
                  <Link key={l.id} href={`/l/${l.slug}`} className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-2.5 py-1 text-xs font-medium hover:bg-white/20">
                    <span className="size-2 rounded-full" style={{ background: l.secondary_color }} aria-hidden />
                    {l.name}
                  </Link>
                ))}
              </div>
              {teamNames.length > 0 && (
                <div className="mt-2 flex flex-wrap items-center gap-1.5 text-xs text-primary-foreground/75">
                  <Users className="size-3.5" />
                  {teamNames.map((t) => t.name).join(" · ")}
                </div>
              )}
            </div>
            <div className="flex gap-2 sm:flex-col">
              <Button asChild variant="secondary" size="sm"><Link href="/dashboard/profile"><UserRound /> Edit profile</Link></Button>
              <Button asChild variant="ghost" size="sm" className="text-primary-foreground hover:bg-white/10"><Link href="/dashboard/documents"><FileSignature /> My documents</Link></Button>
            </div>
          </div>
        </section>

        {/* Pending invitations */}
        {d.invitations.length > 0 && (
          <section className="mb-6 grid gap-2">
            {d.invitations.map((inv) => (
              <div key={inv.id} className="flex flex-col gap-3 rounded-xl border border-accent/50 bg-accent/10 p-4 sm:flex-row sm:items-center">
                <Mail className="hidden size-5 shrink-0 text-accent sm:block" />
                <div className="min-w-0 flex-1 text-sm">
                  <div className="font-semibold">You&apos;re invited to join {inv.league?.name ?? "a league"} as {ROLE_LABELS[inv.role].toLowerCase()}</div>
                  <div className="text-muted-foreground">{inv.team?.name ? `Team: ${inv.team.name} · ` : ""}Sent {formatDateTime(inv.created_at, d.defaultTz, { weekday: undefined, hour: undefined, minute: undefined })}</div>
                </div>
                <div className="flex gap-2">
                  <Button asChild variant="ghost" size="sm"><Link href={`/invite/${inv.token}`}>Details</Link></Button>
                  <AcceptInviteButton token={inv.token} />
                </div>
              </div>
            ))}
          </section>
        )}

        {/* Waiver / eligibility actions */}
        {needsAction.length > 0 && (
          <section className="mb-6 grid gap-2">
            {needsAction.map(({ p, c }) => {
              const l = p.league!;
              const doc = c!.waiversRequired ? c!.documents[0] : undefined;
              const pendingRules = c!.eligibility;
              return (
                <div key={p.id} className="flex flex-col gap-3 rounded-xl border border-warning/50 bg-warning/10 p-4 sm:flex-row sm:items-center">
                  <Shield className="hidden size-5 shrink-0 text-[oklch(0.55_0.13_70)] sm:block" />
                  <div className="min-w-0 flex-1 text-sm">
                    <div className="flex flex-wrap items-center gap-2 font-semibold">{l.name} <ClearanceBadge clearance={c} /></div>
                    <div className="mt-0.5 text-muted-foreground">
                      {c!.waiversRequired && c!.documents.length > 0 && <>To sign: {c!.documents.map((x) => x.title).join(", ")}. </>}
                      {pendingRules.length > 0 && <>Eligibility: {pendingRules.map((r) => `${r.label} (${r.status === "missing" ? "not submitted" : r.status})`).join(", ")}.</>}
                    </div>
                  </div>
                  <div className="flex gap-2">
                    {pendingRules.some((r) => r.status === "missing" || r.status === "rejected") && (
                      <Button asChild variant="outline" size="sm"><Link href={`/l/${l.slug}/register#eligibility`}>Submit proof</Link></Button>
                    )}
                    {doc && <Button asChild size="sm"><Link href={`/sign/${doc.template_id}?player=${p.id}`}><FileSignature /> Sign now</Link></Button>}
                  </div>
                </div>
              );
            })}
          </section>
        )}

        {/* Sport filter */}
        {sportKeys.length > 1 && (
          <nav aria-label="Filter by sport" className="-mx-4 mb-6 flex gap-2 overflow-x-auto px-4 pb-1">
            <Chip href="/dashboard" active={!sport}>All sports</Chip>
            {sportKeys.map((k) => (
              <Chip key={k} href={`/dashboard?sport=${k}`} active={sport === k}>
                <SportIcon sport={k} className="size-3.5" /> {sportNameByKey.get(k) ?? SPORT_NAMES[k] ?? k}
              </Chip>
            ))}
          </nav>
        )}

        <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_360px]">
          <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] content-start gap-6">
            {/* Upcoming */}
            <Card>
              <CardHeader className="flex-row items-center justify-between">
                <CardTitle className="flex items-center gap-2"><CalendarDays className="size-4 text-muted-foreground" /> Upcoming games</CardTitle>
              </CardHeader>
              <CardContent>
                {upcoming.length ? (
                  <div className="grid grid-cols-[minmax(0,1fr)] gap-2 sm:grid-cols-2">
                    {upcoming.map((m) => <MatchRow key={m.id} match={m} tz={tzOf(m.league_id)} mine={mine} leagueName={d.leagues.size > 1 ? leagueName(m.league_id) : undefined} />)}
                  </div>
                ) : (
                  <p className="text-sm text-muted-foreground">No games scheduled{sport ? " in this sport" : ""} yet. Fixtures appear here as soon as the organizers publish them.</p>
                )}
                {awaiting.length > 0 && (
                  <p className="mt-3 text-xs text-muted-foreground">{awaiting.length} game{awaiting.length > 1 ? "s" : ""} awaiting official confirmation.</p>
                )}
              </CardContent>
            </Card>

            {officiating.length > 0 && (
              <Card>
                <CardHeader className="flex-row items-center justify-between">
                  <CardTitle className="flex items-center gap-2"><Whistle className="size-4 text-muted-foreground" /> Games I officiate</CardTitle>
                  <Button asChild variant="ghost" size="sm"><Link href="/score">Scoring <ChevronRight /></Link></Button>
                </CardHeader>
                <CardContent className="grid grid-cols-[minmax(0,1fr)] gap-2 sm:grid-cols-2">
                  {officiating.map((m) => <MatchRow key={m.id} match={m} tz={tzOf(m.league_id)} mine={new Set()} leagueName={leagueName(m.league_id)} href={`/score/${m.id}`} />)}
                </CardContent>
              </Card>
            )}

            {/* Results */}
            <Card>
              <CardHeader><CardTitle className="flex items-center gap-2"><Trophy className="size-4 text-muted-foreground" /> Recent results</CardTitle></CardHeader>
              <CardContent>
                {results.length ? (
                  <div className="grid grid-cols-[minmax(0,1fr)] gap-2 sm:grid-cols-2">
                    {results.map((m) => <MatchRow key={m.id} match={m} tz={tzOf(m.league_id)} mine={mine} leagueName={d.leagues.size > 1 ? leagueName(m.league_id) : undefined} />)}
                  </div>
                ) : (
                  <p className="text-sm text-muted-foreground">No official results yet.</p>
                )}
              </CardContent>
            </Card>

            {/* Stats */}
            {stats.length > 0 && (
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2"><ClipboardList className="size-4 text-muted-foreground" /> My statistics</CardTitle>
                  <CardDescription>Per-game averages from official box scores.</CardDescription>
                </CardHeader>
                <CardContent className="grid gap-5">
                  {stats.map((s) => (
                    <div key={s.sportKey}>
                      <div className="mb-2 flex items-center gap-2 text-sm font-semibold">
                        <SportIcon sport={s.sportKey} /> {s.sportName}
                        <span className="font-normal text-muted-foreground">· {s.games} game{s.games === 1 ? "" : "s"}</span>
                      </div>
                      <div className="grid grid-cols-3 gap-2 sm:grid-cols-4 xl:grid-cols-6">
                        {s.columns.map(({ col, avg, total }) => (
                          <div key={col.key} className="rounded-lg border bg-muted/30 px-3 py-2" title={col.label}>
                            <div className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">{col.abbr}</div>
                            <div className="font-score text-2xl font-semibold leading-tight">{avg.toFixed(avg >= 10 || Number.isInteger(avg) ? (Number.isInteger(avg) ? 0 : 1) : 1)}</div>
                            <div className="text-[11px] text-muted-foreground">{total} total</div>
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}
                </CardContent>
              </Card>
            )}

            {/* Standings */}
            {standings.length > 0 && (
              <Card>
                <CardHeader><CardTitle className="flex items-center gap-2"><Trophy className="size-4 text-muted-foreground" /> Standings</CardTitle></CardHeader>
                <CardContent className="grid gap-5 md:grid-cols-2">
                  {standings.map((s) => {
                    const slug = leagueSlug(s.leagueId);
                    return s.tables.map((t) => (
                      <div key={`${s.competitionId}-${t.stageId}-${t.groupLabel}`} className="min-w-0">
                        <div className="mb-1.5 flex items-center gap-2 text-sm font-semibold">
                          <SportIcon sport={s.sportKey} />
                          <Link href={slug ? `/l/${slug}/competitions/${s.competitionId}` : "#"} className="truncate hover:underline">
                            {s.competitionName}{t.groupLabel ? ` · Group ${t.groupLabel}` : s.tables.length > 1 ? ` · ${t.stageName}` : ""}
                          </Link>
                        </div>
                        <StandingsSnapshot table={t} sportKey={s.sportKey} highlightEntrantIds={d.myEntrantIds} />
                      </div>
                    ));
                  })}
                </CardContent>
              </Card>
            )}

            {/* Brackets */}
            {brackets.length > 0 && (
              <Card>
                <CardHeader><CardTitle className="flex items-center gap-2"><GitBranch className="size-4 text-muted-foreground" /> My brackets</CardTitle></CardHeader>
                <CardContent className="grid-cols-[minmax(0,1fr)] grid gap-2">
                  {brackets.map((b) => {
                    const slug = leagueSlug(b.leagueId);
                    return (
                      <Link key={b.competitionId} href={slug ? `/l/${slug}/competitions/${b.competitionId}` : "#"} className="flex items-center gap-3 rounded-lg border p-3 hover:bg-muted/40">
                        <SportIcon sport={b.sportKey} className="size-5 text-muted-foreground" />
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-sm font-medium">{b.competitionName}</div>
                          <div className="text-xs text-muted-foreground">{leagueName(b.leagueId)} · {b.stageNames.join(", ")}</div>
                        </div>
                        {b.myAlive ? <Badge variant="success">Still in</Badge> : <Badge variant="outline">Done</Badge>}
                        <ChevronRight className="size-4 text-muted-foreground" />
                      </Link>
                    );
                  })}
                </CardContent>
              </Card>
            )}
          </div>

          {/* Sidebar */}
          <aside className="grid min-w-0 grid-cols-[minmax(0,1fr)] content-start gap-6">
            {d.players.length > 0 && (
              <Card>
                <CardHeader><CardTitle className="flex items-center gap-2"><Shield className="size-4 text-muted-foreground" /> Eligibility &amp; waivers</CardTitle></CardHeader>
                <CardContent className="grid-cols-[minmax(0,1fr)] grid gap-2">
                  {d.players.map((p) => {
                    const c = d.clearances.get(p.id) ?? null;
                    const doc = c && c.waiversRequired ? c.documents[0] : undefined;
                    return (
                      <div key={p.id} className="flex items-center gap-3 rounded-lg border p-3">
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-sm font-medium">{p.league!.name}</div>
                          <ClearanceBadge clearance={c} className="mt-1" />
                        </div>
                        {doc ? (
                          <Button asChild size="sm"><Link href={`/sign/${doc.template_id}?player=${p.id}`}>Sign now</Link></Button>
                        ) : (
                          <Button asChild variant="ghost" size="sm"><Link href={`/l/${p.league!.slug}/register`}>Details</Link></Button>
                        )}
                      </div>
                    );
                  })}
                </CardContent>
              </Card>
            )}

            {d.roleLinks.length > 0 && (
              <Card>
                <CardHeader><CardTitle className="flex items-center gap-2"><Settings2 className="size-4 text-muted-foreground" /> My roles</CardTitle></CardHeader>
                <CardContent className="grid-cols-[minmax(0,1fr)] grid gap-1.5">
                  {d.roleLinks.map((r) => (
                    <Link key={r.href + r.label + r.leagueName} href={r.href} className="flex items-center gap-3 rounded-lg px-2 py-2 hover:bg-muted">
                      <span className={cn("flex size-8 items-center justify-center rounded-lg", r.kind === "staff" ? "bg-primary text-primary-foreground" : r.kind === "captain" ? "bg-accent/25" : "bg-muted")}>
                        {r.kind === "staff" ? <Settings2 className="size-4" /> : r.kind === "captain" ? <Users className="size-4" /> : <Whistle className="size-4" />}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium">{r.label}</span>
                        <span className="block truncate text-xs text-muted-foreground">{r.leagueName}</span>
                      </span>
                      <ChevronRight className="size-4 text-muted-foreground" />
                    </Link>
                  ))}
                </CardContent>
              </Card>
            )}

            <Card id="announcements">
              <CardHeader><CardTitle className="flex items-center gap-2"><Megaphone className="size-4 text-muted-foreground" /> Announcements {unreadAnn.length > 0 && <Badge variant="live">{unreadAnn.length} new</Badge>}</CardTitle></CardHeader>
              <CardContent className="grid-cols-[minmax(0,1fr)] grid gap-3">
                {d.announcements.length ? d.announcements.map((a) => (
                  <article key={a.id} id={`ann-${a.id}`} className={cn("relative rounded-lg border p-3", a.unread && "border-accent/60 bg-accent/5")}>
                    {a.unread && <span className="absolute right-3 top-3 size-2 rounded-full bg-live" aria-label="Unread" />}
                    <div className="pr-4 text-sm font-semibold">{a.title}</div>
                    <div className="mt-0.5 text-xs text-muted-foreground">
                      {leagueName(a.league_id)} · {a.scope === "team" ? "Team" : a.scope === "captains" ? "Captains" : a.scope === "league" ? "League" : a.scope.charAt(0).toUpperCase() + a.scope.slice(1)} · {formatDateTime(a.published_at, tzOf(a.league_id))}
                    </div>
                    {a.body && <p className="mt-1.5 line-clamp-3 whitespace-pre-line text-sm text-muted-foreground">{a.body}</p>}
                    {a.event_at && <div className="mt-1.5 text-xs font-medium">{formatDateTime(a.event_at, tzOf(a.league_id))}{a.event_location ? ` · ${a.event_location}` : ""}</div>}
                  </article>
                )) : <p className="text-sm text-muted-foreground">Nothing new.</p>}
                <MarkReadOnView ids={unreadAnn} action={markAnnouncementsRead} />
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="flex-row items-center justify-between">
                <CardTitle className="flex items-center gap-2"><Bell className="size-4 text-muted-foreground" /> Notifications {d.unreadNotifications > 0 && <Badge variant="live">{d.unreadNotifications}</Badge>}</CardTitle>
                <Button asChild variant="ghost" size="sm"><Link href="/dashboard/notifications">All <ChevronRight /></Link></Button>
              </CardHeader>
              <CardContent className="grid-cols-[minmax(0,1fr)] grid gap-1">
                {d.notifications.length ? d.notifications.map((n) => (
                  <a key={n.id} href={`/dashboard/notifications/${n.id}`} className="flex gap-2.5 rounded-lg px-2 py-2 hover:bg-muted">
                    <span className={cn("mt-1.5 size-2 shrink-0 rounded-full", n.read_at ? "bg-transparent" : "bg-live")} aria-hidden />
                    <span className="min-w-0">
                      <span className={cn("block truncate text-sm", !n.read_at && "font-semibold")}>{n.title}</span>
                      {n.body && <span className="block truncate text-xs text-muted-foreground">{n.body}</span>}
                    </span>
                  </a>
                )) : <p className="text-sm text-muted-foreground">You&apos;re all caught up.</p>}
              </CardContent>
            </Card>

            {leagueList.length > 0 && (
              <Card>
                <CardHeader><CardTitle className="text-sm">Register &amp; join</CardTitle></CardHeader>
                <CardContent className="grid-cols-[minmax(0,1fr)] grid gap-1.5">
                  {leagueList.map((l) => (
                    <Link key={l.id} href={`/l/${l.slug}/register`} className="flex items-center justify-between rounded-lg px-2 py-1.5 text-sm hover:bg-muted">
                      <span className="truncate">{l.name}</span>
                      <span className="text-xs text-muted-foreground">Registration <ChevronRight className="inline size-3" /></span>
                    </Link>
                  ))}
                  <Button asChild variant="outline" size="sm" className="mt-2"><Link href="/leagues"><Search /> Find another league</Link></Button>
                </CardContent>
              </Card>
            )}
          </aside>
        </div>
        {d.players.length === 0 && leagueList.length > 0 && (
          <EmptyState className="mt-6" title="No player profile yet" description="You have a role in a league but aren't registered as a player anywhere." action={<Button asChild variant="outline"><Link href="/leagues">Find a league</Link></Button>} />
        )}
      </main>
    </>
  );
}

function Chip({ href, active, children }: { href: string; active: boolean; children: React.ReactNode }) {
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className={cn(
        "inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full border px-3.5 text-sm font-medium transition-colors",
        active ? "border-primary bg-primary text-primary-foreground" : "bg-card hover:bg-muted",
      )}
    >
      {children}
    </Link>
  );
}
