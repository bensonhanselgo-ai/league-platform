import type { Metadata } from "next";
import Link from "next/link";
import { CalendarClock, CheckCircle2, FileSignature, LogIn, Plus, ShieldCheck, Trophy, UserRound, Users } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox, Input, Select, Textarea } from "@/components/ui/input";
import { Field } from "@/components/ui/label";
import { Alert, EmptyState } from "@/components/ui/misc";
import { SubmitButton } from "@/components/ui/submit-button";
import { SportIcon } from "@/components/league/sport-icon";
import { ActionForm } from "@/components/dashboard/action-form";
import { ClearanceBadge, EligibilityStatusBadge, parseClearance } from "@/components/dashboard/clearance";
import { ConfirmSubmit } from "@/components/dashboard/confirm-submit";
import { getLeagueContext } from "@/lib/auth";
import { competitionRules, ENTRANT_TYPE_LABELS } from "@/lib/data/competition";
import { createClient } from "@/lib/supabase/server";
import { formatDateTime } from "@/lib/utils";
import { createMyPlayer, createTeam, registerIndividual, submitMyEligibility, withdrawIndividual } from "./actions";
import { PartnerPicker } from "./partner-picker";

export const metadata: Metadata = { title: "Register" };

const ID_RULES: Record<string, string> = { employee: "Employee ID", student: "Student ID", member: "Member ID" };

export default async function RegisterPage({ params }: PageProps<"/l/[slug]/register">) {
  const { slug } = await params;
  const { league, settings, access } = await getLeagueContext(slug);
  const user = access.user;
  const tz = league.timezone || "Asia/Manila";
  const base = `/l/${league.slug}`;

  if (!user) {
    const next = encodeURIComponent(`${base}/register`);
    return (
      <div className="mx-auto w-full max-w-lg px-4 py-12">
        <EmptyState
          icon={<LogIn />}
          title={`Register for ${league.name}`}
          description="Sign in or create an account to register as a player, enter a doubles pair or create a team."
          action={<div className="flex gap-2"><Button asChild><Link href={`/signup?next=${next}`}>Create account</Link></Button><Button asChild variant="outline"><Link href={`/login?next=${next}`}>Sign in</Link></Button></div>}
        />
      </div>
    );
  }

  const supabase = await createClient();
  const nowIso = new Date().toISOString();
  const [meRes, rulesRes, compsRes, teamsRes, invitesRes] = await Promise.all([
    supabase.from("players").select("id, first_name, last_name, gender, graduation_batch").eq("league_id", league.id).eq("user_id", user.id).maybeSingle(),
    supabase.from("eligibility_rules").select("id, kind, label, config, requires_proof").eq("league_id", league.id).eq("enabled", true).not("kind", "in", "(open,invited)").order("created_at"),
    supabase.from("competitions").select("id, name, status, entrant_type, rules, rules_text, registration_deadline, registration_opens_at, starts_on, sport:sports(name, sport_key)").eq("league_id", league.id).in("status", ["registration", "scheduled", "in_progress"]).order("name"),
    access.captainTeamIds.length ? supabase.from("teams").select("id, name, logo_url, primary_color").in("id", access.captainTeamIds) : Promise.resolve({ data: [] as never[] }),
    supabase.from("invitations").select("token, role, team:teams(name)").eq("league_id", league.id).eq("email", user.email).is("accepted_at", null),
  ]);
  const me = meRes.data;
  const allRules = rulesRes.data ?? [];
  const kinds = new Set(allRules.map((r) => r.kind));
  // Only rules that need proof are reviewed by staff (and count towards clearance).
  const rules = allRules.filter((r) => r.requires_proof);
  const showBatch = kinds.has("alumni") || kinds.has("graduation_batch");
  const comps = compsRes.data ?? [];
  const openComps = comps.filter((c) => c.status === "registration");
  const individualComps = openComps.filter((c) => c.entrant_type !== "team");
  const teamComps = openComps.filter((c) => c.entrant_type === "team");
  const canCreateTeams = settings.captainsCanCreateTeams !== false || access.isStaff;

  const [contactRes, myEntriesRes, eligRes, clearanceRes, templatesRes, sigsRes, leaguePlayersRes, takenRes] = await Promise.all([
    me ? supabase.from("player_contacts").select("birth_date, employee_id, student_id, member_id").eq("player_id", me.id).maybeSingle() : Promise.resolve({ data: null }),
    me ? supabase.from("entrant_players").select("competition_id, entrant:entrants(id, name, status, team_id, created_by)").eq("player_id", me.id).eq("league_id", league.id) : Promise.resolve({ data: [] as never[] }),
    me ? supabase.from("player_eligibility").select("rule_id, status, review_note, evidence").eq("player_id", me.id) : Promise.resolve({ data: [] as never[] }),
    me ? supabase.rpc("my_player_clearance", { p_player: me.id }) : Promise.resolve({ data: null }),
    me ? supabase.from("document_templates").select("id, title, kind, required, current_version, applies_to_competition_id").eq("league_id", league.id).eq("active", true).order("created_at") : Promise.resolve({ data: [] as never[] }),
    me ? supabase.from("document_signatures").select("template_id, revoked_at, version:document_versions(version)").eq("player_id", me.id) : Promise.resolve({ data: [] as never[] }),
    me && individualComps.some((c) => c.entrant_type !== "singles") ? supabase.from("players").select("id, first_name, last_name, gender").eq("league_id", league.id).neq("id", me.id).order("last_name").limit(1000) : Promise.resolve({ data: [] as never[] }),
    individualComps.length ? supabase.from("entrant_players").select("competition_id, player_id, entrant:entrants(status)").in("competition_id", individualComps.map((c) => c.id)) : Promise.resolve({ data: [] as never[] }),
  ]);
  const myEntries = new Map((myEntriesRes.data ?? []).filter((r) => r.entrant && r.entrant.status !== "withdrawn").map((r) => [r.competition_id, r.entrant!]));
  const eligOf = new Map((eligRes.data ?? []).map((e) => [e.rule_id, e]));
  const clearance = parseClearance(clearanceRes.data);
  const signedCurrent = new Set((sigsRes.data ?? []).filter((s) => !s.revoked_at).map((s) => `${s.template_id}:${s.version?.version}`));
  const busy = new Map<string, Set<string>>();
  for (const t of takenRes.data ?? []) {
    if (t.entrant?.status === "withdrawn" || t.entrant?.status === "rejected") continue;
    if (!busy.has(t.competition_id)) busy.set(t.competition_id, new Set());
    busy.get(t.competition_id)!.add(t.player_id);
  }
  const teams = teamsRes.data ?? [];

  const deadlineLine = (c: { registration_deadline: string | null; registration_opens_at: string | null }) =>
    c.registration_opens_at && c.registration_opens_at > nowIso ? `Opens ${formatDateTime(c.registration_opens_at, tz)}`
      : c.registration_deadline ? `${c.registration_deadline > nowIso ? "Closes" : "Closed"} ${formatDateTime(c.registration_deadline, tz)}` : "Open";
  const isOpen = (c: { registration_deadline: string | null; registration_opens_at: string | null }) =>
    (!c.registration_opens_at || c.registration_opens_at <= nowIso) && (!c.registration_deadline || c.registration_deadline > nowIso);

  const step = (n: number, done: boolean) => (
    <span className={done ? "flex size-7 shrink-0 items-center justify-center rounded-full bg-success text-white" : "flex size-7 shrink-0 items-center justify-center rounded-full bg-brand text-sm font-semibold text-brand-fg"}>
      {done ? <CheckCircle2 className="size-4" /> : n}
    </span>
  );

  return (
    <div className="mx-auto w-full max-w-4xl px-4 py-8">
      <div className="mb-6">
        <h1 className="font-display text-2xl font-semibold sm:text-3xl">Registration</h1>
        <p className="mt-1 text-sm text-muted-foreground">Create your player profile, enter competitions, prove eligibility and sign waivers for {league.name}.</p>
      </div>

      {(invitesRes.data ?? []).length > 0 && (
        <Alert variant="info" className="mb-6" title="You have a pending invitation">
          {(invitesRes.data ?? []).map((i) => (
            <span key={i.token} className="mt-1 flex items-center justify-between gap-2">
              <span>{i.team?.name ? `${i.team.name} invited you` : "You were invited"} — accept it to link the profile your captain created.</span>
              <Button asChild size="sm"><Link href={`/invite/${i.token}`}>Open</Link></Button>
            </span>
          ))}
        </Alert>
      )}

      <div className="grid gap-6">
        {/* 1. Player profile */}
        <Card>
          <CardHeader className="flex-row items-center gap-3">
            {step(1, !!me)}
            <div className="min-w-0 flex-1">
              <CardTitle>My player profile</CardTitle>
              <CardDescription>{me ? "Your identity in this league" : "One profile per person per league — used for every sport you play here."}</CardDescription>
            </div>
            {me && clearance && <ClearanceBadge clearance={clearance} />}
          </CardHeader>
          <CardContent>
            {me ? (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border p-3">
                <div className="flex items-center gap-3">
                  <UserRound className="size-5 text-muted-foreground" />
                  <div>
                    <div className="font-medium">{me.first_name} {me.last_name}</div>
                    <div className="text-xs text-muted-foreground">{[me.gender, showBatch && me.graduation_batch ? `Batch ${me.graduation_batch}` : null].filter(Boolean).join(" · ") || "Profile complete"}</div>
                  </div>
                </div>
                <Button asChild variant="outline" size="sm"><Link href="/dashboard/profile">Edit profile</Link></Button>
              </div>
            ) : (
              <ActionForm action={createMyPlayer} className="grid gap-4">
                <input type="hidden" name="slug" value={league.slug} />
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="First name" htmlFor="first_name"><Input id="first_name" name="first_name" required defaultValue={(user.profile?.full_name ?? "").split(" ").slice(0, -1).join(" ")} /></Field>
                  <Field label="Last name" htmlFor="last_name"><Input id="last_name" name="last_name" required defaultValue={(user.profile?.full_name ?? "").split(" ").slice(-1)[0] ?? ""} /></Field>
                </div>
                <div className="grid gap-4 sm:grid-cols-3">
                  <Field label="Gender" htmlFor="gender" hint="Needed for divisions & mixed doubles">
                    <Select id="gender" name="gender" defaultValue="">
                      <option value="">Prefer not to say</option>
                      <option value="male">Male</option>
                      <option value="female">Female</option>
                      <option value="other">Other</option>
                    </Select>
                  </Field>
                  <Field label="Birth date" htmlFor="birth_date" hint="Private"><Input id="birth_date" name="birth_date" type="date" /></Field>
                  <Field label="Mobile" htmlFor="phone" hint="Private"><Input id="phone" name="phone" type="tel" /></Field>
                </div>
                {(showBatch || kinds.has("employee") || kinds.has("student") || kinds.has("member")) && (
                  <div className="grid gap-4 sm:grid-cols-3">
                    {showBatch && <Field label="Graduation batch" htmlFor="graduation_batch" hint="Year you graduated"><Input id="graduation_batch" name="graduation_batch" type="number" min={1900} max={2100} /></Field>}
                    {kinds.has("employee") && <Field label="Employee ID" htmlFor="employee_id" hint="Private"><Input id="employee_id" name="employee_id" /></Field>}
                    {kinds.has("student") && <Field label="Student ID" htmlFor="student_id" hint="Private"><Input id="student_id" name="student_id" /></Field>}
                    {kinds.has("member") && <Field label="Member ID" htmlFor="member_id" hint="Private"><Input id="member_id" name="member_id" /></Field>}
                  </div>
                )}
                <p className="text-xs text-muted-foreground">Your name{showBatch ? ", batch" : ""} and photo can appear on public rosters; contact details and IDs stay private to you and league staff.</p>
                <div><SubmitButton pendingText="Creating…"><Plus /> Create my player profile</SubmitButton></div>
              </ActionForm>
            )}
          </CardContent>
        </Card>

        {/* 2. Competitions */}
        <Card>
          <CardHeader className="flex-row items-center gap-3">
            {step(2, myEntries.size > 0 || teams.length > 0)}
            <div>
              <CardTitle>Competitions</CardTitle>
              <CardDescription>Enter individual events yourself; team events go through a team captain.</CardDescription>
            </div>
          </CardHeader>
          <CardContent className="grid gap-4">
            {openComps.length === 0 && <p className="text-sm text-muted-foreground">No competitions are open for registration right now.</p>}

            {individualComps.map((c) => {
              const entry = myEntries.get(c.id);
              const pair = c.entrant_type === "doubles" || c.entrant_type === "mixed_doubles";
              const busySet = busy.get(c.id) ?? new Set<string>();
              const needGender = c.entrant_type === "mixed_doubles" ? (me?.gender === "male" ? "female" : me?.gender === "female" ? "male" : null) : null;
              return (
                <div key={c.id} className="rounded-xl border p-4">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2 font-medium">{c.sport && <SportIcon sport={c.sport.sport_key} />} {c.name}</div>
                      <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
                        <Badge variant="outline">{ENTRANT_TYPE_LABELS[c.entrant_type]}</Badge>
                        <span className="inline-flex items-center gap-1"><CalendarClock className="size-3" /> {deadlineLine(c)}</span>
                      </div>
                    </div>
                    {entry && <Badge variant={entry.status === "approved" ? "success" : entry.status === "rejected" ? "destructive" : "warning"}>{entry.status === "approved" ? "Registered" : entry.status === "rejected" ? "Rejected" : "Pending approval"}</Badge>}
                  </div>
                  {entry ? (
                    <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-sm">
                      <span>Entered as <strong>{entry.name}</strong></span>
                      {entry.status === "pending" && entry.created_by === user.id && (
                        <ActionForm action={withdrawIndividual}>
                          <input type="hidden" name="slug" value={league.slug} />
                          <input type="hidden" name="entrant_id" value={entry.id} />
                          <ConfirmSubmit variant="ghost" size="sm" message="Withdraw this entry?">Withdraw</ConfirmSubmit>
                        </ActionForm>
                      )}
                    </div>
                  ) : !me ? (
                    <p className="mt-3 text-sm text-muted-foreground">Create your player profile above to enter.</p>
                  ) : !isOpen(c) ? (
                    <p className="mt-3 text-sm text-muted-foreground">{c.registration_deadline && c.registration_deadline <= nowIso ? "The registration deadline has passed — contact the league administrator." : "Registration is not open yet."}</p>
                  ) : (
                    <ActionForm action={registerIndividual} className="mt-3 grid gap-3">
                      <input type="hidden" name="slug" value={league.slug} />
                      <input type="hidden" name="competition_id" value={c.id} />
                      {pair && (
                        <>
                          {c.entrant_type === "mixed_doubles" && !me.gender && <Alert variant="warning">Set your gender in your profile to enter mixed doubles.</Alert>}
                          <PartnerPicker
                            requireGender={needGender}
                            options={(leaguePlayersRes.data ?? []).map((p) => ({ id: p.id, name: `${p.first_name} ${p.last_name}`, gender: p.gender, busy: busySet.has(p.id) }))}
                          />
                        </>
                      )}
                      <div><SubmitButton pendingText="Registering…">{pair ? "Register our pair" : "Register"}</SubmitButton></div>
                    </ActionForm>
                  )}
                </div>
              );
            })}

            {(teamComps.length > 0 || teams.length > 0) && (
              <div className="rounded-xl border bg-muted/30 p-4">
                <div className="mb-2 flex items-center gap-2 font-medium"><Users className="size-4" /> Team competitions</div>
                {teamComps.length > 0 && (
                  <ul className="mb-3 grid gap-1 text-sm">
                    {teamComps.map((c) => {
                      const r = competitionRules(c);
                      return (
                        <li key={c.id} className="flex flex-wrap items-center gap-x-2">
                          {c.sport && <SportIcon sport={c.sport.sport_key} />} <span className="font-medium">{c.name}</span>
                          <span className="text-xs text-muted-foreground">{r.rosterMin || r.rosterMax ? `roster ${r.rosterMin ?? 0}–${r.rosterMax ?? "∞"} · ` : ""}{deadlineLine(c)}</span>
                          {myEntries.has(c.id) && <Badge variant="success">On a roster</Badge>}
                        </li>
                      );
                    })}
                  </ul>
                )}
                {teams.length > 0 && (
                  <div className="mb-3 flex flex-wrap gap-2">
                    {teams.map((t) => <Button key={t.id} asChild variant="outline" size="sm"><Link href={`/team/${t.id}?tab=register`}><Trophy /> Manage {t.name}</Link></Button>)}
                  </div>
                )}
                <p className="text-xs text-muted-foreground">Playing for a team? Your captain adds you to the roster and sends you an invitation.</p>
              </div>
            )}
          </CardContent>
        </Card>

        {/* Create a team */}
        {(teamComps.length > 0 || comps.some((c) => c.entrant_type === "team")) && (
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2"><Users className="size-4" /> Create a team</CardTitle>
              <CardDescription>{canCreateTeams ? "You become the captain and can manage the roster, registrations and eligibility." : "Teams in this league are created by the organizers. Contact them to be set up as a captain."}</CardDescription>
            </CardHeader>
            {canCreateTeams && (
              <CardContent>
                <ActionForm action={createTeam} className="grid gap-4">
                  <input type="hidden" name="slug" value={league.slug} />
                  <div className="grid gap-4 sm:grid-cols-[1fr_140px_100px]">
                    <Field label="Team name" htmlFor="team_name"><Input id="team_name" name="name" required maxLength={80} /></Field>
                    <Field label="Short name" htmlFor="team_short"><Input id="team_short" name="short_name" maxLength={12} /></Field>
                    <Field label="Colour" htmlFor="team_color"><Input id="team_color" name="primary_color" type="color" defaultValue={league.primary_color} className="h-10 p-1" /></Field>
                  </div>
                  <div className="grid gap-4 sm:grid-cols-2">
                    {showBatch ? (
                      <Field label="Batch (optional)" htmlFor="team_batch" hint="For batch-based alumni teams"><Input id="team_batch" name="graduation_batch" type="number" min={1900} max={2100} /></Field>
                    ) : (
                      <Field label="Affiliation (optional)" htmlFor="team_aff" hint="Company, department, club…"><Input id="team_aff" name="affiliation" maxLength={120} /></Field>
                    )}
                    {teamComps.length > 0 && (
                      <Field label="Register for" htmlFor="team_comp">
                        <Select id="team_comp" name="competition_id" defaultValue={teamComps.find(isOpen)?.id ?? ""}>
                          <option value="">Not now</option>
                          {teamComps.filter(isOpen).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                        </Select>
                      </Field>
                    )}
                  </div>
                  {me && teamComps.length > 0 && <label className="flex items-center gap-2 text-sm"><Checkbox name="join_roster" defaultChecked /> Add me to the roster as a player</label>}
                  <div><SubmitButton pendingText="Creating…"><Plus /> Create team</SubmitButton></div>
                </ActionForm>
              </CardContent>
            )}
          </Card>
        )}

        {/* 3. Eligibility */}
        {rules.length > 0 && (
          <Card id="eligibility">
            <CardHeader className="flex-row items-center gap-3">
              {step(3, !!me && rules.every((r) => eligOf.get(r.id)?.status === "approved"))}
              <div>
                <CardTitle>Eligibility</CardTitle>
                <CardDescription>This league requires proof for the rules below. Staff review each submission; evidence is private.</CardDescription>
              </div>
            </CardHeader>
            <CardContent className="grid gap-3">
              {!me && <p className="text-sm text-muted-foreground">Create your player profile first.</p>}
              {me && rules.map((r) => {
                const e = eligOf.get(r.id);
                const status = e?.status ?? "missing";
                const cfg = (r.config ?? {}) as { minAge?: number; maxAge?: number; minBatch?: number; maxBatch?: number; batches?: number[]; description?: string; domain?: string; genders?: string[] };
                const hint = [
                  cfg.description,
                  cfg.minAge || cfg.maxAge ? `Age ${cfg.minAge ?? ""}${cfg.maxAge ? `–${cfg.maxAge}` : "+"}` : null,
                  cfg.minBatch || cfg.maxBatch ? `Batches ${cfg.minBatch ?? "…"}–${cfg.maxBatch ?? "…"}` : null,
                  cfg.batches?.length ? `Batches: ${cfg.batches.join(", ")}` : null,
                  cfg.domain ? `Email domain: ${cfg.domain}` : null,
                ].filter(Boolean).join(" · ");
                return (
                  <details key={r.id} className="group rounded-xl border" open={status === "missing" || status === "rejected"}>
                    <summary className="flex cursor-pointer list-none items-center justify-between gap-2 p-4">
                      <span className="min-w-0">
                        <span className="block font-medium">{r.label}</span>
                        {hint && <span className="block text-xs text-muted-foreground">{hint}</span>}
                      </span>
                      <EligibilityStatusBadge status={status} />
                    </summary>
                    <div className="border-t p-4">
                      {e?.review_note && <Alert variant={status === "rejected" ? "error" : "info"} className="mb-3">Reviewer: {e.review_note}</Alert>}
                      {status === "approved" ? (
                        <p className="flex items-center gap-1.5 text-sm text-[oklch(0.45_0.12_150)]"><ShieldCheck className="size-4" /> Approved — nothing more to do.</p>
                      ) : (
                        <ActionForm action={submitMyEligibility} className="grid gap-3">
                          <input type="hidden" name="slug" value={league.slug} />
                          <input type="hidden" name="rule_id" value={r.id} />
                          {(r.kind === "alumni" || r.kind === "graduation_batch") && (
                            <Field label="Graduation batch (year)" htmlFor={`gb-${r.id}`}><Input id={`gb-${r.id}`} name="graduation_batch" type="number" min={1900} max={2100} required defaultValue={me.graduation_batch ?? ""} className="w-40" /></Field>
                          )}
                          {ID_RULES[r.kind] && (
                            <Field label={ID_RULES[r.kind]} htmlFor={`id-${r.id}`} hint="Private"><Input id={`id-${r.id}`} name="id_number" required defaultValue={contactRes.data?.[`${r.kind}_id` as "employee_id"] ?? ""} className="max-w-xs" /></Field>
                          )}
                          {r.kind === "age" && (
                            <Field label="Birth date" htmlFor={`bd-${r.id}`} hint="Private"><Input id={`bd-${r.id}`} name="birth_date" type="date" required defaultValue={contactRes.data?.birth_date ?? ""} className="w-48" /></Field>
                          )}
                          {r.kind === "gender" && (
                            <Field label="Gender" htmlFor={`g-${r.id}`}>
                              <Select id={`g-${r.id}`} name="gender" required defaultValue={me.gender ?? ""} className="w-48">
                                <option value="" disabled>Select</option>
                                <option value="male">Male</option>
                                <option value="female">Female</option>
                                <option value="other">Other</option>
                              </Select>
                            </Field>
                          )}
                          <Field label={r.kind === "custom" ? "Proof" : "Notes (optional)"} htmlFor={`n-${r.id}`} hint={r.kind === "alumni" ? "e.g. school, course, name used at graduation" : undefined}>
                            <Textarea id={`n-${r.id}`} name="notes" rows={2} required={r.kind === "custom"} />
                          </Field>
                          <Field label={r.requires_proof ? "Supporting document" : "Supporting document (optional)"} htmlFor={`f-${r.id}`} hint="ID, diploma, certificate — image or PDF up to 10 MB, stored privately">
                            <Input id={`f-${r.id}`} name="file" type="file" accept="image/png,image/jpeg,image/webp,application/pdf" />
                          </Field>
                          <div><SubmitButton pendingText="Submitting…">{status === "missing" ? "Submit" : "Resubmit"}</SubmitButton></div>
                        </ActionForm>
                      )}
                    </div>
                  </details>
                );
              })}
            </CardContent>
          </Card>
        )}

        {/* 4. Waivers */}
        {me && (templatesRes.data ?? []).length > 0 && (
          <Card>
            <CardHeader className="flex-row items-center gap-3">
              {step(rules.length ? 4 : 3, !!clearance && clearance.documents.length === 0)}
              <div>
                <CardTitle>Waivers &amp; documents</CardTitle>
                <CardDescription>{clearance?.waiversRequired ? "Required documents must be signed before you can play." : "Sign the league's documents electronically."}</CardDescription>
              </div>
            </CardHeader>
            <CardContent className="grid gap-2">
              {(templatesRes.data ?? []).map((t) => {
                const signed = signedCurrent.has(`${t.id}:${t.current_version}`);
                return (
                  <div key={t.id} className="flex items-center gap-3 rounded-lg border p-3">
                    <FileSignature className="size-5 shrink-0 text-muted-foreground" />
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm font-medium">{t.title}</div>
                      <div className="text-xs text-muted-foreground">Version {t.current_version}{t.required ? " · required" : " · optional"}</div>
                    </div>
                    {signed ? (
                      <Button asChild variant="ghost" size="sm"><Link href={`/sign/${t.id}?player=${me.id}`}><CheckCircle2 className="text-[oklch(0.5_0.13_150)]" /> Signed</Link></Button>
                    ) : (
                      <Button asChild size="sm"><Link href={`/sign/${t.id}?player=${me.id}`}>Sign now</Link></Button>
                    )}
                  </div>
                );
              })}
            </CardContent>
          </Card>
        )}
      </div>
    </div>
  );
}
