import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { requireStaff } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { PageHeader } from "@/components/ui/misc";
import { AnnouncementForm } from "@/components/manage/content/announcement-form";
import { loadScopeOptions } from "@/components/manage/content/load";
import { saveAnnouncement } from "../actions";

export const metadata: Metadata = { title: "New announcement" };

export default async function NewAnnouncementPage({ params }: PageProps<"/manage/[slug]/announcements/new">) {
  const { slug } = await params;
  const { league, sports } = await requireStaff(slug);
  const options = await loadScopeOptions(await createClient(), league, sports);
  return (
    <div>
      <Link href={`/manage/${slug}/announcements`} className="mb-4 flex w-fit items-center gap-1 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="size-4" /> Announcements</Link>
      <PageHeader title="New announcement" />
      <AnnouncementForm slug={slug} leagueId={league.id} options={options} action={saveAnnouncement.bind(null, slug, null)} />
    </div>
  );
}
