import { Megaphone } from "lucide-react";
import { getLeagueContext } from "@/lib/auth";
import { EmptyState } from "@/components/ui/misc";
import { AnnouncementCard } from "@/components/portal/announcement-card";
import { portalMetadata } from "@/components/portal/metadata";
import { leagueAnnouncements, leagueSponsors } from "@/components/portal/queries";
import { PortalPage } from "@/components/portal/ui";

export async function generateMetadata({ params }: PageProps<"/l/[slug]/announcements">) {
  return portalMetadata(params, "Announcements");
}

export default async function AnnouncementsPage({ params }: PageProps<"/l/[slug]/announcements">) {
  const { slug } = await params;
  const { league } = await getLeagueContext(slug);
  const [announcements, sponsorData] = await Promise.all([leagueAnnouncements(league.id), leagueSponsors(league.id, league.sponsorship_enabled)]);
  const sponsorById = new Map(sponsorData.sponsors.map((s) => [s.id, s]));

  return (
    <PortalPage title="Announcements" description="News, schedule changes and events from the organizers.">
      {announcements.length === 0 ? (
        <EmptyState icon={<Megaphone />} title="No announcements yet" />
      ) : (
        <div className="mx-auto grid max-w-3xl gap-5">
          {announcements.map((a) => (
            <AnnouncementCard key={a.id} a={a} tz={league.timezone} sponsor={league.sponsorship_enabled && a.sponsor_id ? (sponsorById.get(a.sponsor_id) ?? null) : null} />
          ))}
        </div>
      )}
    </PortalPage>
  );
}
