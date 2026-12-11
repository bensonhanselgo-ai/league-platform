import type { Metadata } from "next";
import Link from "next/link";
import { Plus, Search } from "lucide-react";
import { SiteHeader } from "@/components/shell/site-header";
import { LeagueCard } from "@/components/league/league-card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { EmptyState, PageHeader } from "@/components/ui/misc";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Leagues" };

export default async function LeaguesPage({ searchParams }: PageProps<"/leagues">) {
  const { q } = await searchParams;
  const query = typeof q === "string" ? q.trim() : "";
  const supabase = await createClient();
  let req = supabase
    .from("leagues")
    .select("id, slug, name, description, category_label, logo_url, cover_url, primary_color, secondary_color, location, sports(sport_key, name)")
    .eq("status", "published")
    .eq("visibility", "public")
    .order("name");
  if (query) req = req.ilike("name", `%${query.replace(/[%_]/g, "")}%`);
  const { data: leagues } = await req;
  return (
    <>
      <SiteHeader />
      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-8">
        <PageHeader title="Leagues" description="Public leagues and tournaments" actions={<Button asChild><Link href="/leagues/new"><Plus /> New league</Link></Button>} />
        <form className="mb-6 flex max-w-md gap-2">
          <Input name="q" defaultValue={query} placeholder="Search leagues" aria-label="Search leagues" />
          <Button type="submit" variant="outline" size="icon" aria-label="Search"><Search /></Button>
        </form>
        {leagues?.length ? (
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">{leagues.map((l) => <LeagueCard key={l.id} league={l} />)}</div>
        ) : (
          <EmptyState title="No leagues found" description="Private and invitation-only leagues are only visible to their members." />
        )}
      </main>
    </>
  );
}
