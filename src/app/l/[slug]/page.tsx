import Link from "next/link";
import { CalendarDays, Megaphone, Radio, Trophy } from "lucide-react";
import { getLeagueContext } from "@/lib/auth";
import { MatchCard } from "@/components/competition/match-card";
import { StandingsTable } from "@/components/competition/standings-table";
import { SportIcon } from "@/components/league/sport-icon";
import { EmptyState, Stat } from "@/components/ui/misc";
import { AnnouncementCard } from "@/components/portal/announcement-card";
import { portalMetadata } from "@/components/portal/metadata";
import { competitionBundle, leagueAnnouncements, leagueCompetitions, leagueSponsors, listMatches } from "@/components/portal/queries";
import { SponsorStrip } from "@/components/portal/sponsor-strip";
import { SectionHeader } from "@/components/portal/ui";
import { FORMAT_LABELS } from "@/lib/data/competition";

export async function generateMetadata({ params }: PageProps<"/l/[slug]">) {
  return portalMetadata(params);
}

export default async function LeagueHome({ params }: PageProps<"/l/[slug]">) {
  const { slug } = await params;
  const { league } = await getLeagueContext(slug);
  const tz = league.timezone;
  const base = `/l/${league.slug}`;
  const nowIso = new Date().toISOString();

  const [live, upcoming, recent, announcements, competitions, sponsorData] = await Promise.all([
    listMatches(league.id, { statuses: ["in_progress"] }),
    listMatches(league.id, { statuses: ["scheduled"], from: nowIso, limit: 6 }),
    listMatches(league.id, { statuses: ["finalized", "forfeit"], order: "desc", orderBy: "finalized_at", limit: 6 }),
    leagueAnnouncements(league.id, 6),
    leagueCompetitions(league.id),
    leagueSponsors(league.id, league.sponsorship_enabled),
  ]);
  const bundles = (await Promise.all(competitions.map((c) => competitionBundle(c.id)))).filter((b): b is NonNullable<typeof b> => !!b);
  const pinned = announcements.filter((a) => a.pinned).slice(0, 3);
  const news = (pinned.length ? pinned : announcements).slice(0, 3);

  const titleSponsorIds = new Set(sponsorData.placements.filter((p) => p.placement === "league_title" || p.placement === "homepage").map((p) => p.sponsor_id));
  const titleSponsors = sponsorData.sponsors.filter((s) => s.tier === "title" || titleSponsorIds.has(s.id));
  const teamCount = new Set(bundles.flatMap((b) => b.bundle.entrants.filter((e) => e.status === "approved").map((e) => e.team_id ?? e.id))).size;
  const played = bundles.reduce((n, b) => n + b.bundle.matches.filter((m) => m.status === "finalized" || m.status === "forfeit").length, 0);
  const total = bundles.reduce((n, b) => n + b.bundle.matches.filter((m) => m.status !== "bye" && m.status !== "cancelled").length, 0);

  return (
    <div className="mx-auto grid w-full max-w-7xl gap-10 px-4 py-8 sm:py-10">
      {titleSponsors.length > 0 && <SponsorStrip sponsors={titleSponsors} label={titleSponsors.some((s) => s.tier === "title") ? "Presented by" : "Supported by"} />}

      {(league.description || bundles.length > 0) && (
        <section className="grid gap-6 lg:grid-cols-[1.4fr_1fr] lg:items-start">
          <div>
            {league.description && <p className="max-w-2xl text-lg leading-relaxed text-foreground/80">{league.description}</p>}
            {competitions.length > 0 && (
              <div className="mt-4 flex flex-wrap gap-2">
                {competitions.map((c) => (
                  <Link key={c.id} href={`${base}/competitions/${c.id}`} className="inline-flex items-center gap-2 rounded-full border bg-card px-3 py-1.5 text-sm font-medium hover:border-brand/50 hover:bg-brand/5">
                    <SportIcon sport={c.sport?.sport_key ?? "custom"} className="size-4 text-brand" />
                    {c.name}
                    <span className="text-xs text-muted-foreground">{FORMAT_LABELS[c.format]}</span>
                  </Link>
                ))}
              </div>
            )}
          </div>
          <div className="grid grid-cols-3 gap-3">
            <Stat label="Entries" value={teamCount} />
            <Stat label="Played" value={played} hint={total ? `of ${total}` : undefined} />
            <Stat label="Sports" value={new Set(competitions.map((c) => c.sport_id)).size} />
          </div>
        </section>
      )}

      {live.length > 0 && (
        <section>
          <SectionHeader
            eyebrow="Happening now"
            title={
              <span className="inline-flex items-center gap-2">
                <Radio className="size-5 text-live" /> Live now
              </span>
            }
            href={`${base}/schedule?show=live`}
          />
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {live.map((m) => (
              <MatchCard key={m.id} match={m} tz={tz} showCompetition />
            ))}
          </div>
        </section>
      )}

      <div className="grid gap-10 lg:grid-cols-2">
        <section>
          <SectionHeader title="Upcoming" href={`${base}/schedule?show=upcoming`} linkLabel="Full schedule" />
          {upcoming.length ? (
            <div className="grid gap-3">
              {upcoming.map((m) => (
                <MatchCard key={m.id} match={m} tz={tz} showCompetition />
              ))}
            </div>
          ) : (
            <EmptyState icon={<CalendarDays />} title="No upcoming matches" description="Fixtures will show here as soon as they are scheduled." />
          )}
        </section>
        <section>
          <SectionHeader title="Recent results" href={`${base}/schedule?show=results`} linkLabel="All results" />
          {recent.length ? (
            <div className="grid gap-3">
              {recent.map((m) => (
                <MatchCard key={m.id} match={m} tz={tz} showCompetition />
              ))}
            </div>
          ) : (
            <EmptyState icon={<Trophy />} title="No results yet" description="Final scores appear here once games are confirmed." />
          )}
        </section>
      </div>

      {news.length > 0 && (
        <section>
          <SectionHeader title={pinned.length ? "Pinned announcements" : "Latest news"} href={`${base}/announcements`} />
          <div className="grid gap-4 md:grid-cols-3">
            {news.map((a) => (
              <Link key={a.id} href={`${base}/announcements#a-${a.id}`} className="block transition-transform hover:-translate-y-0.5">
                <AnnouncementCard a={a} tz={tz} compact className="h-full" />
              </Link>
            ))}
          </div>
        </section>
      )}

      {bundles.some((b) => b.tables.length > 0) && (
        <section>
          <SectionHeader title="Standings" href={`${base}/standings`} linkLabel="Full standings" />
          <div className="grid gap-5 md:grid-cols-2">
            {bundles
              .filter((b) => b.tables.length > 0)
              .map(({ bundle, tables }) => (
                <div key={bundle.competition.id}>
                  <Link href={`${base}/competitions/${bundle.competition.id}`} className="mb-2 flex items-center gap-2 text-sm font-semibold hover:underline">
                    <SportIcon sport={bundle.sport.sport_key} className="size-4 text-brand" /> {bundle.competition.name}
                    {tables.length > 1 && <span className="font-normal text-muted-foreground">· {tables[0].groupLabel ? `Group ${tables[0].groupLabel}` : tables[0].stageName}</span>}
                  </Link>
                  <StandingsTable table={tables[0]} sportKey={bundle.sport.sport_key} compact limit={5} />
                </div>
              ))}
          </div>
        </section>
      )}

      {!live.length && !upcoming.length && !recent.length && !bundles.length && !news.length && (
        <EmptyState icon={<Megaphone />} title="The season hasn't started yet" description="Check back soon for the schedule, results and standings." />
      )}
    </div>
  );
}
