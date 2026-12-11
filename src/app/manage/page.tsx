import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, Plus, Settings2 } from "lucide-react";
import { requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { SiteHeader } from "@/components/shell/site-header";
import { SportIcon } from "@/components/league/sport-icon";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState, PageHeader } from "@/components/ui/misc";
import { contrastText } from "@/lib/utils";

export const metadata: Metadata = { title: "Leagues I manage" };

export default async function ManageIndexPage() {
  const user = await requireUser("/manage");
  const supabase = await createClient();
  const [{ data: roles }, { data: orgs }] = await Promise.all([
    supabase.from("league_roles").select("league_id, role, scope_sport_id").eq("user_id", user.id).in("role", ["league_admin", "tournament_organizer"]),
    supabase.from("organization_members").select("organization_id, role").eq("user_id", user.id).in("role", ["owner", "admin"]),
  ]);
  const roleByLeague = new Map<string, string>();
  for (const r of roles ?? []) if (roleByLeague.get(r.league_id) !== "league_admin") roleByLeague.set(r.league_id, r.role);
  const orgIds = (orgs ?? []).map((o) => o.organization_id);
  const leagueIds = [...roleByLeague.keys()];

  const select = "id, slug, name, status, visibility, category_label, logo_url, primary_color, organization_id, sports(sport_key, name)";
  const queries = [];
  if (leagueIds.length) queries.push(supabase.from("leagues").select(select).in("id", leagueIds));
  if (orgIds.length) queries.push(supabase.from("leagues").select(select).in("organization_id", orgIds));
  const results = await Promise.all(queries);
  const map = new Map<string, NonNullable<(typeof results)[number]["data"]>[number]>();
  for (const r of results) for (const l of r.data ?? []) map.set(l.id, l);
  const leagues = [...map.values()].sort((a, b) => a.name.localeCompare(b.name));

  return (
    <>
      <SiteHeader />
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8">
        <PageHeader
          title="Leagues I manage"
          description="Open a league's organizer console to manage competitions, schedules, teams and results."
          actions={
            <Button asChild>
              <Link href="/leagues/new">
                <Plus /> New league
              </Link>
            </Button>
          }
        />
        {leagues.length ? (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {leagues.map((l) => {
              const role = roleByLeague.get(l.id) ?? "league_admin";
              return (
                <Card key={l.id} className="flex flex-col overflow-hidden">
                  <div className="h-2" style={{ background: l.primary_color }} />
                  <div className="flex flex-1 flex-col gap-3 p-5">
                    <div className="flex items-start gap-3">
                      <span className="flex size-11 shrink-0 items-center justify-center overflow-hidden rounded-lg font-display font-semibold" style={{ background: l.primary_color, color: contrastText(l.primary_color) }}>
                        {l.logo_url ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={l.logo_url} alt="" className="size-full object-cover" />
                        ) : (
                          l.name.slice(0, 1)
                        )}
                      </span>
                      <div className="min-w-0">
                        <h2 className="truncate font-semibold">{l.name}</h2>
                        <p className="text-xs text-muted-foreground">{l.category_label}</p>
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      <Badge variant={l.status === "published" ? "success" : l.status === "draft" ? "warning" : "secondary"}>{l.status}</Badge>
                      <Badge variant="outline">{l.visibility}</Badge>
                      <Badge variant="outline">{role === "league_admin" ? "Admin" : "Organizer"}</Badge>
                    </div>
                    <div className="flex flex-wrap gap-2 text-xs text-muted-foreground">
                      {(l.sports ?? []).map((s) => (
                        <span key={s.name} className="inline-flex items-center gap-1">
                          <SportIcon sport={s.sport_key} /> {s.name}
                        </span>
                      ))}
                    </div>
                    <div className="mt-auto flex gap-2 pt-2">
                      <Button asChild size="sm" className="flex-1">
                        <Link href={`/manage/${l.slug}`}>
                          <Settings2 /> Open console
                        </Link>
                      </Button>
                      <Button asChild size="sm" variant="outline">
                        <Link href={`/l/${l.slug}`}>
                          Portal <ArrowRight />
                        </Link>
                      </Button>
                    </div>
                  </div>
                </Card>
              );
            })}
          </div>
        ) : (
          <EmptyState
            title="You don't manage any leagues yet"
            description="Create a league with the setup wizard, or ask a league admin to invite you as an organizer."
            action={
              <Button asChild>
                <Link href="/leagues/new">
                  <Plus /> Create a league
                </Link>
              </Button>
            }
          />
        )}
      </main>
    </>
  );
}
