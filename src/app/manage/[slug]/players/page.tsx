import type { Metadata } from "next";
import Link from "next/link";
import { Link2, Search, ShieldAlert, ShieldCheck, UserRound } from "lucide-react";
import { requireStaff } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { Avatar, EmptyState, PageHeader } from "@/components/ui/misc";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input, Select } from "@/components/ui/input";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { CreatePlayerButton } from "@/components/manage/people/player-form";
import { computeClearance } from "@/components/manage/people/clearance";
import { loadCompetitions, loadEligibility, loadRosters, loadRules, loadSignatures, loadTemplates, waiversRequired } from "@/components/manage/people/load";
import { checkPlayerDuplicates, createPlayer } from "./actions";

export const metadata: Metadata = { title: "Players" };

const FILTERS = {
  all: "All players",
  pending_eligibility: "Pending eligibility",
  unsigned: "Unsigned waivers",
  unlinked: "No linked account",
  blocked: "Not cleared to play",
} as const;
type FilterKey = keyof typeof FILTERS;
const PAGE = 50;

export default async function PlayersPage({ params, searchParams }: PageProps<"/manage/[slug]/players">) {
  const { slug } = await params;
  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q.trim().toLowerCase() : "";
  const f: FilterKey = typeof sp.f === "string" && sp.f in FILTERS ? (sp.f as FilterKey) : "all";
  const teamFilter = typeof sp.team === "string" ? sp.team : "";
  const page = Math.max(1, Number(sp.page) || 1);

  const { league, settings, sports } = await requireStaff(slug);
  const supabase = await createClient();
  const [{ data: players }, { data: contacts }, { data: teams }, rosters, comps, ruleInfo, elig, templates, signatures] = await Promise.all([
    supabase.from("players").select("id, display_name, first_name, last_name, user_id, photo_url, jersey_number, graduation_batch").eq("league_id", league.id).order("last_name").order("first_name").limit(5000),
    supabase.from("player_contacts").select("player_id, email").eq("league_id", league.id),
    supabase.from("teams").select("id, name").eq("league_id", league.id).order("name"),
    loadRosters(supabase, league.id),
    loadCompetitions(supabase, league.id),
    loadRules(supabase, league.id),
    loadEligibility(supabase, league.id),
    loadTemplates(supabase, league.id),
    loadSignatures(supabase, league.id),
  ]);
  const emailOf = new Map((contacts ?? []).map((c) => [c.player_id, c.email]));
  const teamName = new Map((teams ?? []).map((t) => [t.id, t.name]));
  const sportName = new Map(sports.map((s) => [s.id, s.name]));
  const compSport = new Map(comps.map((c) => [c.id, c.sport_id]));
  const reqW = waiversRequired(settings);

  const rows = (players ?? []).map((p) => {
    const mine = rosters.filter((r) => r.player_id === p.id);
    const compIds = mine.map((r) => r.competition_id);
    const clearance = computeClearance({ playerId: p.id, rules: ruleInfo.rules, elig, templates, signatures, competitionIds: compIds, waiversRequired: reqW });
    return {
      ...p,
      email: emailOf.get(p.id) ?? null,
      teams: Array.from(new Set(mine.map((r) => (r.team_id ? teamName.get(r.team_id) : r.entrant_name)).filter(Boolean))) as string[],
      teamIds: mine.map((r) => r.team_id),
      sports: Array.from(new Set(compIds.map((c) => sportName.get(compSport.get(c) ?? "")).filter(Boolean))) as string[],
      clearance,
      pendingElig: elig.some((e) => e.player_id === p.id && e.status === "pending"),
    };
  });

  const filtered = rows.filter((r) => {
    if (q && !`${r.display_name} ${r.email ?? ""} ${r.jersey_number ?? ""}`.toLowerCase().includes(q)) return false;
    if (teamFilter && !r.teamIds.includes(teamFilter)) return false;
    if (f === "pending_eligibility") return r.pendingElig;
    if (f === "unsigned") return r.clearance.documents.length > 0;
    if (f === "unlinked") return !r.user_id;
    if (f === "blocked") return !r.clearance.cleared;
    return true;
  });
  const pages = Math.max(1, Math.ceil(filtered.length / PAGE));
  const visible = filtered.slice((page - 1) * PAGE, page * PAGE);
  const qs = (patch: Record<string, string | number | null>) => {
    const u = new URLSearchParams();
    const base: Record<string, string | number | null> = { q: q || null, f: f === "all" ? null : f, team: teamFilter || null, page: null, ...patch };
    for (const [k, v] of Object.entries(base)) if (v !== null && v !== "") u.set(k, String(v));
    const s = u.toString();
    return s ? `?${s}` : "?";
  };

  const statusBadge = (r: (typeof rows)[number]) =>
    r.clearance.cleared ? (
      <Badge variant="success"><ShieldCheck className="size-3" /> Cleared</Badge>
    ) : (
      <Badge variant={r.clearance.eligibility.some((e) => e.status === "rejected") ? "destructive" : "warning"} title={[...r.clearance.eligibility.map((e) => `${e.label}: ${e.status}`), ...r.clearance.documents.map((d) => `${d.title}: ${d.state}`)].join("\n")}>
        <ShieldAlert className="size-3" /> {r.clearance.eligibility.length ? `${r.clearance.eligibility.length} eligibility` : ""}{r.clearance.eligibility.length && r.clearance.documents.length ? " · " : ""}{r.clearance.documents.length ? `${r.clearance.documents.length} unsigned` : ""}
      </Badge>
    );

  return (
    <div>
      <PageHeader
        title="Players"
        description={`${rows.length} player${rows.length === 1 ? "" : "s"} in this league. Private contact details are visible to staff only.`}
        actions={<CreatePlayerButton slug={slug} leagueId={league.id} flags={ruleInfo} check={checkPlayerDuplicates.bind(null, slug)} create={createPlayer.bind(null, slug)} />}
      />
      <form className="mb-3 grid gap-2 sm:flex sm:flex-wrap">
        <div className="flex min-w-0 flex-1 gap-2 sm:max-w-sm">
          <Input name="q" defaultValue={q} placeholder="Search name, email, jersey" aria-label="Search players" />
          <Button type="submit" variant="outline" size="icon" aria-label="Search"><Search /></Button>
        </div>
        <Select name="team" defaultValue={teamFilter} aria-label="Filter by team" className="sm:w-48">
          <option value="">All teams</option>
          {(teams ?? []).map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
        </Select>
        {f !== "all" ? <input type="hidden" name="f" value={f} /> : null}
        <Button type="submit" variant="secondary" className="sm:w-auto">Apply</Button>
      </form>
      <nav className="mb-4 flex flex-wrap gap-1.5" aria-label="Quick filters">
        {(Object.keys(FILTERS) as FilterKey[]).map((k) => (
          <Link key={k} href={qs({ f: k === "all" ? null : k })} className={`rounded-full border px-3 py-1 text-xs font-medium ${f === k ? "border-primary bg-primary text-primary-foreground" : "bg-card hover:bg-muted"}`}>
            {FILTERS[k]}
            {k !== "all" ? <span className="ml-1 opacity-70">{rows.filter((r) => (k === "pending_eligibility" ? r.pendingElig : k === "unsigned" ? r.clearance.documents.length > 0 : k === "unlinked" ? !r.user_id : !r.clearance.cleared)).length}</span> : null}
          </Link>
        ))}
      </nav>

      {!visible.length ? (
        <EmptyState icon={<UserRound />} title={rows.length ? "No players match these filters" : "No players yet"} description={rows.length ? undefined : "Create players here, or let captains add them to their rosters."} />
      ) : (
        <>
          <Card className="hidden overflow-hidden md:block">
            <Table>
              <THead>
                <TR><TH>Player</TH><TH>Team</TH><TH>Sports</TH><TH>Account</TH><TH>Clearance</TH></TR>
              </THead>
              <TBody>
                {visible.map((r) => (
                  <TR key={r.id}>
                    <TD>
                      <Link href={`/manage/${slug}/players/${r.id}`} className="flex items-center gap-3 hover:underline">
                        <Avatar name={r.display_name ?? ""} src={r.photo_url} size={32} />
                        <span className="grid">
                          <span className="font-medium">{r.display_name}{r.jersey_number ? <span className="ml-1.5 font-score text-muted-foreground">#{r.jersey_number}</span> : null}</span>
                          {r.email ? <span className="text-xs text-muted-foreground">{r.email}</span> : null}
                        </span>
                      </Link>
                    </TD>
                    <TD className="max-w-56 truncate">{r.teams.join(", ") || <span className="text-muted-foreground">—</span>}</TD>
                    <TD>{r.sports.join(", ") || <span className="text-muted-foreground">—</span>}</TD>
                    <TD>{r.user_id ? <Badge variant="success"><Link2 className="size-3" /> Linked</Badge> : <Badge variant="outline">Unlinked</Badge>}</TD>
                    <TD>{statusBadge(r)}</TD>
                  </TR>
                ))}
              </TBody>
            </Table>
          </Card>
          <div className="grid gap-3 md:hidden">
            {visible.map((r) => (
              <Link key={r.id} href={`/manage/${slug}/players/${r.id}`} className="flex items-center gap-3 rounded-xl border bg-card p-3">
                <Avatar name={r.display_name ?? ""} src={r.photo_url} size={40} />
                <div className="min-w-0 flex-1">
                  <div className="truncate font-medium">{r.display_name}</div>
                  <div className="truncate text-xs text-muted-foreground">{[r.teams.join(", "), r.sports.join(", ")].filter(Boolean).join(" · ") || "Not rostered"}</div>
                  <div className="mt-1 flex flex-wrap gap-1">{statusBadge(r)}{!r.user_id ? <Badge variant="outline">Unlinked</Badge> : null}</div>
                </div>
              </Link>
            ))}
          </div>
          {pages > 1 ? (
            <div className="mt-4 flex items-center justify-between text-sm">
              <span className="text-muted-foreground">Page {page} of {pages} · {filtered.length} players</span>
              <div className="flex gap-2">
                {page > 1 ? <Button asChild variant="outline" size="sm"><Link href={qs({ page: page - 1 })}>Previous</Link></Button> : null}
                {page < pages ? <Button asChild variant="outline" size="sm"><Link href={qs({ page: page + 1 })}>Next</Link></Button> : null}
              </div>
            </div>
          ) : null}
        </>
      )}
    </div>
  );
}
