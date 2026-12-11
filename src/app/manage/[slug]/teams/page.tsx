import type { Metadata } from "next";
import Link from "next/link";
import { Search, Shield, Users } from "lucide-react";
import { requireStaff } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { Avatar, EmptyState, PageHeader } from "@/components/ui/misc";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card } from "@/components/ui/card";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { CreateTeamButton } from "@/components/manage/people/team-form";
import { loadProfileNames, loadRules } from "@/components/manage/people/load";
import { affiliationMeta } from "@/components/manage/people/meta";
import { createTeam } from "./actions";

export const metadata: Metadata = { title: "Teams" };

export default async function TeamsPage({ params, searchParams }: PageProps<"/manage/[slug]/teams">) {
  const { slug } = await params;
  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q.trim() : "";
  const { league } = await requireStaff(slug);
  const supabase = await createClient();
  let teamsReq = supabase.from("teams").select("*").eq("league_id", league.id).order("name");
  if (q) teamsReq = teamsReq.ilike("name", `%${q.replace(/[%_]/g, "")}%`);
  const [{ data: teams }, { data: entrants }, { rules, showBatch }, { data: rosters }] = await Promise.all([
    teamsReq,
    supabase.from("entrants").select("id, team_id, status, competitions(name)").eq("league_id", league.id).not("team_id", "is", null),
    loadRules(supabase, league.id),
    supabase.from("entrant_players").select("player_id, entrants!inner(team_id)").eq("league_id", league.id).not("entrants.team_id", "is", null),
  ]);
  const captains = await loadProfileNames(supabase, (teams ?? []).map((t) => t.captain_user_id));
  const aff = affiliationMeta(league, rules.map((r) => r.kind));
  const rows = (teams ?? []).map((t) => {
    const entries = (entrants ?? []).filter((e) => e.team_id === t.id);
    const players = new Set((rosters ?? []).filter((r) => (r.entrants as { team_id: string | null } | null)?.team_id === t.id).map((r) => r.player_id));
    return {
      ...t,
      captain: t.captain_user_id ? captains.get(t.captain_user_id) ?? "Captain" : null,
      entries: entries.length,
      pending: entries.filter((e) => e.status === "pending").length,
      players: players.size,
    };
  });

  return (
    <div>
      <PageHeader
        title="Teams"
        description="Create teams, assign captains, and manage rosters for each competition."
        actions={<CreateTeamButton action={createTeam.bind(null, slug)} slug={slug} leagueId={league.id} showBatch={showBatch} {...aff} />}
      />
      <form className="mb-4 flex max-w-md gap-2">
        <Input name="q" defaultValue={q} placeholder="Search teams" aria-label="Search teams" />
        <Button type="submit" variant="outline" size="icon" aria-label="Search"><Search /></Button>
      </form>
      {!rows.length ? (
        <EmptyState icon={<Shield />} title={q ? "No teams match your search" : "No teams yet"} description="Teams can be registered into team competitions once created." />
      ) : (
        <>
          <Card className="hidden overflow-hidden md:block">
            <Table>
              <THead>
                <TR>
                  <TH>Team</TH>
                  {showBatch ? <TH>Batch</TH> : null}
                  {aff.showAffiliation ? <TH>{aff.affiliationLabel}</TH> : null}
                  <TH>Captain</TH>
                  <TH className="text-right">Players</TH>
                  <TH className="text-right">Entries</TH>
                </TR>
              </THead>
              <TBody>
                {rows.map((t) => (
                  <TR key={t.id}>
                    <TD>
                      <Link href={`/manage/${slug}/teams/${t.id}`} className="flex items-center gap-3 font-medium hover:underline">
                        <Avatar name={t.name} src={t.logo_url} color={t.primary_color} size={32} />
                        <span>{t.name}</span>
                        {t.short_name ? <span className="text-xs text-muted-foreground">{t.short_name}</span> : null}
                      </Link>
                    </TD>
                    {showBatch ? <TD>{t.graduation_batch ?? "—"}</TD> : null}
                    {aff.showAffiliation ? <TD>{t.affiliation ?? "—"}</TD> : null}
                    <TD>{t.captain ?? <span className="text-muted-foreground">Not assigned</span>}</TD>
                    <TD className="text-right font-score text-base">{t.players}</TD>
                    <TD className="text-right">
                      <span className="font-score text-base">{t.entries}</span>
                      {t.pending ? <Badge variant="warning" className="ml-2">{t.pending} pending</Badge> : null}
                    </TD>
                  </TR>
                ))}
              </TBody>
            </Table>
          </Card>
          <div className="grid gap-3 md:hidden">
            {rows.map((t) => (
              <Link key={t.id} href={`/manage/${slug}/teams/${t.id}`} className="flex items-center gap-3 rounded-xl border bg-card p-3">
                <Avatar name={t.name} src={t.logo_url} color={t.primary_color} size={40} />
                <div className="min-w-0 flex-1">
                  <div className="truncate font-medium">{t.name}</div>
                  <div className="text-xs text-muted-foreground">
                    {[showBatch && t.graduation_batch ? `Batch ${t.graduation_batch}` : null, t.captain ? `Capt. ${t.captain}` : "No captain"].filter(Boolean).join(" · ")}
                  </div>
                </div>
                <div className="flex items-center gap-1 text-sm text-muted-foreground"><Users className="size-4" /> {t.players}</div>
                {t.pending ? <Badge variant="warning">{t.pending}</Badge> : null}
              </Link>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
