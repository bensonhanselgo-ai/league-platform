import Link from "next/link";
import { Shield } from "lucide-react";
import { getLeagueContext } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { SportIcon } from "@/components/league/sport-icon";
import { EmptyState } from "@/components/ui/misc";
import { portalMetadata } from "@/components/portal/metadata";
import { leagueCompetitions, leagueUsesBatches } from "@/components/portal/queries";
import { LogoTile, PortalPage } from "@/components/portal/ui";

export async function generateMetadata({ params }: PageProps<"/l/[slug]/teams">) {
  return portalMetadata(params, "Teams");
}

export default async function TeamsPage({ params }: PageProps<"/l/[slug]/teams">) {
  const { slug } = await params;
  const { league, access } = await getLeagueContext(slug);
  const base = `/l/${league.slug}`;
  const supabase = await createClient();
  const [{ data: teams }, { data: entrants }, competitions, usesBatches] = await Promise.all([
    supabase.from("teams").select("id, name, short_name, logo_url, primary_color, graduation_batch, affiliation").eq("league_id", league.id).order("name"),
    supabase.from("entrants").select("id, team_id, competition_id, status").eq("league_id", league.id).not("team_id", "is", null).eq("status", "approved"),
    leagueCompetitions(league.id),
    leagueUsesBatches(league.id),
  ]);
  const compById = new Map(competitions.map((c) => [c.id, c]));
  const sportsOf = (teamId: string) => {
    const m = new Map<string, { key: string; name: string }>();
    for (const e of entrants ?? []) {
      if (e.team_id !== teamId) continue;
      const c = compById.get(e.competition_id);
      if (c?.sport) m.set(c.sport.id, { key: c.sport.sport_key, name: c.sport.name });
    }
    return [...m.values()];
  };
  const compsOf = (teamId: string) => (entrants ?? []).filter((e) => e.team_id === teamId && compById.has(e.competition_id)).length;

  return (
    <PortalPage title="Teams" description={teams?.length ? `${teams.length} teams` : undefined}>
      {!teams?.length ? (
        <EmptyState icon={<Shield />} title="No teams yet" description="Teams appear here once they register." />
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {teams.map((t) => {
            const sports = sportsOf(t.id);
            const mine = access.captainTeamIds.includes(t.id);
            return (
              <Link key={t.id} href={`${base}/teams/${t.id}`} className="group flex items-center gap-4 rounded-xl border bg-card p-4 transition-all hover:-translate-y-px hover:shadow-md">
                <LogoTile name={t.short_name || t.name} src={t.logo_url} color={t.primary_color ?? league.primary_color} size={52} className="rounded-xl" />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <h2 className="truncate font-semibold group-hover:underline">{t.name}</h2>
                    {mine && <span className="rounded-full bg-brand px-2 py-0.5 text-[10px] font-semibold text-brand-fg">Your team</span>}
                  </div>
                  <div className="mt-0.5 truncate text-xs text-muted-foreground">
                    {[usesBatches && t.graduation_batch ? `Batch ${t.graduation_batch}` : null, t.affiliation, compsOf(t.id) ? `${compsOf(t.id)} competition${compsOf(t.id) === 1 ? "" : "s"}` : null]
                      .filter(Boolean)
                      .join(" · ") || " "}
                  </div>
                </div>
                <div className="flex gap-1 text-muted-foreground">
                  {sports.map((s) => (
                    <SportIcon key={s.key + s.name} sport={s.key} className="size-4" title={s.name} />
                  ))}
                </div>
              </Link>
            );
          })}
        </div>
      )}
    </PortalPage>
  );
}
