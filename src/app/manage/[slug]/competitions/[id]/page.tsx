import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronLeft, MapPin } from "lucide-react";
import { canManageSport, requireStaff } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { competitionRules, loadCompetition, standingsForBundle, standingsRulesFor, STATUS_LABELS, type MatchRow } from "@/lib/data/competition";
import { SPORT_PRESETS, type SportKey } from "@/lib/sports";
import { formatDateTime, isoToLocalInput, tzOffsetMinutes } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Alert, EmptyState, PageHeader } from "@/components/ui/misc";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Bracket } from "@/components/competition/bracket";
import { StandingsTable } from "@/components/competition/standings-table";
import { CompetitionDialog } from "@/components/manage/competition-dialogs";
import { EntrantsManager, type ManagedEntrant } from "@/components/manage/entrants-manager";
import { GenerateFixturesButton, GeneratePlayoffsButton, MatchControls, ResetStageButton, ScoringOverridesForm } from "@/components/manage/fixture-controls";
import { competitionInputFromRow, divisionFromRow } from "@/components/manage/league-schema";
import { ENTRANT_LABEL, FORMAT_LABEL, TIEBREAKER_TEXT } from "@/components/manage/labels";
import { statusVariant } from "@/components/manage/match-row";

export const metadata: Metadata = { title: "Competition" };

const TABS = ["entrants", "divisions", "fixtures", "standings", "rules"] as const;

export default async function CompetitionManagePage({ params, searchParams }: PageProps<"/manage/[slug]/competitions/[id]">) {
  const { slug, id } = await params;
  const sp = await searchParams;
  const tab = TABS.includes(sp.tab as (typeof TABS)[number]) ? (sp.tab as string) : "entrants";
  const { league, access } = await requireStaff(slug);
  const supabase = await createClient();
  const bundle = await loadCompetition(supabase, id);
  if (!bundle || bundle.competition.league_id !== league.id || !canManageSport(access, bundle.competition.sport_id)) notFound();
  const { competition: comp, sport, divisions, stages, entrants, matches, courts } = bundle;
  const tz = league.timezone || "Asia/Manila";
  const sportKey = sport.sport_key as SportKey;
  const preset = SPORT_PRESETS.find((p) => p.key === sportKey) ?? SPORT_PRESETS[SPORT_PRESETS.length - 1];
  const rules = competitionRules(comp);

  const [{ data: roster }, { data: teams }, { data: players }, { data: elig }] = await Promise.all([
    supabase.from("entrant_players").select("entrant_id, players(first_name, last_name)").eq("competition_id", id),
    supabase.from("teams").select("id, name").eq("league_id", league.id).order("name"),
    supabase.from("players").select("id, first_name, last_name, gender").eq("league_id", league.id).order("last_name").limit(2000),
    supabase.from("eligibility_rules").select("kind").eq("league_id", league.id).eq("enabled", true),
  ]);
  const showBatches = (elig ?? []).some((r) => r.kind === "alumni" || r.kind === "graduation_batch");
  const rosterBy = new Map<string, string[]>();
  for (const r of roster ?? []) {
    const p = r.players as { first_name: string; last_name: string } | null;
    if (p) rosterBy.set(r.entrant_id, [...(rosterBy.get(r.entrant_id) ?? []), `${p.first_name} ${p.last_name}`]);
  }
  const managed: ManagedEntrant[] = entrants.map((e) => ({ id: e.id, name: e.name, status: e.status, seed: e.seed, division_id: e.division_id, group_label: e.group_label, team_id: e.team_id, roster: rosterBy.get(e.id) ?? [] }));
  const approvedCount = entrants.filter((e) => e.status === "approved").length;
  const name = new Map(entrants.map((e) => [e.id, e.name]));
  const courtName = new Map(courts.map((c) => [c.id, `${c.venueName ? c.venueName + " · " : ""}${c.name}`]));
  const tables = standingsForBundle(bundle);
  const st = standingsRulesFor(sportKey, comp);
  const hasPlayoffFormat = comp.format === "groups_playoffs" || comp.format === "league_playoffs";

  // playoff generation buckets: one per division (or the whole competition)
  const playoffBuckets = hasPlayoffFormat
    ? [...new Set(stages.map((s) => s.division_id ?? null))]
        .filter((d) => stages.some((s) => (s.division_id ?? null) === d && (s.kind === "round_robin" || s.kind === "group")))
        .filter((d) => !stages.some((s) => (s.division_id ?? null) === d && (s.kind === "single_elimination" || s.kind === "double_elimination")))
    : [];

  const editInitial = competitionInputFromRow(sportKey, comp, divisions, (iso) => isoToLocalInput(iso, tzOffsetMinutes(tz)));

  return (
    <>
      <Link href={`/manage/${slug}/competitions`} className="mb-3 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ChevronLeft className="size-4" /> Competitions
      </Link>
      <PageHeader
        eyebrow={sport.name}
        title={comp.name}
        description={
          <span className="flex flex-wrap gap-1.5">
            <Badge variant="outline">{ENTRANT_LABEL[comp.entrant_type]}</Badge>
            <Badge variant="outline">{FORMAT_LABEL[comp.format]}</Badge>
            <Badge variant="secondary">{comp.status.replace("_", " ")}</Badge>
          </span>
        }
        actions={
          <CompetitionDialog
            slug={slug}
            sportId={sport.id}
            sportKey={sportKey}
            sportName={sport.name}
            competitionId={comp.id}
            entrantTypes={preset.entrantTypes}
            showBatches={showBatches}
            lockStructure={stages.length > 0}
            initial={editInitial}
          />
        }
      />

      <Tabs defaultValue={tab}>
        <TabsList>
          <TabsTrigger value="entrants">Entrants ({entrants.length})</TabsTrigger>
          <TabsTrigger value="divisions">Divisions ({divisions.length})</TabsTrigger>
          <TabsTrigger value="fixtures">Fixtures ({matches.filter((m) => m.status !== "bye").length})</TabsTrigger>
          <TabsTrigger value="standings">Standings</TabsTrigger>
          <TabsTrigger value="rules">Rules</TabsTrigger>
        </TabsList>

        <TabsContent value="entrants">
          <EntrantsManager
            slug={slug}
            competitionId={comp.id}
            entrantType={comp.entrant_type}
            entrants={managed}
            divisions={divisions.map((d) => ({ id: d.id, name: d.name }))}
            teams={teams ?? []}
            players={(players ?? []).map((p) => ({ id: p.id, name: `${p.first_name} ${p.last_name}`, gender: p.gender }))}
            showGroups={comp.format === "groups_playoffs"}
          />
        </TabsContent>

        <TabsContent value="divisions">
          <Card>
            <CardHeader>
              <CardTitle>Divisions</CardTitle>
              <CardDescription>Each division gets its own fixtures and standings. Edit divisions with “Edit” above; assign entries in the Entrants tab.</CardDescription>
            </CardHeader>
            <CardContent>
              {divisions.length ? (
                <ul className="grid gap-2">
                  {divisions.map((d) => {
                    const c = divisionFromRow(d);
                    const n = entrants.filter((e) => e.division_id === d.id && e.status === "approved").length;
                    return (
                      <li key={d.id} className="flex flex-wrap items-center gap-2 rounded-lg border p-3">
                        <span className="font-medium">{d.name}</span>
                        {c.gender ? <Badge variant="outline">{{ male: "Men", female: "Women", mixed: "Mixed" }[c.gender]}</Badge> : null}
                        {c.minAge != null || c.maxAge != null ? <Badge variant="outline">Age {c.minAge ?? "any"}–{c.maxAge ?? "any"}</Badge> : null}
                        {c.skill ? <Badge variant="outline">Skill {c.skill}</Badge> : null}
                        {c.batches ? <Badge variant="outline">Batches {c.batches}</Badge> : null}
                        <span className="ml-auto text-sm text-muted-foreground">{n} approved entries</span>
                      </li>
                    );
                  })}
                  {entrants.some((e) => e.status === "approved" && !e.division_id) ? (
                    <Alert variant="warning">{entrants.filter((e) => e.status === "approved" && !e.division_id).length} approved entries have no division — assign them before generating fixtures.</Alert>
                  ) : null}
                </ul>
              ) : (
                <EmptyState title="No divisions" description="Everyone plays in a single pool. Add divisions via Edit to split by gender, age, skill or batch." className="py-6" />
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="fixtures" className="grid gap-6">
          {stages.length === 0 ? (
            <Card>
              <CardContent className="flex flex-col items-start gap-3 pt-5">
                <p className="text-sm text-muted-foreground">
                  {approvedCount < 2
                    ? `Approve at least two entries to generate fixtures (${approvedCount} approved).`
                    : `Generate the ${FORMAT_LABEL[comp.format].toLowerCase()} fixtures for ${approvedCount} approved entries${divisions.length ? ` across ${divisions.length} divisions` : ""}. Seeds${comp.format === "groups_playoffs" ? " and group labels" : ""} are used for placement.`}
                </p>
                <GenerateFixturesButton slug={slug} competitionId={comp.id} approved={approvedCount} />
              </CardContent>
            </Card>
          ) : null}

          {playoffBuckets.length ? (
            <Alert title="Playoffs">
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <span className="text-sm">When the qualifying stage is complete, build the bracket from the final standings.</span>
                {playoffBuckets.map((d) => (
                  <GeneratePlayoffsButton key={d ?? "all"} slug={slug} competitionId={comp.id} divisionId={d} label={d ? `Generate playoffs — ${divisions.find((x) => x.id === d)?.name}` : "Generate playoffs"} />
                ))}
              </div>
            </Alert>
          ) : null}

          {stages.map((stage) => {
            const sm = matches.filter((m) => m.stage_id === stage.id);
            const isElim = stage.kind === "single_elimination" || stage.kind === "double_elimination";
            const groups = new Map<string, MatchRow[]>();
            for (const m of sm) {
              const k = `${m.bracket === "winners" ? "Winners · " : m.bracket === "losers" ? "Losers · " : ""}${m.group_label ? `Group ${m.group_label} · ` : ""}${m.label || `Round ${m.round}`}`;
              groups.set(k, [...(groups.get(k) ?? []), m]);
            }
            return (
              <Card key={stage.id}>
                <CardHeader className="flex-row items-center gap-2">
                  <div className="flex-1">
                    <CardTitle>{stage.name}</CardTitle>
                    <CardDescription>
                      {sm.filter((m) => m.status !== "bye").length} matches · {sm.filter((m) => m.scheduled_at).length} scheduled · {sm.filter((m) => m.status === "finalized" || m.status === "forfeit").length} official
                    </CardDescription>
                  </div>
                  <ResetStageButton slug={slug} competitionId={comp.id} stageId={stage.id} name={stage.name} />
                </CardHeader>
                <CardContent className="grid gap-4">
                  {isElim ? (
                    <div className="overflow-x-auto rounded-lg border bg-muted/30 p-3">
                      <Bracket matches={sm} entrants={entrants.map((e) => ({ id: e.id, name: e.name, seed: e.seed }))} kind={stage.kind as "single_elimination" | "double_elimination"} hrefFor={(mid) => `/score/${mid}`} />
                    </div>
                  ) : null}
                  {[...groups.entries()].map(([label, ms]) => (
                    <div key={label}>
                      <h4 className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">{label}</h4>
                      <ul className="grid gap-1">
                        {ms.map((m) => (
                          <li key={m.id} className="flex items-center gap-2 rounded-md border bg-card px-2.5 py-1.5 text-sm">
                            <div className="min-w-0 flex-1">
                              <div className="truncate">
                                <span className={m.winner_entrant_id === m.entrant1_id && m.entrant1_id ? "font-semibold" : ""}>{m.entrant1_id ? name.get(m.entrant1_id) : "TBD"}</span>
                                <span className="text-muted-foreground"> vs </span>
                                <span className={m.winner_entrant_id === m.entrant2_id && m.entrant2_id ? "font-semibold" : ""}>{m.entrant2_id ? name.get(m.entrant2_id) : m.status === "bye" ? "bye" : "TBD"}</span>
                                {m.score1 != null && m.score2 != null ? <span className="ml-2 font-score font-semibold">{m.score1}–{m.score2}</span> : null}
                              </div>
                              <div className="flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
                                <span>{m.scheduled_at ? formatDateTime(m.scheduled_at, tz) : "Not scheduled"}</span>
                                {m.court_id ? (
                                  <span className="inline-flex items-center gap-0.5">
                                    <MapPin className="size-3" /> {courtName.get(m.court_id)}
                                  </span>
                                ) : null}
                                {m.if_necessary ? <span>(if necessary)</span> : null}
                              </div>
                            </div>
                            <Badge variant={statusVariant(m.status)}>{STATUS_LABELS[m.status]}</Badge>
                            <MatchControls slug={slug} match={{ id: m.id, status: m.status, e1: m.entrant1_id ? (name.get(m.entrant1_id) ?? null) : null, e2: m.entrant2_id ? (name.get(m.entrant2_id) ?? null) : null, label: m.label || m.key }} />
                          </li>
                        ))}
                      </ul>
                    </div>
                  ))}
                </CardContent>
              </Card>
            );
          })}
        </TabsContent>

        <TabsContent value="standings" className="grid gap-6">
          {tables.length ? (
            tables.map((t) => (
              <Card key={`${t.stageId}-${t.groupLabel}`}>
                <CardHeader>
                  <CardTitle>
                    {t.stageName}
                    {t.groupLabel ? ` — Group ${t.groupLabel}` : ""}
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <StandingsTable table={t} sportKey={sportKey} />
                </CardContent>
              </Card>
            ))
          ) : (
            <EmptyState title="No standings yet" description={comp.format === "single_elimination" || comp.format === "double_elimination" ? "Elimination formats use the bracket in the Fixtures tab." : "Standings appear once fixtures are generated; they update from official results only."} />
          )}
        </TabsContent>

        <TabsContent value="rules" className="grid gap-6">
          <Card>
            <CardHeader>
              <CardTitle>Format & standings</CardTitle>
              <CardDescription>Change these with “Edit” above.</CardDescription>
            </CardHeader>
            <CardContent>
              <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-[200px_1fr]">
                <dt className="text-muted-foreground">Format</dt>
                <dd>
                  {FORMAT_LABEL[comp.format]}
                  {rules.rounds && rules.rounds > 1 ? ` · ${rules.rounds} rounds` : ""}
                  {comp.format === "groups_playoffs" ? ` · ${rules.groupCount ?? 2} groups, top ${rules.qualifiersPerGroup ?? 2} advance` : ""}
                  {comp.format === "league_playoffs" ? ` · top ${rules.playoffTeams ?? 4} make the playoffs` : ""}
                  {hasPlayoffFormat ? ` · ${rules.playoffFormat === "double_elimination" ? "double" : "single"}-elimination playoffs` : ""}
                  {rules.thirdPlaceMatch ? " · third-place match" : ""}
                </dd>
                <dt className="text-muted-foreground">Points (W/D/L)</dt>
                <dd>
                  {st.pointsWin} / {st.pointsDraw} / {st.pointsLoss}
                </dd>
                <dt className="text-muted-foreground">Tiebreakers</dt>
                <dd>{st.tiebreakers.map((t) => TIEBREAKER_TEXT[t]).join(" → ")}</dd>
                <dt className="text-muted-foreground">Roster</dt>
                <dd>
                  {rules.rosterMin ?? "—"}–{rules.rosterMax ?? "—"} players
                </dd>
                <dt className="text-muted-foreground">Match slot / rest</dt>
                <dd>
                  {rules.matchMinutes ?? 60} min / {rules.restMinutes ?? 30} min
                </dd>
                <dt className="text-muted-foreground">Registration deadline</dt>
                <dd>{comp.registration_deadline ? formatDateTime(comp.registration_deadline, tz) : "None"}</dd>
              </dl>
              {comp.rules_text ? <p className="mt-4 whitespace-pre-wrap rounded-lg bg-muted/50 p-3 text-sm">{comp.rules_text}</p> : null}
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>Scoring overrides</CardTitle>
              <CardDescription>Optional: different scoring for this competition only (e.g. shorter games for juniors). Everything else follows {sport.name}&apos;s rules.</CardDescription>
            </CardHeader>
            <CardContent>
              <ScoringOverridesForm
                slug={slug}
                competitionId={comp.id}
                sportKey={sportKey}
                sportConfig={(sport.config ?? {}) as Record<string, unknown>}
                overrides={(rules.scoringOverrides ?? {}) as Record<string, unknown>}
              />
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </>
  );
}
