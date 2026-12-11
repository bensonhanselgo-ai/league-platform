import "server-only";
import { cache } from "react";
import { notFound, redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import type { Database } from "@/lib/supabase/database.types";

export type LeagueRole = Database["public"]["Enums"]["league_role"];
export type League = Database["public"]["Tables"]["leagues"]["Row"];
export type LeagueSettings = {
  requireWaiverBeforePlay?: boolean;
  captainsCanCreateTeams?: boolean;
  publicShowsRosters?: boolean;
  publicShowsPlayerStats?: boolean;
  scorekeepersCanFinalize?: boolean;
  allowSelfRegistration?: boolean;
};

export const getUser = cache(async () => {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;
  const { data: profile } = await supabase.from("profiles").select("*").eq("id", user.id).maybeSingle();
  return { id: user.id, email: user.email ?? "", profile };
});

export async function requireUser(next?: string) {
  const user = await getUser();
  if (!user) redirect(`/login${next ? `?next=${encodeURIComponent(next)}` : ""}`);
  return user;
}

export type RoleGrant = { role: LeagueRole; scope_sport_id: string | null; scope_team_id: string | null };

export type LeagueAccess = {
  user: Awaited<ReturnType<typeof getUser>>;
  roles: RoleGrant[];
  isSuperAdmin: boolean;
  isOrgAdmin: boolean;
  isAdmin: boolean; // league admin (or org/super admin)
  isStaff: boolean; // admin or tournament organizer
  isCaptain: boolean;
  captainTeamIds: string[];
  isScorekeeper: boolean;
  isReferee: boolean;
  isOfficial: boolean;
  playerIds: string[];
  isMember: boolean;
  /** staff scoped to a sport (organizer with scope_sport_id) */
  staffSportIds: string[] | "all";
};

/**
 * Loads a league by slug together with the current user's permissions in it.
 * Visibility is enforced by RLS: a private/draft league the user may not see is a 404.
 */
export const getLeagueContext = cache(async (slug: string) => {
  const supabase = await createClient();
  const { data: league } = await supabase.from("leagues").select("*").eq("slug", slug).maybeSingle();
  if (!league) notFound();
  const user = await getUser();
  const access = await loadAccess(league, user);
  const { data: sports } = await supabase.from("sports").select("*").eq("league_id", league.id).order("sort_order");
  return { league, settings: (league.settings ?? {}) as LeagueSettings, access, sports: sports ?? [] };
});

async function loadAccess(league: League, user: Awaited<ReturnType<typeof getUser>>): Promise<LeagueAccess> {
  const empty: LeagueAccess = {
    user, roles: [], isSuperAdmin: false, isOrgAdmin: false, isAdmin: false, isStaff: false, isCaptain: false,
    captainTeamIds: [], isScorekeeper: false, isReferee: false, isOfficial: false, playerIds: [], isMember: false, staffSportIds: [],
  };
  if (!user) return empty;
  const supabase = await createClient();
  const [{ data: roles }, { data: orgMember }, { data: players }, { data: captainTeams }, { data: officials }] = await Promise.all([
    supabase.from("league_roles").select("role, scope_sport_id, scope_team_id").eq("league_id", league.id).eq("user_id", user.id),
    supabase.from("organization_members").select("role").eq("organization_id", league.organization_id).eq("user_id", user.id).maybeSingle(),
    supabase.from("players").select("id").eq("league_id", league.id).eq("user_id", user.id),
    supabase.from("teams").select("id").eq("league_id", league.id).eq("captain_user_id", user.id),
    supabase.from("officials").select("id").eq("league_id", league.id).eq("user_id", user.id),
  ]);
  const r = (roles ?? []) as RoleGrant[];
  const isSuperAdmin = !!user.profile?.is_super_admin;
  const isOrgAdmin = !!orgMember && ["owner", "admin"].includes(orgMember.role);
  const isAdmin = isSuperAdmin || isOrgAdmin || r.some((x) => x.role === "league_admin");
  const organizerGrants = r.filter((x) => x.role === "tournament_organizer");
  const isStaff = isAdmin || organizerGrants.length > 0;
  const staffSportIds: string[] | "all" = isAdmin || organizerGrants.some((g) => !g.scope_sport_id)
    ? "all"
    : organizerGrants.map((g) => g.scope_sport_id!).filter(Boolean);
  const captainTeamIds = Array.from(new Set([...(captainTeams ?? []).map((t) => t.id), ...r.filter((x) => x.role === "team_captain" && x.scope_team_id).map((x) => x.scope_team_id!)]));
  return {
    user,
    roles: r,
    isSuperAdmin,
    isOrgAdmin,
    isAdmin,
    isStaff,
    isCaptain: captainTeamIds.length > 0 || r.some((x) => x.role === "team_captain"),
    captainTeamIds,
    isScorekeeper: r.some((x) => x.role === "scorekeeper"),
    isReferee: r.some((x) => x.role === "referee"),
    isOfficial: (officials ?? []).length > 0,
    playerIds: (players ?? []).map((p) => p.id),
    isMember: isStaff || r.length > 0 || (players ?? []).length > 0,
    staffSportIds,
  };
}

export function canManageSport(access: LeagueAccess, sportId: string) {
  return access.staffSportIds === "all" || access.staffSportIds.includes(sportId);
}

export async function requireStaff(slug: string) {
  const ctx = await getLeagueContext(slug);
  if (!ctx.access.user) redirect(`/login?next=/manage/${slug}`);
  if (!ctx.access.isStaff) redirect(`/l/${slug}`);
  return ctx;
}

export const ROLE_LABELS: Record<LeagueRole, string> = {
  league_admin: "League admin",
  tournament_organizer: "Tournament organizer",
  team_captain: "Team captain",
  scorekeeper: "Scorekeeper",
  referee: "Referee / official",
  player: "Player",
};
