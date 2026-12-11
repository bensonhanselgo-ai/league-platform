import type { Metadata } from "next";
import { requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { SiteHeader } from "@/components/shell/site-header";
import { LeagueWizard, type CategoryPreset } from "@/components/manage/wizard/league-wizard";

export const metadata: Metadata = { title: "Create a league" };

export default async function NewLeaguePage() {
  const user = await requireUser("/leagues/new");
  const supabase = await createClient();
  const { data: presets } = await supabase.from("league_category_presets").select("*").order("sort_order");
  return (
    <>
      <SiteHeader />
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:py-10">
        <LeagueWizard userId={user.id} presets={(presets ?? []) as CategoryPreset[]} />
      </main>
    </>
  );
}
