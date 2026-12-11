import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { requireStaff } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { formatDateTime, isoToLocalInput, tzOffsetMinutes } from "@/lib/utils";
import { PageHeader } from "@/components/ui/misc";
import { Badge } from "@/components/ui/badge";
import { AnnouncementForm } from "@/components/manage/content/announcement-form";
import type { Attachment } from "@/components/manage/content/file-upload";
import { loadScopeOptions } from "@/components/manage/content/load";
import { saveAnnouncement } from "../actions";

export const metadata: Metadata = { title: "Edit announcement" };

export default async function EditAnnouncementPage({ params }: PageProps<"/manage/[slug]/announcements/[id]">) {
  const { slug, id } = await params;
  const { league, sports } = await requireStaff(slug);
  const supabase = await createClient();
  const { data: a } = await supabase.from("announcements").select("*").eq("id", id).eq("league_id", league.id).maybeSingle();
  if (!a) notFound();
  const options = await loadScopeOptions(supabase, league, sports);
  const tz = league.timezone;
  return (
    <div>
      <Link href={`/manage/${slug}/announcements`} className="mb-4 flex w-fit items-center gap-1 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="size-4" /> Announcements</Link>
      <PageHeader
        title="Edit announcement"
        description={a.published_at ? <span className="flex items-center gap-2"><Badge variant="success">Published</Badge> {formatDateTime(a.published_at, tz)}</span> : <Badge variant="outline">Draft</Badge>}
      />
      <AnnouncementForm
        slug={slug}
        leagueId={league.id}
        options={options}
        action={saveAnnouncement.bind(null, slug, id)}
        values={{
          id: a.id,
          title: a.title,
          body: a.body,
          image_url: a.image_url,
          attachments: (Array.isArray(a.attachments) ? a.attachments : []) as Attachment[],
          event_at_local: a.event_at ? isoToLocalInput(a.event_at, tzOffsetMinutes(tz, new Date(a.event_at))) : "",
          event_location: a.event_location,
          scope: a.scope,
          sport_id: a.sport_id,
          competition_id: a.competition_id,
          division_id: a.division_id,
          team_id: a.team_id,
          is_public: a.is_public,
          pinned: a.pinned,
          sponsor_id: a.sponsor_id,
          published: !!a.published_at,
        }}
      />
    </div>
  );
}
