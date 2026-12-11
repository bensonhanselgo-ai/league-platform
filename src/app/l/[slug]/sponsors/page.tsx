import { notFound } from "next/navigation";
import { Award, ExternalLink, HeartHandshake } from "lucide-react";
import { getLeagueContext } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { EmptyState } from "@/components/ui/misc";
import { portalMetadata } from "@/components/portal/metadata";
import { leagueCompetitions, leagueSponsors, TIER_LABELS, TIER_ORDER } from "@/components/portal/queries";
import { LogoTile, PortalPage, SectionHeader } from "@/components/portal/ui";
import { cn } from "@/lib/utils";

export async function generateMetadata({ params }: PageProps<"/l/[slug]/sponsors">) {
  return portalMetadata(params, "Sponsors");
}

export default async function SponsorsPage({ params }: PageProps<"/l/[slug]/sponsors">) {
  const { slug } = await params;
  const { league } = await getLeagueContext(slug);
  if (!league.sponsorship_enabled) notFound();
  const supabase = await createClient();
  const [{ sponsors, placements }, { data: awards }, competitions] = await Promise.all([
    leagueSponsors(league.id, true),
    supabase.from("awards").select("*").eq("league_id", league.id).order("sort_order"),
    leagueCompetitions(league.id),
  ]);
  const sponsorById = new Map(sponsors.map((s) => [s.id, s]));
  const compName = new Map(competitions.map((c) => [c.id, c.name]));
  const tiers = TIER_ORDER.map((t) => ({ tier: t, list: sponsors.filter((s) => s.tier === t) })).filter((t) => t.list.length);

  return (
    <PortalPage title="Sponsors & partners" description={`${league.name} is made possible by our partners.`}>
      {!sponsors.length && !(awards ?? []).length ? (
        <EmptyState icon={<HeartHandshake />} title="Sponsors coming soon" />
      ) : (
        <div className="grid gap-12">
          {tiers.map(({ tier, list }) => {
            const big = tier === "title" || tier === "presenting";
            return (
              <section key={tier}>
                <SectionHeader title={TIER_LABELS[tier]} />
                <div className={cn("grid gap-4", big ? "md:grid-cols-2" : "sm:grid-cols-2 lg:grid-cols-3")}>
                  {list.map((s) => {
                    const labels = [...new Set(placements.filter((p) => p.sponsor_id === s.id && p.label).map((p) => p.label!))];
                    const comps = [...new Set(placements.filter((p) => p.sponsor_id === s.id && p.competition_id).map((p) => compName.get(p.competition_id!)).filter(Boolean))];
                    return (
                      <article key={s.id} className={cn("flex gap-4 rounded-xl border bg-card p-5", big && "border-brand/30 sm:p-6")}>
                        <LogoTile name={s.name} src={s.logo_url} size={big ? 88 : 60} className="rounded-xl bg-white" />
                        <div className="min-w-0 flex-1">
                          <h3 className={cn("font-display font-semibold", big ? "text-2xl" : "text-lg")}>{s.name}</h3>
                          {labels.length > 0 && <div className="text-sm font-medium text-brand">{labels.join(" · ")}</div>}
                          {s.description && <p className="mt-1.5 text-sm text-muted-foreground">{s.description}</p>}
                          {comps.length > 0 && <p className="mt-1.5 text-xs text-muted-foreground">Sponsor of {comps.join(", ")}</p>}
                          {s.website_url && (
                            <a href={s.website_url} target="_blank" rel="noopener noreferrer sponsored" className="mt-2 inline-flex items-center gap-1 text-sm font-medium hover:underline">
                              Visit website <ExternalLink className="size-3.5" />
                            </a>
                          )}
                        </div>
                      </article>
                    );
                  })}
                </div>
              </section>
            );
          })}

          {(awards ?? []).length > 0 && (
            <section>
              <SectionHeader title="Awards & prizes" />
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {(awards ?? []).map((a) => {
                  const s = a.sponsor_id ? sponsorById.get(a.sponsor_id) : undefined;
                  return (
                    <article key={a.id} className="rounded-xl border bg-card p-5">
                      <Award className="size-6 text-brand" />
                      <h3 className="mt-2 font-display text-lg font-semibold">{a.title}</h3>
                      {a.competition_id && compName.get(a.competition_id) && <div className="text-xs text-muted-foreground">{compName.get(a.competition_id)}</div>}
                      {a.prize && <div className="mt-2 font-score text-xl font-bold">{a.prize}</div>}
                      {a.description && <p className="mt-1 text-sm text-muted-foreground">{a.description}</p>}
                      {s && (
                        <div className="mt-3 flex items-center gap-2 border-t pt-3 text-xs text-muted-foreground">
                          <LogoTile name={s.name} src={s.logo_url} size={22} /> Presented by <span className="font-semibold text-foreground">{s.name}</span>
                        </div>
                      )}
                    </article>
                  );
                })}
              </div>
            </section>
          )}
        </div>
      )}
    </PortalPage>
  );
}
