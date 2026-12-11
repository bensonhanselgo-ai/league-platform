import type { Metadata } from "next";
import Link from "next/link";
import { CalendarRange, ChevronRight, Users } from "lucide-react";
import { canManageSport, requireStaff } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { SPORT_PRESETS, type SportKey } from "@/lib/sports";
import { formatDate, isoToLocalInput, tzOffsetMinutes } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { EmptyState, PageHeader } from "@/components/ui/misc";
import { SportIcon } from "@/components/league/sport-icon";
import { CompetitionDialog, DeleteCompetitionButton, DeleteSportButton, SportDialog } from "@/components/manage/competition-dialogs";
import { competitionInputFromRow } from "@/components/manage/league-schema";
import { ENTRANT_LABEL, FORMAT_LABEL } from "@/components/manage/labels";

export const metadata: Metadata = { title: "Competitions" };

const STATUS_VARIANT = { draft: "secondary", registration: "warning", scheduled: "default", in_progress: "live", completed: "success" } as const;
const STATUS_LABEL = { draft: "Draft", registration: "Registration open", scheduled: "Scheduled", in_progress: "In progress", completed: "Completed" } as const;

export default async function CompetitionsPage({ params }: PageProps<"/manage/[slug]/competitions">) {
  const { slug } = await params;
  const { league, access, sports } = await requireStaff(slug);
  const supabase = await createClient();
  const tz = league.timezone || "Asia/Manila";
  const offset = tzOffsetMinutes(tz);
  const [{ data: comps }, { data: entrants }, { data: divisions }, { data: stages }, { data: elig }] = await Promise.all([
    supabase.from("competitions").select("*").eq("league_id", league.id).order("created_at"),
    supabase.from("entrants").select("competition_id, status").eq("league_id", league.id),
    supabase.from("divisions").select("id, name, criteria, competition_id, sort_order").eq("league_id", league.id).order("sort_order"),
    supabase.from("stages").select("competition_id").eq("league_id", league.id),
    supabase.from("eligibility_rules").select("kind").eq("league_id", league.id).eq("enabled", true),
  ]);
  const showBatches = (elig ?? []).some((r) => r.kind === "alumni" || r.kind === "graduation_batch");
  const mySports = sports.filter((s) => canManageSport(access, s.id));
  const withFixtures = new Set((stages ?? []).map((s) => s.competition_id));
  const counts = (id: string) => {
    const e = (entrants ?? []).filter((x) => x.competition_id === id);
    return { approved: e.filter((x) => x.status === "approved").length, pending: e.filter((x) => x.status === "pending").length };
  };

  return (
    <>
      <PageHeader
        title="Competitions"
        description="Each sport can run several competitions (e.g. Men's Open, Women's Open) with their own format and rules."
        actions={access.isAdmin ? <SportDialog slug={slug} existingKeys={sports.map((s) => s.sport_key)} /> : null}
      />
      {mySports.length === 0 ? (
        <EmptyState title="No sports yet" description="Add a sport to start creating competitions." />
      ) : (
        <div className="grid gap-8">
          {mySports.map((sport) => {
            const key = sport.sport_key as SportKey;
            const preset = SPORT_PRESETS.find((p) => p.key === key) ?? SPORT_PRESETS[SPORT_PRESETS.length - 1];
            const list = (comps ?? []).filter((c) => c.sport_id === sport.id);
            return (
              <section key={sport.id} aria-labelledby={`sport-${sport.id}`}>
                <div className="mb-3 flex flex-wrap items-center gap-2">
                  <span className="flex size-9 items-center justify-center rounded-lg bg-brand text-brand-fg">
                    <SportIcon sport={key} className="size-5" />
                  </span>
                  <h2 id={`sport-${sport.id}`} className="font-display text-xl font-semibold">
                    {sport.name}
                  </h2>
                  <div className="ml-auto flex flex-wrap gap-2">
                    <SportDialog slug={slug} existingKeys={[]} sport={{ id: sport.id, key, name: sport.name, config: (sport.config ?? {}) as Record<string, unknown> }} />
                    {access.isAdmin && list.length === 0 ? <DeleteSportButton slug={slug} id={sport.id} name={sport.name} /> : null}
                    <CompetitionDialog slug={slug} sportId={sport.id} sportKey={key} sportName={sport.name} entrantTypes={preset.entrantTypes} showBatches={showBatches} />
                  </div>
                </div>
                {list.length ? (
                  <div className="grid gap-3 md:grid-cols-2">
                    {list.map((c) => {
                      const n = counts(c.id);
                      const divs = (divisions ?? []).filter((d) => d.competition_id === c.id);
                      return (
                        <Card key={c.id} className="flex flex-col gap-3 p-4">
                          <div className="flex items-start gap-2">
                            <Link href={`/manage/${slug}/competitions/${c.id}`} className="min-w-0 flex-1 hover:underline">
                              <h3 className="truncate font-semibold">{c.name}</h3>
                            </Link>
                            <Badge variant={STATUS_VARIANT[c.status]}>{STATUS_LABEL[c.status]}</Badge>
                          </div>
                          <div className="flex flex-wrap gap-1.5 text-xs">
                            <Badge variant="outline">{ENTRANT_LABEL[c.entrant_type]}</Badge>
                            <Badge variant="outline">{FORMAT_LABEL[c.format]}</Badge>
                            {divs.length ? <Badge variant="outline">{divs.length} divisions</Badge> : null}
                            {withFixtures.has(c.id) ? <Badge variant="success">Fixtures generated</Badge> : null}
                          </div>
                          <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted-foreground">
                            <span className="inline-flex items-center gap-1">
                              <Users className="size-4" /> {n.approved} approved
                              {n.pending ? <Badge variant="warning" className="ml-1">{n.pending} pending</Badge> : null}
                            </span>
                            {c.starts_on ? (
                              <span className="inline-flex items-center gap-1">
                                <CalendarRange className="size-4" /> {formatDate(c.starts_on + "T12:00:00Z", tz)}
                                {c.ends_on ? ` – ${formatDate(c.ends_on + "T12:00:00Z", tz)}` : ""}
                              </span>
                            ) : null}
                          </div>
                          <div className="mt-auto flex flex-wrap items-center gap-2 border-t pt-3">
                            <CompetitionDialog
                              slug={slug}
                              sportId={sport.id}
                              sportKey={key}
                              sportName={sport.name}
                              competitionId={c.id}
                              entrantTypes={preset.entrantTypes}
                              showBatches={showBatches}
                              lockStructure={withFixtures.has(c.id)}
                              initial={competitionInputFromRow(key, c, divs, (iso) => isoToLocalInput(iso, offset))}
                            />
                            <DeleteCompetitionButton slug={slug} id={c.id} name={c.name} />
                            <Link href={`/manage/${slug}/competitions/${c.id}`} className="ml-auto inline-flex items-center gap-1 text-sm font-medium hover:underline">
                              Manage <ChevronRight className="size-4" />
                            </Link>
                          </div>
                        </Card>
                      );
                    })}
                  </div>
                ) : (
                  <EmptyState title={`No ${sport.name} competitions`} description="Add one to open registration." className="py-8" />
                )}
              </section>
            );
          })}
        </div>
      )}
    </>
  );
}
