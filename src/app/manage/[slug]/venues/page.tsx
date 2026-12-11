import type { Metadata } from "next";
import { requireStaff } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { PageHeader } from "@/components/ui/misc";
import { VenuesManager, type VenueWithCourts } from "@/components/manage/venues-manager";

export const metadata: Metadata = { title: "Venues" };

export default async function VenuesPage({ params }: PageProps<"/manage/[slug]/venues">) {
  const { slug } = await params;
  const { league, sports } = await requireStaff(slug);
  const supabase = await createClient();
  const [{ data: venues }, { data: courts }, { data: upcoming }] = await Promise.all([
    supabase.from("venues").select("id, name, address, notes").eq("league_id", league.id).order("name"),
    supabase.from("courts").select("id, venue_id, name, open_time, close_time, available_dates, sport_ids").eq("league_id", league.id).order("name"),
    supabase.from("matches").select("court_id").eq("league_id", league.id).in("status", ["scheduled", "postponed"]).not("court_id", "is", null),
  ]);
  const count = new Map<string, number>();
  for (const m of upcoming ?? []) if (m.court_id) count.set(m.court_id, (count.get(m.court_id) ?? 0) + 1);
  const data: VenueWithCourts[] = (venues ?? []).map((v) => ({
    ...v,
    courts: (courts ?? [])
      .filter((c) => c.venue_id === v.id)
      .map((c) => ({ id: c.id, name: c.name, open: c.open_time.slice(0, 5), close: c.close_time.slice(0, 5), dates: c.available_dates ?? [], sportIds: c.sport_ids ?? [], upcoming: count.get(c.id) ?? 0 })),
  }));
  return (
    <>
      <PageHeader title="Venues & courts" description="Where games are played: opening hours, available dates and which sports each court can host." />
      <VenuesManager slug={slug} venues={data} sports={sports.map((s) => ({ id: s.id, name: s.name, key: s.sport_key }))} />
    </>
  );
}
