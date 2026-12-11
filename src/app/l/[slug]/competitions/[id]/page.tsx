import Link from "next/link";
import { notFound } from "next/navigation";
import { Award, CalendarRange, ScrollText, Users } from "lucide-react";
import { getLeagueContext } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { Bracket } from "@/components/competition/bracket";
import { MatchCard } from "@/components/competition/match-card";
import { StandingsTable } from "@/components/competition/standings-table";
import { SportIcon } from "@/components/league/sport-icon";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/misc";
import { competitionBundle, findLeague, leagueSponsors, listMatches } from "@/components/portal/queries";
import { SponsorStrip } from "@/components/portal/sponsor-strip";
import { LogoTile, SectionHeader } from "@/components/portal/ui";
import { ENTRANT_TYPE_LABELS, FORMAT_LABELS, type MatchListItem } from "@/lib/data/competition";
import { formatDate } from "@/lib/utils";

const COMP_STATUS: Record<string, string> = { draft: "Draft", registration: "Registration open", scheduled: "Scheduled", in_progress: "In progress", completed: "Completed" };

export async function generateMetadata({ params }: PageProps<"/l/[slug]/competitions/[id]">) {
  const { slug, id } = await params;
  const league = await findLeague(slug);
  const b = league && /^[0-9a-f-]{36}$/i.test(id) ? await competitionBundle(id) : null;
  if (!league || !b || b.bundle.competition.league_id !== league.id) return { title: "Competition not found" };
  return { title: `${b.bundle.competition.name} · ${league.name}`, description: b.bundle.competition.rules_text.slice(0, 160) || undefined };
}

export default async function CompetitionPage({ params }: PageProps<"/l/[slug]/competitions/[id]">) {
  const { slug, id } = await params;
  const { league, access } = await getLeagueContext(slug);
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const data = await competitionBundle(id);
  if (!data || data.bundle.competition.league_id !== league.id || data.bundle.competition.status === "draft") notFound();
  const { bundle, tables } = data;
  const { competition: c, sport } = bundle;
  const tz = league.timezone;
  const base = `/l/${league.slug}`;
  const supabase = await createClient();

  const [fixtures, sponsorData, { data: awards }] = await Promise.all([
    listMatches(league.id, { competitionId: c.id }),
    leagueSponsors(league.id, league.sponsorship_enabled),
    supabase.from("awards").select("*").eq("competition_id", c.id).order("sort_order"),
  ]);
  const compSponsorIds = new Set(sponsorData.placements.filter((p) => p.placement === "competition" && p.competition_id === c.id).map((p) => p.sponsor_id));
  const compSponsors = sponsorData.sponsors.filter((s) => compSponsorIds.has(s.id));
  const sponsorById = new Map(sponsorData.sponsors.map((s) => [s.id, s]));

  const approved = bundle.entrants.filter((e) => e.status === "approved");
  const teamOf = new Map(bundle.entrants.map((e) => [e.id, e.team_id]));
  const highlight = bundle.entrants.filter((e) => e.team_id && access.captainTeamIds.includes(e.team_id)).map((e) => e.id);
  const elimStages = bundle.stages.filter((s) => s.kind === "single_elimination" || s.kind === "double_elimination");
  const entrantsLite = bundle.entrants.map((e) => ({ id: e.id, name: e.name, seed: e.seed }));

  // Fixtures grouped by stage → round label
  const byStage = bundle.stages.map((st) => {
    const list = fixtures.filter((m) => m.stage_id === st.id);
    const rounds = new Map<string, MatchListItem[]>();
    for (const m of list) {
      const k = st.kind === "round_robin" || st.kind === "group" ? `Round ${m.round}` : m.label || `Round ${m.round}`;
      if (!rounds.has(k)) rounds.set(k, []);
      rounds.get(k)!.push(m);
    }
    return { stage: st, rounds: [...rounds.entries()] };
  });

  return (
    <div className="mx-auto grid w-full max-w-7xl gap-10 px-4 py-8 sm:py-10">
      <div>
        <Link href={`${base}/standings`} className="text-sm text-muted-foreground hover:text-foreground">
          ← All competitions
        </Link>
        <div className="mt-3 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div className="flex items-center gap-4">
            <span className="flex size-14 items-center justify-center rounded-2xl bg-brand text-brand-fg">
              <SportIcon sport={sport.sport_key} className="size-7" />
            </span>
            <div>
              <h1 className="font-display text-3xl font-semibold tracking-tight sm:text-4xl">{c.name}</h1>
              <div className="mt-1.5 flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
                <span>{sport.name}</span>·<span>{FORMAT_LABELS[c.format]}</span>·<span>{ENTRANT_TYPE_LABELS[c.entrant_type]}</span>
                <Badge variant={c.status === "in_progress" ? "brand" : "outline"}>{COMP_STATUS[c.status] ?? c.status}</Badge>
              </div>
            </div>
          </div>
          {(c.starts_on || c.ends_on) && (
            <div className="flex items-center gap-2 text-sm text-muted-foreground">
              <CalendarRange className="size-4" />
              {formatDate(c.starts_on, tz)}
              {c.ends_on && c.ends_on !== c.starts_on ? ` – ${formatDate(c.ends_on, tz)}` : ""}
            </div>
          )}
        </div>
      </div>

      {compSponsors.length > 0 && <SponsorStrip sponsors={compSponsors} label="Competition sponsors" />}

      <div className="grid gap-10 lg:grid-cols-[1fr_20rem]">
        <div className="grid min-w-0 content-start gap-10">
          {tables.length > 0 && (
            <section>
              <SectionHeader title="Standings" />
              <div className="grid gap-5">
                {tables.map((t) => (
                  <StandingsTable
                    key={`${t.stageId}-${t.groupLabel}`}
                    table={t}
                    sportKey={sport.sport_key}
                    showTitle={tables.length > 1 || !!t.groupLabel}
                    highlightEntrantIds={highlight}
                    hrefFor={(eid) => (teamOf.get(eid) ? `${base}/teams/${teamOf.get(eid)}` : undefined)}
                  />
                ))}
              </div>
            </section>
          )}

          {elimStages.map((st) => (
            <section key={st.id}>
              <SectionHeader title={st.name} eyebrow="Bracket" />
              <Bracket
                matches={bundle.matches.filter((m) => m.stage_id === st.id)}
                entrants={entrantsLite}
                kind={st.kind as "single_elimination" | "double_elimination"}
                highlightEntrantIds={highlight}
              />
            </section>
          ))}

          <section>
            <SectionHeader title="Fixtures & results" href={`${base}/schedule?competition=${c.id}`} linkLabel="Schedule view" />
            {fixtures.length === 0 ? (
              <EmptyState title="No fixtures yet" description="Fixtures will appear once the organizers generate them." />
            ) : (
              <div className="grid gap-8">
                {byStage
                  .filter((s) => s.rounds.length)
                  .map(({ stage, rounds }) => (
                    <div key={stage.id}>
                      {byStage.length > 1 && <h3 className="mb-3 font-display text-lg font-semibold">{stage.name}</h3>}
                      <div className="grid gap-5">
                        {rounds.map(([label, list]) => (
                          <div key={label}>
                            <div className="mb-2 text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">{label}</div>
                            <div className="grid gap-3 sm:grid-cols-2">
                              {list.map((m) => (
                                <MatchCard key={m.id} match={m} tz={tz} highlightEntrantIds={highlight} />
                              ))}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}
              </div>
            )}
          </section>
        </div>

        <aside className="grid content-start gap-6">
          <section className="rounded-xl border bg-card p-4">
            <h2 className="mb-3 flex items-center gap-2 font-semibold">
              <Users className="size-4 text-brand" /> Entrants <span className="text-muted-foreground">({approved.length})</span>
            </h2>
            {approved.length ? (
              <ul className="grid gap-1">
                {approved.map((e) => (
                  <li key={e.id} className="flex items-center gap-2 text-sm">
                    <span className="w-6 text-right font-score text-muted-foreground">{e.seed ?? ""}</span>
                    {e.team_id ? (
                      <Link href={`${base}/teams/${e.team_id}`} className="truncate font-medium hover:underline">
                        {e.name}
                      </Link>
                    ) : (
                      <span className="truncate font-medium">{e.name}</span>
                    )}
                    {e.group_label && <span className="ml-auto text-xs text-muted-foreground">Group {e.group_label}</span>}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-muted-foreground">Registration is {c.status === "registration" ? "open" : "not open yet"}.</p>
            )}
          </section>

          {c.rules_text && (
            <section className="rounded-xl border bg-card p-4">
              <h2 className="mb-2 flex items-center gap-2 font-semibold">
                <ScrollText className="size-4 text-brand" /> Rules
              </h2>
              <p className="text-sm whitespace-pre-line text-muted-foreground">{c.rules_text}</p>
            </section>
          )}

          {(awards ?? []).length > 0 && (
            <section className="rounded-xl border bg-card p-4">
              <h2 className="mb-3 flex items-center gap-2 font-semibold">
                <Award className="size-4 text-brand" /> Awards & prizes
              </h2>
              <ul className="grid gap-3">
                {(awards ?? []).map((a) => {
                  const s = a.sponsor_id ? sponsorById.get(a.sponsor_id) : undefined;
                  return (
                    <li key={a.id} className="text-sm">
                      <div className="font-medium">{a.title}</div>
                      {a.prize && <div className="text-muted-foreground">{a.prize}</div>}
                      {s && (
                        <div className="mt-1 flex items-center gap-1.5 text-xs text-muted-foreground">
                          <LogoTile name={s.name} src={s.logo_url} size={18} /> by {s.name}
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            </section>
          )}
        </aside>
      </div>
    </div>
  );
}
