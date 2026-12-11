import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import { MATCH_LIST_SELECT, loadCompetition, standingsForBundle, type MatchListItem, type StandingsTable } from "@/lib/data/competition";
import { getSportModule, type StatColumn } from "@/lib/sports";
import { parseClearance, type Clearance } from "@/components/dashboard/clearance";
import { DEFAULT_TZ } from "@/lib/utils";

type DB = SupabaseClient<Database>;

export type LeagueLite = {
  id: string;
  slug: string;
  name: string;
  logo_url: string | null;
  primary_color: string;
  secondary_color: string;
  timezone: string;
};

export type SportStat = {
  sportKey: string;
  sportName: string;
  games: number;
  columns: { col: StatColumn; total: number; avg: number }[];
};

export type RoleLink = { label: string; href: string; leagueName: string; kind: "staff" | "captain" | "official" | "player" };

const LEAGUE_COLS = "id, slug, name, logo_url, primary_color, secondary_color, timezone" as const;

function uniq<T>(xs: T[]) {
  return Array.from(new Set(xs));
}

/** Everything the personal dashboard shows, across all leagues and sports the user takes part in. */
export async function loadDashboard(supabase: DB, user: { id: string; email: string }) {
  const [players, roles, captainTeams, officials, orgs, invitations, notifications, unreadCount] = await Promise.all([
    supabase.from("players").select(`id, league_id, first_name, last_name, display_name, photo_url, jersey_number, position, league:leagues(${LEAGUE_COLS})`).eq("user_id", user.id),
    supabase.from("league_roles").select(`role, league_id, scope_team_id, scope_sport_id, league:leagues(${LEAGUE_COLS})`).eq("user_id", user.id),
    supabase.from("teams").select(`id, name, logo_url, primary_color, league_id, league:leagues(${LEAGUE_COLS})`).eq("captain_user_id", user.id),
    supabase.from("officials").select(`id, league_id, kind, league:leagues(${LEAGUE_COLS})`).eq("user_id", user.id),
    supabase.from("organization_members").select("organization_id, role").eq("user_id", user.id).in("role", ["owner", "admin"]),
    supabase.from("invitations").select("id, token, role, league_id, team_id, created_at, league:leagues(name, slug), team:teams(name)").eq("email", user.email).is("accepted_at", null).order("created_at", { ascending: false }),
    supabase.from("notifications").select("id, title, body, link, kind, read_at, created_at").order("created_at", { ascending: false }).limit(5),
    supabase.from("notifications").select("id", { count: "exact", head: true }).is("read_at", null),
  ]);

  const myPlayers = (players.data ?? []).filter((p) => p.league);
  const playerIds = myPlayers.map((p) => p.id);

  // Leagues the user participates in (as player, role holder, captain or official)
  const leagues = new Map<string, LeagueLite>();
  for (const row of [...myPlayers, ...(roles.data ?? []), ...(captainTeams.data ?? []), ...(officials.data ?? [])]) {
    if (row.league) leagues.set(row.league.id, row.league);
  }
  // org admins are staff of every league in their organisations
  const orgIds = (orgs.data ?? []).map((o) => o.organization_id);
  const orgLeagueIds: string[] = [];
  if (orgIds.length) {
    const { data } = await supabase.from("leagues").select(LEAGUE_COLS).in("organization_id", orgIds);
    for (const l of data ?? []) {
      leagues.set(l.id, l);
      orgLeagueIds.push(l.id);
    }
  }

  // Teams I captain via role grants (scope_team_id) in addition to captain_user_id
  const roleTeamIds = (roles.data ?? []).filter((r) => r.role === "team_captain" && r.scope_team_id).map((r) => r.scope_team_id!);
  const captainTeamRows = [...(captainTeams.data ?? [])];
  const missingTeamIds = roleTeamIds.filter((id) => !captainTeamRows.some((t) => t.id === id));
  if (missingTeamIds.length) {
    const { data } = await supabase.from("teams").select(`id, name, logo_url, primary_color, league_id, league:leagues(${LEAGUE_COLS})`).in("id", missingTeamIds);
    captainTeamRows.push(...(data ?? []));
  }
  const captainTeamIds = captainTeamRows.map((t) => t.id);

  // Entrants: rosters I am on + entries of teams I captain
  const [rosterRes, teamEntrantsRes] = await Promise.all([
    playerIds.length
      ? supabase.from("entrant_players").select("entrant_id, player_id, jersey_number, is_captain, entrant:entrants(id, name, team_id, status, competition_id, league_id)").in("player_id", playerIds)
      : Promise.resolve({ data: [] as never[] }),
    captainTeamIds.length
      ? supabase.from("entrants").select("id, name, team_id, status, competition_id, league_id").in("team_id", captainTeamIds)
      : Promise.resolve({ data: [] as never[] }),
  ]);
  type EntrantLite = { id: string; name: string; team_id: string | null; status: string; competition_id: string; league_id: string };
  const entrants = new Map<string, EntrantLite>();
  for (const r of rosterRes.data ?? []) if (r.entrant) entrants.set(r.entrant.id, r.entrant);
  for (const e of teamEntrantsRes.data ?? []) entrants.set(e.id, e);
  const activeEntrants = [...entrants.values()].filter((e) => e.status !== "withdrawn" && e.status !== "rejected");
  const myEntrantIds = activeEntrants.map((e) => e.id);
  const compIds = uniq(activeEntrants.map((e) => e.competition_id));

  // Teams I play for (from rosters)
  const playTeamIds = uniq(activeEntrants.map((e) => e.team_id).filter((x): x is string => !!x));
  const teamsRes = playTeamIds.length ? await supabase.from("teams").select("id, name, logo_url, primary_color, league_id").in("id", playTeamIds) : { data: [] };

  const officialIds = (officials.data ?? []).map((o) => o.id);
  const nowIso = new Date().toISOString();
  const dayAgoIso = new Date(Date.now() - 12 * 3600_000).toISOString();
  const inList = myEntrantIds.join(",");

  const [competitionsRes, upcomingRes, resultsRes, officiatingIdsRes, statsRes, clearances] = await Promise.all([
    compIds.length
      ? supabase.from("competitions").select("id, name, format, status, entrant_type, league_id, registration_deadline, sport:sports(id, name, sport_key, config)").in("id", compIds)
      : Promise.resolve({ data: [] as never[] }),
    myEntrantIds.length
      ? supabase.from("matches").select(MATCH_LIST_SELECT).or(`entrant1_id.in.(${inList}),entrant2_id.in.(${inList})`)
          .in("status", ["scheduled", "in_progress", "postponed", "completed"]).or(`scheduled_at.gte.${dayAgoIso},scheduled_at.is.null,status.eq.in_progress`)
          .order("scheduled_at", { ascending: true, nullsFirst: false }).limit(40)
      : Promise.resolve({ data: [] as never[] }),
    myEntrantIds.length
      ? supabase.from("matches").select(MATCH_LIST_SELECT).or(`entrant1_id.in.(${inList}),entrant2_id.in.(${inList})`)
          .in("status", ["finalized", "forfeit"]).order("scheduled_at", { ascending: false, nullsFirst: false }).limit(30)
      : Promise.resolve({ data: [] as never[] }),
    officialIds.length ? supabase.from("match_officials").select("match_id, role").in("official_id", officialIds) : Promise.resolve({ data: [] as never[] }),
    playerIds.length ? supabase.from("player_match_stats").select("match_id, player_id, sport_id, stats").in("player_id", playerIds) : Promise.resolve({ data: [] as never[] }),
    Promise.all(myPlayers.map(async (p) => {
      const { data } = await supabase.rpc("my_player_clearance", { p_player: p.id });
      return [p.id, parseClearance(data)] as const;
    })),
  ]);

  const officiatingMatchIds = uniq((officiatingIdsRes.data ?? []).map((m) => m.match_id));
  const officiating = officiatingMatchIds.length
    ? ((await supabase.from("matches").select(MATCH_LIST_SELECT).in("id", officiatingMatchIds).in("status", ["scheduled", "in_progress", "postponed"])
        .gte("scheduled_at", dayAgoIso).order("scheduled_at").limit(20)).data ?? []) as unknown as MatchListItem[]
    : [];

  const competitions = competitionsRes.data ?? [];

  // Personal statistics, aggregated per sport with the sport module's leaderboard columns
  const statRows = statsRes.data ?? [];
  const sportIds = uniq(statRows.map((r) => r.sport_id));
  const sportsRes = sportIds.length ? await supabase.from("sports").select("id, name, sport_key, config").in("id", sportIds) : { data: [] };
  const sportById = new Map((sportsRes.data ?? []).map((s) => [s.id, s]));
  const bySport = new Map<string, { sportName: string; config: unknown; games: Set<string>; totals: Record<string, number> }>();
  for (const r of statRows) {
    const s = sportById.get(r.sport_id);
    if (!s) continue;
    const agg = bySport.get(s.sport_key) ?? { sportName: s.name, config: s.config, games: new Set<string>(), totals: {} };
    agg.games.add(r.match_id);
    for (const [k, v] of Object.entries((r.stats ?? {}) as Record<string, unknown>)) {
      if (typeof v === "number" && Number.isFinite(v)) agg.totals[k] = (agg.totals[k] ?? 0) + v;
    }
    bySport.set(s.sport_key, agg);
  }
  const stats: SportStat[] = [...bySport.entries()].map(([sportKey, a]) => {
    const mod = getSportModule(sportKey);
    const cols = mod.leaderboardStats(mod.parseConfig(a.config));
    const games = a.games.size;
    return {
      sportKey,
      sportName: a.sportName,
      games,
      columns: cols.map((col) => ({ col, total: a.totals[col.key] ?? 0, avg: games ? (a.totals[col.key] ?? 0) / games : 0 })),
    };
  });

  // Standings + brackets of my competitions (limit work to the most relevant ones)
  const relevant = competitions
    .filter((c) => c.status !== "draft" && c.status !== "registration")
    .sort((a, b) => (a.status === "completed" ? 1 : 0) - (b.status === "completed" ? 1 : 0))
    .slice(0, 8);
  const bundles = (await Promise.all(relevant.map((c) => loadCompetition(supabase, c.id)))).filter((b): b is NonNullable<typeof b> => !!b);
  const standings: { competitionId: string; competitionName: string; leagueId: string; sportKey: string; status: string; tables: StandingsTable[] }[] = [];
  const brackets: { competitionId: string; competitionName: string; leagueId: string; sportKey: string; status: string; myAlive: boolean; stageNames: string[] }[] = [];
  const mySet = new Set(myEntrantIds);
  for (const b of bundles) {
    const tables = standingsForBundle(b).filter((t) => t.rows.some((r) => mySet.has(r.entrantId)));
    if (tables.length) standings.push({ competitionId: b.competition.id, competitionName: b.competition.name, leagueId: b.competition.league_id, sportKey: b.sport.sport_key, status: b.competition.status, tables });
    const elim = b.stages.filter((s) => s.kind === "single_elimination" || s.kind === "double_elimination");
    if (elim.length) {
      const elimIds = new Set(elim.map((s) => s.id));
      const elimMatches = b.matches.filter((m) => elimIds.has(m.stage_id));
      const mine = elimMatches.filter((m) => (m.entrant1_id && mySet.has(m.entrant1_id)) || (m.entrant2_id && mySet.has(m.entrant2_id)));
      if (mine.length) {
        const pending = mine.some((m) => !["finalized", "forfeit", "cancelled", "bye"].includes(m.status));
        brackets.push({ competitionId: b.competition.id, competitionName: b.competition.name, leagueId: b.competition.league_id, sportKey: b.sport.sport_key, status: b.competition.status, myAlive: pending, stageNames: elim.map((s) => s.name) });
      }
    }
  }

  // Announcements relevant to me (RLS filters scope), with read state
  const leagueIds = [...leagues.keys()];
  const annRes = leagueIds.length
    ? await supabase.from("announcements").select("id, title, body, published_at, scope, league_id, pinned, team_id, event_at, event_location")
        .in("league_id", leagueIds).not("published_at", "is", null).lte("published_at", nowIso)
        .order("pinned", { ascending: false }).order("published_at", { ascending: false }).limit(8)
    : { data: [] };
  const annIds = (annRes.data ?? []).map((a) => a.id);
  const readsRes = annIds.length ? await supabase.from("announcement_reads").select("announcement_id").eq("user_id", user.id).in("announcement_id", annIds) : { data: [] };
  const readSet = new Set((readsRes.data ?? []).map((r) => r.announcement_id));

  // Roles → shortcuts
  const roleLinks: RoleLink[] = [];
  const staffLeagueIds = new Set<string>();
  for (const r of roles.data ?? []) if ((r.role === "league_admin" || r.role === "tournament_organizer") && r.league) staffLeagueIds.add(r.league.id);
  for (const id of orgLeagueIds) staffLeagueIds.add(id);
  for (const id of staffLeagueIds) {
    const l = leagues.get(id);
    if (l) roleLinks.push({ kind: "staff", label: "Organizer console", href: `/manage/${l.slug}`, leagueName: l.name });
  }
  for (const t of captainTeamRows) {
    roleLinks.push({ kind: "captain", label: `Captain · ${t.name}`, href: `/team/${t.id}`, leagueName: t.league?.name ?? leagues.get(t.league_id)?.name ?? "" });
  }
  const officialLeagueIds = new Set<string>([
    ...(roles.data ?? []).filter((r) => r.role === "scorekeeper" || r.role === "referee").map((r) => r.league_id),
    ...(officials.data ?? []).map((o) => o.league_id),
  ]);
  for (const id of officialLeagueIds) {
    const l = leagues.get(id);
    const roleNames = uniq([
      ...(roles.data ?? []).filter((r) => r.league_id === id && (r.role === "scorekeeper" || r.role === "referee")).map((r) => (r.role === "scorekeeper" ? "Scorekeeper" : "Referee")),
      ...(officials.data ?? []).filter((o) => o.league_id === id).map((o) => (o.kind === "scorekeeper" ? "Scorekeeper" : "Official")),
    ]);
    roleLinks.push({ kind: "official", label: roleNames.join(" / ") || "Official", href: "/score", leagueName: l?.name ?? "" });
  }

  return {
    leagues,
    players: myPlayers,
    playerIds,
    clearances: new Map<string, Clearance | null>(clearances),
    captainTeams: captainTeamRows,
    playTeams: teamsRes.data ?? [],
    rosterRows: rosterRes.data ?? [],
    entrants: activeEntrants,
    myEntrantIds,
    competitions,
    upcoming: (upcomingRes.data ?? []) as unknown as MatchListItem[],
    results: (resultsRes.data ?? []) as unknown as MatchListItem[],
    officiating,
    stats,
    standings,
    brackets,
    announcements: (annRes.data ?? []).map((a) => ({ ...a, unread: !readSet.has(a.id) })),
    notifications: notifications.data ?? [],
    unreadNotifications: unreadCount.count ?? 0,
    invitations: invitations.data ?? [],
    roleLinks,
    defaultTz: [...leagues.values()][0]?.timezone ?? DEFAULT_TZ,
  };
}

export type DashboardData = Awaited<ReturnType<typeof loadDashboard>>;
