import Link from "next/link";
import { GitBranch } from "lucide-react";
import { getLeagueContext } from "@/lib/auth";
import { Bracket } from "@/components/competition/bracket";
import { SportIcon } from "@/components/league/sport-icon";
import { EmptyState } from "@/components/ui/misc";
import { portalMetadata } from "@/components/portal/metadata";
import { competitionBundle, leagueCompetitions } from "@/components/portal/queries";
import { LinkTabs, PortalPage } from "@/components/portal/ui";

export async function generateMetadata({ params }: PageProps<"/l/[slug]/brackets">) {
  return portalMetadata(params, "Brackets");
}

export default async function BracketsPage({ params, searchParams }: PageProps<"/l/[slug]/brackets">) {
  const { slug } = await params;
  const sp = await searchParams;
  const { league, access } = await getLeagueContext(slug);
  const base = `/l/${league.slug}`;
  const competitions = await leagueCompetitions(league.id);
  const bundles = (await Promise.all(competitions.map((c) => competitionBundle(c.id)))).filter(
    (b): b is NonNullable<typeof b> => !!b && b.bundle.stages.some((s) => s.kind === "single_elimination" || s.kind === "double_elimination"),
  );
  if (!bundles.length) {
    return (
      <PortalPage title="Brackets">
        <EmptyState icon={<GitBranch />} title="No brackets yet" description="Knockout brackets appear here once playoffs are generated." />
      </PortalPage>
    );
  }
  const cId = typeof sp.c === "string" && bundles.some((b) => b.bundle.competition.id === sp.c) ? sp.c : bundles[0].bundle.competition.id;
  const { bundle } = bundles.find((b) => b.bundle.competition.id === cId)!;
  const stages = bundle.stages.filter((s) => s.kind === "single_elimination" || s.kind === "double_elimination");
  const highlight = bundle.entrants.filter((e) => e.team_id && access.captainTeamIds.includes(e.team_id)).map((e) => e.id);

  return (
    <PortalPage title="Brackets" description="Tap a match for the box score and play-by-play.">
      <LinkTabs
        className="mb-6"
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
      <div className="grid gap-10">
        {stages.map((st) => (
          <section key={st.id}>
            <div className="mb-4 flex flex-wrap items-end justify-between gap-2">
              <h2 className="font-display text-xl font-semibold">
                {bundle.competition.name} <span className="text-muted-foreground">· {st.name}</span>
              </h2>
              <Link href={`${base}/competitions/${bundle.competition.id}`} className="text-sm font-medium text-muted-foreground hover:text-foreground">
                Competition overview →
              </Link>
            </div>
            <Bracket
              matches={bundle.matches.filter((m) => m.stage_id === st.id)}
              entrants={bundle.entrants.map((e) => ({ id: e.id, name: e.name, seed: e.seed }))}
              kind={st.kind as "single_elimination" | "double_elimination"}
              highlightEntrantIds={highlight}
            />
          </section>
        ))}
      </div>
    </PortalPage>
  );
}
