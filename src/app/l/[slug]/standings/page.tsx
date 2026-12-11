import Link from "next/link";
import { ListOrdered } from "lucide-react";
import { getLeagueContext } from "@/lib/auth";
import { StandingsTable } from "@/components/competition/standings-table";
import { SportIcon } from "@/components/league/sport-icon";
import { EmptyState } from "@/components/ui/misc";
import { portalMetadata } from "@/components/portal/metadata";
import { competitionBundle, leagueCompetitions } from "@/components/portal/queries";
import { LinkTabs, PortalPage } from "@/components/portal/ui";
import { standingsRulesFor, TIEBREAKER_LABELS } from "@/lib/data/competition";

export async function generateMetadata({ params }: PageProps<"/l/[slug]/standings">) {
  return portalMetadata(params, "Standings");
}

export default async function StandingsPage({ params, searchParams }: PageProps<"/l/[slug]/standings">) {
  const { slug } = await params;
  const sp = await searchParams;
  const { league, access } = await getLeagueContext(slug);
  const base = `/l/${league.slug}`;
  const competitions = await leagueCompetitions(league.id);
  const bundles = (await Promise.all(competitions.map((c) => competitionBundle(c.id)))).filter((b): b is NonNullable<typeof b> => !!b && b.tables.length > 0);

  if (!bundles.length) {
    return (
      <PortalPage title="Standings">
        <EmptyState icon={<ListOrdered />} title="No standings yet" description="Standings appear for league and group stages once fixtures are generated. Knockout competitions are shown on the brackets page." />
      </PortalPage>
    );
  }

  const cId = typeof sp.c === "string" && bundles.some((b) => b.bundle.competition.id === sp.c) ? sp.c : bundles[0].bundle.competition.id;
  const { bundle, tables } = bundles.find((b) => b.bundle.competition.id === cId)!;
  const stageDivision = new Map(bundle.stages.map((s) => [s.id, s.division_id]));
  const divisionIds = [...new Set(tables.map((t) => stageDivision.get(t.stageId) ?? "none"))];
  const divisions = divisionIds.map((id) => ({ id, name: bundle.divisions.find((d) => d.id === id)?.name ?? "Open" }));
  const dId = typeof sp.d === "string" && divisionIds.includes(sp.d) ? sp.d : divisionIds[0];
  const shown = tables.filter((t) => (stageDivision.get(t.stageId) ?? "none") === dId);
  const teamOf = new Map(bundle.entrants.map((e) => [e.id, e.team_id]));
  const highlight = bundle.entrants.filter((e) => e.team_id && access.captainTeamIds.includes(e.team_id)).map((e) => e.id);
  const rules = standingsRulesFor(bundle.sport.sport_key, bundle.competition);

  return (
    <PortalPage title="Standings" description="Computed live from official results.">
      <LinkTabs
        className="mb-3"
        active={cId}
        items={bundles.map((b) => ({
          key: b.bundle.competition.id,
          href: `?c=${b.bundle.competition.id}`,
          label: (
            <>
              <SportIcon sport={b.bundle.sport.sport_key} className="size-4" /> {b.bundle.competition.name}
            </>
          ),
        }))}
      />
      <LinkTabs className="mb-5" active={dId} items={divisions.map((d) => ({ key: d.id, href: `?c=${cId}&d=${d.id}`, label: d.name }))} />
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 font-display text-xl font-semibold">
          <SportIcon sport={bundle.sport.sport_key} className="size-5 text-brand" /> {bundle.competition.name}
        </h2>
        <Link href={`${base}/competitions/${bundle.competition.id}`} className="text-sm font-medium text-muted-foreground hover:text-foreground">
          Competition overview →
        </Link>
      </div>
      <div className={shown.length > 1 ? "grid gap-5 xl:grid-cols-2" : "grid gap-5"}>
        {shown.map((t) => (
          <StandingsTable
            key={`${t.stageId}-${t.groupLabel}`}
            table={t}
            sportKey={bundle.sport.sport_key}
            showTitle={shown.length > 1 || !!t.groupLabel}
            highlightEntrantIds={highlight}
            hrefFor={(id) => (teamOf.get(id) ? `${base}/teams/${teamOf.get(id)}` : undefined)}
          />
        ))}
      </div>
      <p className="mt-4 text-xs text-muted-foreground">
        {rules.pointsWin} pts for a win{rules.pointsDraw ? `, ${rules.pointsDraw} for a draw` : ""}
        {rules.pointsLoss ? `, ${rules.pointsLoss} for a loss` : ""}. Tiebreakers: {rules.tiebreakers.map((t) => TIEBREAKER_LABELS[t]).join(" → ")}.
      </p>
    </PortalPage>
  );
}
