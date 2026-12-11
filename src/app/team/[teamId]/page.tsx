import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, CalendarDays, ClipboardCheck, ExternalLink, Lock, Megaphone, Settings, ShieldAlert, Trophy, Users } from "lucide-react";
import { SiteHeader } from "@/components/shell/site-header";
import { BrandStyle } from "@/components/shell/brand-style";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox, Input, Select, Textarea } from "@/components/ui/input";
import { Field } from "@/components/ui/label";
import { Alert, EmptyState } from "@/components/ui/misc";
import { SubmitButton } from "@/components/ui/submit-button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { SportIcon } from "@/components/league/sport-icon";
import { ActionForm } from "@/components/dashboard/action-form";
import { ClearanceBadge, EligibilityStatusBadge, parseClearance } from "@/components/dashboard/clearance";
import { ConfirmSubmit } from "@/components/dashboard/confirm-submit";
import { MatchRow } from "@/components/dashboard/match-row";
import { getLeagueContext } from "@/lib/auth";
import { competitionRules, ENTRANT_TYPE_LABELS, MATCH_LIST_SELECT, type MatchListItem } from "@/lib/data/competition";
import { createClient } from "@/lib/supabase/server";
import { contrastText, formatDateTime, initials } from "@/lib/utils";
import { postTeamAnnouncement, registerTeam, removeFromRoster, submitTeamEligibility, updateRosterEntry, updateTeam, withdrawEntry } from "./actions";
import { AddPlayerDialog } from "./_components/add-player";
import { InvitePlayerDialog } from "./_components/invite-player";

export const metadata: Metadata = { title: "Team console" };

function hoursAgoIso(h: number) {
  return new Date(Date.now() - h * 3600_000).toISOString();
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ENTRY_STATUS: Record<string, "warning" | "success" | "destructive" | "outline"> = { pending: "warning", approved: "success", rejected: "destructive", withdrawn: "outline" };
const ENTRY_LABEL: Record<string, string> = { pending: "Pending approval", approved: "Approved", rejected: "Rejected", withdrawn: "Withdrawn" };

export default async function TeamConsolePage({ params, searchParams }: PageProps<"/team/[teamId]">) {
  const { teamId } = await params;
  const { tab } = await searchParams;
  if (!UUID.test(teamId)) notFound();
  const supabase = await createClient();
  const { data: team } = await supabase.from("teams").select("*, league:leagues(slug)").eq("id", teamId).maybeSingle();
  if (!team || !team.league) notFound();
  const { league, access, settings } = await getLeagueContext(team.league.slug);
  const canManage = access.captainTeamIds.includes(team.id) || access.isStaff;

  if (!canManage) {
    return (
      <>
        <SiteHeader />
        <main className="mx-auto flex w-full max-w-lg flex-1 flex-col justify-center px-4 py-16">
          <EmptyState
            icon={<Lock />}
            title="403 — Captains only"
            description={`Only the captain of ${team.name} and ${league.name} staff can open the team console.`}
            action={<div className="flex gap-2"><Button asChild variant="outline"><Link href={`/l/${league.slug}/teams`}>Public team page</Link></Button><Button asChild><Link href="/dashboard">Dashboard</Link></Button></div>}
          />
        </main>
      </>
    );
  }

  const tz = league.timezone || "Asia/Manila";
  const nowIso = new Date().toISOString();
  const [entrantsRes, rulesRes, openCompsRes, leaguePlayersRes, invitesRes, annRes, clearanceRes] = await Promise.all([
    supabase.from("entrants").select("id, name, status, competition_id, created_at, competition:competitions(id, name, status, entrant_type, rules, registration_deadline, sport:sports(name, sport_key))").eq("team_id", team.id).order("created_at"),
    supabase.from("eligibility_rules").select("id, kind, label, config, requires_proof").eq("league_id", league.id).eq("enabled", true).not("kind", "in", "(open,invited)"),
    supabase.from("competitions").select("id, name, status, entrant_type, rules, rules_text, registration_deadline, registration_opens_at, sport:sports(name, sport_key)").eq("league_id", league.id).eq("status", "registration").eq("entrant_type", "team").order("name"),
    supabase.from("players").select("id, first_name, last_name, display_name, graduation_batch, user_id").eq("league_id", league.id).order("last_name").limit(1000),
    supabase.from("invitations").select("id, email, token, player_id, accepted_at, created_at").eq("team_id", team.id).order("created_at", { ascending: false }),
    supabase.from("announcements").select("id, title, body, published_at, created_by").eq("team_id", team.id).eq("scope", "team").order("published_at", { ascending: false }).limit(20),
    supabase.rpc("team_clearance", { p_team: team.id }),
  ]);
  const entrants = entrantsRes.data ?? [];
  const activeEntrants = entrants.filter((e) => e.status !== "withdrawn" && e.status !== "rejected");
  const entrantIds = entrants.map((e) => e.id);
  const activeIds = activeEntrants.map((e) => e.id);
  const showBatch = (rulesRes.data ?? []).some((r) => r.kind === "alumni" || r.kind === "graduation_batch");
  // Only rules that need proof are reviewed by staff (and count towards clearance).
  const rules = (rulesRes.data ?? []).filter((r) => r.requires_proof);

  const [rosterRes, upcomingRes, resultsRes] = await Promise.all([
    entrantIds.length
      ? supabase.from("entrant_players").select("entrant_id, player_id, jersey_number, is_captain, competition_id, player:players(id, first_name, last_name, display_name, photo_url, user_id, graduation_batch)").in("entrant_id", entrantIds)
      : Promise.resolve({ data: [] as never[] }),
    activeIds.length
      ? supabase.from("matches").select(MATCH_LIST_SELECT).or(`entrant1_id.in.(${activeIds.join(",")}),entrant2_id.in.(${activeIds.join(",")})`).in("status", ["scheduled", "in_progress", "postponed", "completed"]).order("scheduled_at", { nullsFirst: false }).limit(30)
      : Promise.resolve({ data: [] as never[] }),
    activeIds.length
      ? supabase.from("matches").select(MATCH_LIST_SELECT).or(`entrant1_id.in.(${activeIds.join(",")}),entrant2_id.in.(${activeIds.join(",")})`).in("status", ["finalized", "forfeit"]).order("scheduled_at", { ascending: false }).limit(30)
      : Promise.resolve({ data: [] as never[] }),
  ]);
  const roster = rosterRes.data ?? [];
  const rosterPlayerIds = Array.from(new Set(roster.map((r) => r.player_id)));
  const [contactsRes, eligRes] = await Promise.all([
    rosterPlayerIds.length ? supabase.from("player_contacts").select("player_id, email").in("player_id", rosterPlayerIds) : Promise.resolve({ data: [] as never[] }),
    rosterPlayerIds.length && rules.length ? supabase.from("player_eligibility").select("player_id, rule_id, status, review_note, evidence").in("player_id", rosterPlayerIds) : Promise.resolve({ data: [] as never[] }),
  ]);
  const emailOf = new Map((contactsRes.data ?? []).map((c) => [c.player_id, c.email]));
  const eligOf = new Map((eligRes.data ?? []).map((e) => [`${e.player_id}:${e.rule_id}`, e]));
  const clearance = new Map((clearanceRes.data ?? []).map((c) => [c.player_id, parseClearance(c.clearance)]));
  const pendingInvite = new Map((invitesRes.data ?? []).filter((i) => !i.accepted_at && i.player_id).map((i) => [i.player_id!, i]));
  const upcoming = ((upcomingRes.data ?? []) as unknown as MatchListItem[]).filter((m) => m.status !== "completed" && (!m.scheduled_at || m.scheduled_at > hoursAgoIso(12) || m.status === "in_progress"));
  const results = (resultsRes.data ?? []) as unknown as MatchListItem[];
  const mine = new Set(activeIds);

  // distinct roster players for the eligibility / clearance view
  const players = rosterPlayerIds.map((id) => roster.find((r) => r.player_id === id)!.player!).filter(Boolean).sort((a, b) => a.last_name.localeCompare(b.last_name));
  const registeredCompIds = new Set(entrants.filter((e) => e.status !== "withdrawn").map((e) => e.competition_id));
  const openComps = (openCompsRes.data ?? []).filter((c) => !registeredCompIds.has(c.id) && (!c.registration_deadline || c.registration_deadline > nowIso));
  const notCleared = players.filter((p) => clearance.get(p.id) && !clearance.get(p.id)!.cleared).length;
  const color = team.primary_color ?? league.primary_color;
  const defaultTab = typeof tab === "string" ? tab : "roster";

  return (
    <>
      <SiteHeader />
      <BrandStyle primary={league.primary_color} secondary={league.secondary_color}>
        <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:py-8">
          <Link href="/dashboard" className="mb-4 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="size-4" /> Dashboard</Link>

          <section className="mb-6 flex flex-col gap-4 rounded-2xl border bg-card p-5 sm:flex-row sm:items-center">
            <div className="flex size-16 shrink-0 items-center justify-center overflow-hidden rounded-xl text-xl font-bold" style={{ background: color, color: contrastText(color) }}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {team.logo_url ? <img src={team.logo_url} alt="" className="size-full object-cover" /> : initials(team.name)}
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">Captain console · {league.name}</div>
              <h1 className="truncate font-display text-2xl font-semibold sm:text-3xl">{team.name}</h1>
              <div className="mt-1 flex flex-wrap gap-2 text-xs">
                <Badge variant="outline"><Users className="size-3" /> {players.length} player{players.length === 1 ? "" : "s"}</Badge>
                <Badge variant="outline"><Trophy className="size-3" /> {activeEntrants.length} competition{activeEntrants.length === 1 ? "" : "s"}</Badge>
                {players.length > 0 && (notCleared ? <Badge variant="warning"><ShieldAlert className="size-3" /> {notCleared} not cleared</Badge> : <Badge variant="success">All cleared</Badge>)}
                {team.graduation_batch && <Badge variant="outline">Batch {team.graduation_batch}</Badge>}
              </div>
            </div>
            <Button asChild variant="outline" size="sm"><Link href={`/l/${league.slug}`}><ExternalLink /> League portal</Link></Button>
          </section>

          <Tabs defaultValue={defaultTab}>
            <TabsList className="w-full justify-start sm:w-auto">
              <TabsTrigger value="roster"><Users className="mr-1.5 size-4" /> Roster</TabsTrigger>
              <TabsTrigger value="eligibility"><ClipboardCheck className="mr-1.5 size-4" /> Eligibility</TabsTrigger>
              <TabsTrigger value="schedule"><CalendarDays className="mr-1.5 size-4" /> Schedule</TabsTrigger>
              <TabsTrigger value="register"><Trophy className="mr-1.5 size-4" /> Register</TabsTrigger>
              <TabsTrigger value="announcements"><Megaphone className="mr-1.5 size-4" /> Announce</TabsTrigger>
              <TabsTrigger value="profile"><Settings className="mr-1.5 size-4" /> Team</TabsTrigger>
            </TabsList>

            {/* ---------------- Roster ---------------- */}
            <TabsContent value="roster" className="grid gap-5">
              {entrants.length === 0 && (
                <EmptyState icon={<Trophy />} title="Not registered in any competition yet" description="Rosters are kept per competition. Register your team first, then add players." />
              )}
              {entrants.map((e) => {
                const comp = e.competition;
                const r = comp ? competitionRules(comp) : {};
                const rows = roster.filter((x) => x.entrant_id === e.id).sort((a, b) => (Number(a.jersey_number) || 999) - (Number(b.jersey_number) || 999));
                const full = !!r.rosterMax && rows.length >= r.rosterMax;
                const short = !!r.rosterMin && rows.length < r.rosterMin;
                const inactive = e.status === "withdrawn" || e.status === "rejected" || comp?.status === "completed";
                const busyIds = new Set(roster.filter((x) => x.competition_id === e.competition_id).map((x) => x.player_id));
                return (
                  <Card key={e.id} className={inactive ? "opacity-70" : undefined}>
                    <CardHeader className="flex-row flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0">
                        <CardTitle className="flex flex-wrap items-center gap-2">
                          {comp?.sport && <SportIcon sport={comp.sport.sport_key} />}
                          {comp?.name ?? "Competition"}
                          <Badge variant={ENTRY_STATUS[e.status]}>{ENTRY_LABEL[e.status]}</Badge>
                          {comp?.status === "completed" && <Badge variant="outline">Completed</Badge>}
                        </CardTitle>
                        <CardDescription>
                          {rows.length} player{rows.length === 1 ? "" : "s"}
                          {r.rosterMin || r.rosterMax ? ` · roster ${r.rosterMin ?? 0}–${r.rosterMax ?? "∞"}` : ""}
                          {comp?.registration_deadline ? ` · roster changes until ${formatDateTime(comp.registration_deadline, tz)}` : ""}
                        </CardDescription>
                      </div>
                      {!inactive && (
                        <div className="flex gap-2">
                          <AddPlayerDialog
                            teamId={team.id}
                            entrantId={e.id}
                            competitionName={comp?.name ?? ""}
                            showBatch={showBatch}
                            full={full}
                            players={(leaguePlayersRes.data ?? []).map((p) => ({ id: p.id, name: `${p.first_name} ${p.last_name}`, batch: p.graduation_batch, claimed: !!p.user_id, busy: busyIds.has(p.id) }))}
                          />
                          {e.status === "pending" && (
                            <ActionForm action={withdrawEntry}>
                              <input type="hidden" name="team_id" value={team.id} />
                              <input type="hidden" name="entrant_id" value={e.id} />
                              <ConfirmSubmit variant="ghost" size="sm" message={`Withdraw ${team.name} from ${comp?.name}?`}>Withdraw</ConfirmSubmit>
                            </ActionForm>
                          )}
                        </div>
                      )}
                    </CardHeader>
                    <CardContent className="grid gap-2">
                      {short && !inactive && <Alert variant="warning">Add at least {r.rosterMin! - rows.length} more player{r.rosterMin! - rows.length === 1 ? "" : "s"} to reach the minimum roster of {r.rosterMin}.</Alert>}
                      {full && !inactive && <Alert>Roster is full ({r.rosterMax} players).</Alert>}
                      {rows.length === 0 ? (
                        <p className="text-sm text-muted-foreground">No players yet.</p>
                      ) : (
                        <ul className="divide-y rounded-lg border">
                          {rows.map((row) => {
                            const p = row.player!;
                            const inv = pendingInvite.get(p.id);
                            return (
                              <li key={row.player_id} className="flex flex-col gap-2 p-3 sm:flex-row sm:items-center">
                                <div className="flex min-w-0 flex-1 items-center gap-3">
                                  <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-muted font-score text-base font-semibold">{row.jersey_number ?? "–"}</span>
                                  <div className="min-w-0">
                                    <div className="flex flex-wrap items-center gap-1.5 text-sm font-medium">
                                      {p.first_name} {p.last_name}
                                      {row.is_captain && <Badge variant="brand">C</Badge>}
                                      {!p.user_id && (inv ? <Badge variant="outline">Invited</Badge> : <Badge variant="outline">No account</Badge>)}
                                    </div>
                                    <div className="mt-0.5"><ClearanceBadge clearance={clearance.get(p.id) ?? null} /></div>
                                  </div>
                                </div>
                                {!inactive && (
                                  <div className="flex flex-wrap items-center gap-1">
                                    <ActionForm action={updateRosterEntry} className="flex items-center gap-1.5">
                                      <input type="hidden" name="team_id" value={team.id} />
                                      <input type="hidden" name="entrant_id" value={e.id} />
                                      <input type="hidden" name="player_id" value={p.id} />
                                      <Input name="jersey_number" defaultValue={row.jersey_number ?? ""} maxLength={4} inputMode="numeric" aria-label={`Jersey number for ${p.first_name}`} className="h-8 w-16 text-center" />
                                      <label className="flex items-center gap-1 text-xs text-muted-foreground"><Checkbox name="is_captain" defaultChecked={row.is_captain} /> Capt.</label>
                                      <SubmitButton size="sm" variant="outline">Save</SubmitButton>
                                    </ActionForm>
                                    {!p.user_id && <InvitePlayerDialog teamId={team.id} playerId={p.id} playerName={`${p.first_name} ${p.last_name}`} email={emailOf.get(p.id)} />}
                                    <ActionForm action={removeFromRoster}>
                                      <input type="hidden" name="team_id" value={team.id} />
                                      <input type="hidden" name="entrant_id" value={e.id} />
                                      <input type="hidden" name="player_id" value={p.id} />
                                      <ConfirmSubmit variant="ghost" size="sm" className="text-destructive" message={`Remove ${p.first_name} ${p.last_name} from this roster?`}>Remove</ConfirmSubmit>
                                    </ActionForm>
                                  </div>
                                )}
                              </li>
                            );
                          })}
                        </ul>
                      )}
                    </CardContent>
                  </Card>
                );
              })}
              {(invitesRes.data ?? []).some((i) => !i.accepted_at) && (
                <Card>
                  <CardHeader><CardTitle className="text-sm">Pending invitations</CardTitle></CardHeader>
                  <CardContent className="grid gap-1.5 text-sm">
                    {(invitesRes.data ?? []).filter((i) => !i.accepted_at).map((i) => (
                      <div key={i.id} className="flex items-center justify-between gap-2">
                        <span className="truncate">{i.email}</span>
                        <span className="shrink-0 text-xs text-muted-foreground">{formatDateTime(i.created_at, tz)}</span>
                      </div>
                    ))}
                  </CardContent>
                </Card>
              )}
            </TabsContent>

            {/* ---------------- Eligibility ---------------- */}
            <TabsContent value="eligibility" className="grid gap-5">
              <Alert>
                <span className="inline-flex items-start gap-1.5"><Lock className="mt-0.5 size-3.5 shrink-0" /> You see each player&apos;s clearance status only. Signatures and uploaded evidence stay private to the player and league staff.</span>
              </Alert>
              {players.length === 0 ? (
                <EmptyState title="No players on your rosters yet" />
              ) : (
                <Card>
                  <CardHeader><CardTitle>Clearance by player</CardTitle><CardDescription>Waivers must be signed by each player from their own account.</CardDescription></CardHeader>
                  <CardContent className="grid gap-2">
                    {players.map((p) => {
                      const c = clearance.get(p.id) ?? null;
                      return (
                        <div key={p.id} className="rounded-lg border p-3">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="text-sm font-medium">{p.first_name} {p.last_name}{showBatch && p.graduation_batch ? <span className="ml-1 text-xs font-normal text-muted-foreground">· Batch {p.graduation_batch}</span> : null}</div>
                            <ClearanceBadge clearance={c} />
                          </div>
                          {c && !c.cleared && (
                            <div className="mt-2 grid gap-1 text-xs text-muted-foreground">
                              {c.waiversRequired && c.documents.length > 0 && <div>Unsigned: {c.documents.map((d) => d.title).join(", ")}{!p.user_id ? " — invite the player so they can sign" : ""}</div>}
                              {c.eligibility.length > 0 && (
                                <div className="flex flex-wrap items-center gap-1.5">Eligibility: {c.eligibility.map((r) => <span key={r.rule_id} className="inline-flex items-center gap-1">{r.label} <EligibilityStatusBadge status={r.status} /></span>)}</div>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </CardContent>
                </Card>
              )}
              {rules.length > 0 && players.length > 0 && (
                <Card>
                  <CardHeader>
                    <CardTitle>Submit eligibility proof</CardTitle>
                    <CardDescription>For players who can&apos;t submit themselves. Staff review every submission.</CardDescription>
                  </CardHeader>
                  <CardContent>
                    <ActionForm action={submitTeamEligibility} className="grid gap-3" resetOnSuccess>
                      <input type="hidden" name="team_id" value={team.id} />
                      <div className="grid gap-3 sm:grid-cols-2">
                        <Field label="Player" htmlFor="el-player">
                          <Select id="el-player" name="player_id" required defaultValue="">
                            <option value="" disabled>Choose a player</option>
                            {players.map((p) => <option key={p.id} value={p.id}>{p.first_name} {p.last_name}</option>)}
                          </Select>
                        </Field>
                        <Field label="Rule" htmlFor="el-rule">
                          <Select id="el-rule" name="rule_id" required defaultValue="">
                            <option value="" disabled>Choose a rule</option>
                            {rules.map((r) => <option key={r.id} value={r.id}>{r.label}</option>)}
                          </Select>
                        </Field>
                      </div>
                      <Field label="Evidence" htmlFor="el-evidence" hint="e.g. graduation batch and school, employee / student / member ID, date of birth">
                        <Textarea id="el-evidence" name="evidence" required rows={3} />
                      </Field>
                      <Field label="Supporting file (optional)" htmlFor="el-file" hint="Image or PDF up to 10 MB · stored privately">
                        <Input id="el-file" name="file" type="file" accept="image/png,image/jpeg,image/webp,application/pdf" />
                      </Field>
                      <div><SubmitButton pendingText="Submitting…">Submit for review</SubmitButton></div>
                    </ActionForm>
                    <div className="mt-4 grid gap-1 text-xs text-muted-foreground">
                      {players.flatMap((p) => rules.map((r) => ({ p, r, e: eligOf.get(`${p.id}:${r.id}`) }))).filter((x) => x.e).map(({ p, r, e }) => (
                        <div key={`${p.id}-${r.id}`} className="flex flex-wrap items-center gap-1.5">
                          {p.first_name} {p.last_name} · {r.label} <EligibilityStatusBadge status={e!.status} />{e!.review_note ? <span>— {e!.review_note}</span> : null}
                        </div>
                      ))}
                    </div>
                  </CardContent>
                </Card>
              )}
            </TabsContent>

            {/* ---------------- Schedule ---------------- */}
            <TabsContent value="schedule" className="grid gap-5">
              <Card>
                <CardHeader><CardTitle>Upcoming</CardTitle></CardHeader>
                <CardContent>
                  {upcoming.length ? <div className="grid grid-cols-[minmax(0,1fr)] gap-2 sm:grid-cols-2">{upcoming.map((m) => <MatchRow key={m.id} match={m} tz={tz} mine={mine} />)}</div> : <p className="text-sm text-muted-foreground">No upcoming games.</p>}
                </CardContent>
              </Card>
              <Card>
                <CardHeader><CardTitle>Results</CardTitle></CardHeader>
                <CardContent>
                  {results.length ? <div className="grid grid-cols-[minmax(0,1fr)] gap-2 sm:grid-cols-2">{results.map((m) => <MatchRow key={m.id} match={m} tz={tz} mine={mine} />)}</div> : <p className="text-sm text-muted-foreground">No official results yet.</p>}
                </CardContent>
              </Card>
            </TabsContent>

            {/* ---------------- Register ---------------- */}
            <TabsContent value="register" className="grid gap-4">
              {openComps.length === 0 ? (
                <EmptyState icon={<Trophy />} title="No open registrations" description="When the league opens registration for a team competition, it appears here." />
              ) : openComps.map((c) => {
                const r = competitionRules(c);
                return (
                  <Card key={c.id}>
                    <CardHeader>
                      <CardTitle className="flex items-center gap-2">{c.sport && <SportIcon sport={c.sport.sport_key} />} {c.name}</CardTitle>
                      <CardDescription>
                        {ENTRANT_TYPE_LABELS[c.entrant_type]}
                        {r.rosterMin || r.rosterMax ? ` · roster ${r.rosterMin ?? 0}–${r.rosterMax ?? "∞"} players` : ""}
                        {c.registration_deadline ? ` · deadline ${formatDateTime(c.registration_deadline, tz)}` : ""}
                      </CardDescription>
                    </CardHeader>
                    <CardContent className="grid gap-3">
                      {c.rules_text && <p className="line-clamp-4 whitespace-pre-line text-sm text-muted-foreground">{c.rules_text}</p>}
                      {c.registration_opens_at && c.registration_opens_at > nowIso ? (
                        <Alert>Registration opens {formatDateTime(c.registration_opens_at, tz)}.</Alert>
                      ) : (
                        <ActionForm action={registerTeam} className="flex flex-col gap-2 sm:flex-row sm:items-end">
                          <input type="hidden" name="team_id" value={team.id} />
                          <input type="hidden" name="competition_id" value={c.id} />
                          {activeEntrants.length > 0 && (
                            <Field label="Copy roster from" htmlFor={`copy-${c.id}`} className="sm:w-64">
                              <Select id={`copy-${c.id}`} name="copy_from" defaultValue="">
                                <option value="">Start with an empty roster</option>
                                {activeEntrants.map((e) => <option key={e.id} value={e.id}>{e.competition?.name}</option>)}
                              </Select>
                            </Field>
                          )}
                          <SubmitButton pendingText="Registering…">Register {team.name}</SubmitButton>
                        </ActionForm>
                      )}
                    </CardContent>
                  </Card>
                );
              })}
            </TabsContent>

            {/* ---------------- Announcements ---------------- */}
            <TabsContent value="announcements" className="grid gap-5 lg:grid-cols-[1fr_1fr]">
              <Card>
                <CardHeader><CardTitle>Message your team</CardTitle><CardDescription>Visible only to players on {team.name}&apos;s rosters (and league staff).</CardDescription></CardHeader>
                <CardContent>
                  <ActionForm action={postTeamAnnouncement} className="grid gap-3" resetOnSuccess>
                    <input type="hidden" name="team_id" value={team.id} />
                    <Field label="Title" htmlFor="ann-title"><Input id="ann-title" name="title" required maxLength={140} placeholder="Practice moved to 7pm" /></Field>
                    <Field label="Message" htmlFor="ann-body"><Textarea id="ann-body" name="body" rows={5} maxLength={4000} /></Field>
                    <div><SubmitButton pendingText="Posting…"><Megaphone /> Post to team</SubmitButton></div>
                  </ActionForm>
                </CardContent>
              </Card>
              <Card>
                <CardHeader><CardTitle>Sent</CardTitle></CardHeader>
                <CardContent className="grid gap-3">
                  {(annRes.data ?? []).length ? (annRes.data ?? []).map((a) => (
                    <article key={a.id} className="rounded-lg border p-3">
                      <div className="text-sm font-semibold">{a.title}</div>
                      <div className="text-xs text-muted-foreground">{formatDateTime(a.published_at, tz)}</div>
                      {a.body && <p className="mt-1 whitespace-pre-line text-sm text-muted-foreground">{a.body}</p>}
                    </article>
                  )) : <p className="text-sm text-muted-foreground">No team announcements yet.</p>}
                </CardContent>
              </Card>
            </TabsContent>

            {/* ---------------- Team profile ---------------- */}
            <TabsContent value="profile">
              <Card className="max-w-2xl">
                <CardHeader><CardTitle>Team profile</CardTitle><CardDescription>Shown on the public league portal.</CardDescription></CardHeader>
                <CardContent>
                  <ActionForm action={updateTeam} className="grid gap-4">
                    <input type="hidden" name="team_id" value={team.id} />
                    <div className="grid gap-4 sm:grid-cols-[1fr_140px]">
                      <Field label="Team name" htmlFor="t-name"><Input id="t-name" name="name" defaultValue={team.name} required maxLength={80} /></Field>
                      <Field label="Short name" htmlFor="t-short" hint="Scoreboards"><Input id="t-short" name="short_name" defaultValue={team.short_name ?? ""} maxLength={12} /></Field>
                    </div>
                    <div className="grid gap-4 sm:grid-cols-2">
                      <Field label="Team colour" htmlFor="t-color"><Input id="t-color" name="primary_color" type="color" defaultValue={team.primary_color ?? league.primary_color} className="h-10 w-24 p-1" /></Field>
                      <Field label="Affiliation" htmlFor="t-aff" hint="Company, department, club…"><Input id="t-aff" name="affiliation" defaultValue={team.affiliation ?? ""} maxLength={120} /></Field>
                    </div>
                    <Field label="Logo" htmlFor="t-logo" hint="Square PNG/JPG/WebP, up to 5 MB"><Input id="t-logo" name="logo" type="file" accept="image/png,image/jpeg,image/webp" /></Field>
                    <div><SubmitButton pendingText="Saving…">Save team</SubmitButton></div>
                  </ActionForm>
                  {!access.isStaff && settings.captainsCanCreateTeams === false && <p className="mt-4 text-xs text-muted-foreground">New teams in this league are created by the organizers.</p>}
                </CardContent>
              </Card>
            </TabsContent>
          </Tabs>
        </main>
      </BrandStyle>
    </>
  );
}
