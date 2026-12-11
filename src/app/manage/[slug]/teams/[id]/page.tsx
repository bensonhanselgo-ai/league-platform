import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Trash2, Trophy } from "lucide-react";
import { requireStaff } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { Alert, Avatar, EmptyState, PageHeader } from "@/components/ui/misc";
import { ActionButton } from "@/components/manage/content/action-ui";
import { EditTeamButton } from "@/components/manage/people/team-form";
import { CaptainPanel, EntryCard, RegisterTeamButton, type RosterEntry } from "@/components/manage/people/team-detail";
import type { RpcClearance } from "@/components/manage/people/clearance";
import { loadProfileNames, loadRules } from "@/components/manage/people/load";
import { affiliationMeta } from "@/components/manage/people/meta";
import * as A from "../actions";

export const metadata: Metadata = { title: "Team" };

export default async function TeamPage({ params }: PageProps<"/manage/[slug]/teams/[id]">) {
  const { slug, id } = await params;
  const { league } = await requireStaff(slug);
  const supabase = await createClient();
  const { data: team } = await supabase.from("teams").select("*").eq("id", id).eq("league_id", league.id).maybeSingle();
  if (!team) notFound();

  const [{ data: entrants }, { data: comps }, { data: divisions }, { data: players }, { rules, showBatch }, clearanceRes] = await Promise.all([
    supabase
      .from("entrants")
      .select("id, status, competition_id, division_id, competitions(name, rules), divisions(name), entrant_players(player_id, jersey_number, is_captain, players(display_name, user_id))")
      .eq("team_id", id)
      .order("created_at"),
    supabase.from("competitions").select("id, name, status, entrant_type").eq("league_id", league.id).eq("entrant_type", "team").order("created_at"),
    supabase.from("divisions").select("id, name, competition_id").eq("league_id", league.id).order("sort_order"),
    supabase.from("players").select("id, display_name, user_id, jersey_number, graduation_batch").eq("league_id", league.id).order("last_name").limit(2000),
    loadRules(supabase, league.id),
    supabase.rpc("team_clearance", { p_team: id }),
  ]);
  const captainName = team.captain_user_id ? (await loadProfileNames(supabase, [team.captain_user_id])).get(team.captain_user_id) ?? "Captain" : null;
  const aff = affiliationMeta(league, rules.map((r) => r.kind));
  const clearance: Record<string, RpcClearance> = Object.fromEntries((clearanceRes.data ?? []).map((r) => [r.player_id, r.clearance as unknown as RpcClearance]));

  const entries: RosterEntry[] = (entrants ?? []).map((e) => {
    const c = e.competitions as { name: string; rules: Record<string, unknown> } | null;
    const num = (v: unknown) => (v === undefined || v === null || v === "" ? null : Number(v));
    return {
      id: e.id,
      competition: c?.name ?? "Competition",
      competitionId: e.competition_id,
      status: e.status,
      division: (e.divisions as { name: string } | null)?.name ?? null,
      rosterMin: num(c?.rules?.rosterMin),
      rosterMax: num(c?.rules?.rosterMax),
      players: (e.entrant_players ?? [])
        .map((ep) => {
          const p = ep.players as { display_name: string; user_id: string | null } | null;
          return { id: ep.player_id, name: p?.display_name ?? "Player", jersey: ep.jersey_number, captain: ep.is_captain, linked: !!p?.user_id };
        })
        .sort((a, b) => a.name.localeCompare(b.name)),
    };
  });
  const registered = new Set(entries.map((e) => e.competitionId));
  const available = (comps ?? []).filter((c) => !registered.has(c.id) && c.status !== "completed");
  const playerOptions = (players ?? []).map((p) => ({
    id: p.id,
    label: p.display_name ?? "",
    hint: [p.jersey_number ? `#${p.jersey_number}` : null, showBatch && p.graduation_batch ? `Batch ${p.graduation_batch}` : null].filter(Boolean).join(" · ") || null,
  }));
  const accountPlayers = (players ?? []).filter((p) => p.user_id).map((p) => ({ id: p.id, label: p.display_name ?? "", hint: p.user_id === team.captain_user_id ? "current captain" : null }));

  const bind = {
    setStatus: A.setEntrantStatus.bind(null, slug, id),
    remove: A.deleteEntrant.bind(null, slug, id),
    add: A.addRosterPlayer.bind(null, slug, id),
    jersey: A.updateRosterPlayer.bind(null, slug, id),
    captain: A.toggleRosterCaptain.bind(null, slug, id),
    removePlayer: A.removeRosterPlayer.bind(null, slug, id),
  };

  return (
    <div className="grid gap-6">
      <Link href={`/manage/${slug}/teams`} className="flex w-fit items-center gap-1 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="size-4" /> Teams</Link>
      <PageHeader
        className="mb-0"
        title={
          <span className="flex items-center gap-3">
            <Avatar name={team.name} src={team.logo_url} color={team.primary_color} size={44} />
            {team.name}
          </span>
        }
        description={[team.short_name, showBatch && team.graduation_batch ? `Batch ${team.graduation_batch}` : null, aff.showAffiliation ? team.affiliation : null].filter(Boolean).join(" · ") || undefined}
        actions={
          <>
            <EditTeamButton action={A.updateTeam.bind(null, slug, id)} leagueId={league.id} values={team} showBatch={showBatch} {...aff} />
            <RegisterTeamButton competitions={available} divisions={divisions ?? []} action={A.registerTeam.bind(null, slug, id)} />
            <ActionButton
              action={A.deleteTeam.bind(null, slug, id)}
              variant="ghost"
              aria-label="Delete team"
              confirm={{ title: `Delete ${team.name}?`, description: "This removes the team, its entries and rosters. Teams that have played matches cannot be deleted.", confirmLabel: "Delete team", destructive: true }}
            >
              <Trash2 />
            </ActionButton>
          </>
        }
      />
      {clearanceRes.error ? <Alert variant="warning" title="Clearance status unavailable">{clearanceRes.error.message}</Alert> : null}
      <div className="grid items-start gap-6 lg:grid-cols-[1fr_22rem]">
        <div className="grid gap-4">
          {entries.length ? (
            entries.map((e) => <EntryCard key={e.id} slug={slug} entry={e} playerOptions={playerOptions} clearance={clearance} actions={bind} />)
          ) : (
            <EmptyState icon={<Trophy />} title="Not registered in any competition" description={available.length ? "Register the team to build its roster." : "There is no open team competition to register for."} />
          )}
        </div>
        <CaptainPanel captainName={captainName} accountPlayers={accountPlayers} assign={A.assignCaptain.bind(null, slug, id)} remove={A.removeCaptain.bind(null, slug, id)} />
      </div>
    </div>
  );
}
