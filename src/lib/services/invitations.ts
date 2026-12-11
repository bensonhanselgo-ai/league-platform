import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import { createAdminClient } from "@/lib/supabase/admin";
import { friendlyError } from "@/lib/utils";

/**
 * Invitations & role grants.
 *
 * Every write goes through the caller's user-bound client so RLS decides. The service-role client is
 * used for exactly one thing — resolving an email address to an existing auth user — and only after
 * the caller has been verified as league staff through the user client (CONVENTIONS rule 1).
 */
type Supa = SupabaseClient<Database>;
type LeagueRole = Database["public"]["Enums"]["league_role"];
type Result<T> = { ok: true; data: T } | { ok: false; error: string };

export const ADMIN_ONLY_ROLES: LeagueRole[] = ["league_admin", "tournament_organizer"];

export function invitePath(token: string) {
  return `/invite/${token}`;
}

async function assertStaff(supabase: Supa, leagueId: string, needAdmin: boolean): Promise<Result<{ userId: string }>> {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: "Please sign in again." };
  const { data: staff } = await supabase.rpc("is_league_staff", { p_league: leagueId });
  if (!staff) return { ok: false, error: "Only league staff can invite people." };
  if (needAdmin) {
    const { data: admin } = await supabase.rpc("is_league_admin", { p_league: leagueId });
    if (!admin) return { ok: false, error: "Only league admins can grant admin or organizer roles." };
  }
  return { ok: true, data: { userId: user.id } };
}

/**
 * Resolves an email to an existing auth user id (service role). Uses the profile_private email as a
 * fast candidate and confirms it against auth.users (profile_private is user-editable, so it is never
 * trusted on its own), then falls back to paging through auth users.
 * Callers MUST have verified staff permissions first — this function is not exported for that reason.
 */
async function findAuthUserIdByEmail(email: string): Promise<string | null> {
  const admin = createAdminClient();
  const target = email.trim().toLowerCase();
  const { data: candidates } = await admin.from("profile_private").select("profile_id").ilike("email", target.replace(/[%_\\]/g, "\\$&")).limit(5);
  for (const c of candidates ?? []) {
    const { data } = await admin.auth.admin.getUserById(c.profile_id);
    if (data.user?.email?.toLowerCase() === target) return data.user.id;
  }
  for (let page = 1; page <= 20; page++) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 1000 });
    if (error || !data) break;
    const hit = data.users.find((u) => u.email?.toLowerCase() === target);
    if (hit) return hit.id;
    if (data.users.length < 1000) break;
  }
  return null;
}

export type GrantInput = {
  league: { id: string; organization_id: string };
  email?: string | null;
  userId?: string | null; // grant to a known account (e.g. a player's linked account) without email lookup
  role: LeagueRole;
  scopeSportId?: string | null;
  scopeTeamId?: string | null;
  /** For team captains: also set teams.captain_user_id when granting directly. */
  setTeamCaptain?: boolean;
};

export type GrantOutcome =
  | { mode: "granted"; userId: string; alreadyHad: boolean }
  | { mode: "invited"; token: string; path: string; reused: boolean };

/** Grants a role directly when the email belongs to an existing account; otherwise creates an invitation. */
export async function inviteOrGrant(supabase: Supa, input: GrantInput): Promise<Result<GrantOutcome>> {
  const role = input.role;
  const check = await assertStaff(supabase, input.league.id, ADMIN_ONLY_ROLES.includes(role));
  if (!check.ok) return check;
  if (role === "team_captain" && !input.scopeTeamId) return { ok: false, error: "Choose the team this captain manages." };
  if (role === "player") return { ok: false, error: "Player access is granted by linking a player profile (invite to claim)." };

  const email = input.email?.trim().toLowerCase() || null;
  let userId = input.userId ?? null;
  if (!userId && email) userId = await findAuthUserIdByEmail(email);
  if (!userId && !email) return { ok: false, error: "Enter an email address." };

  if (userId) {
    const scopeSport = ["tournament_organizer", "scorekeeper", "referee"].includes(role) ? input.scopeSportId ?? null : null;
    const scopeTeam = role === "team_captain" ? input.scopeTeamId ?? null : null;
    let q = supabase.from("league_roles").select("id").eq("league_id", input.league.id).eq("user_id", userId).eq("role", role);
    q = scopeSport ? q.eq("scope_sport_id", scopeSport) : q.is("scope_sport_id", null);
    q = scopeTeam ? q.eq("scope_team_id", scopeTeam) : q.is("scope_team_id", null);
    const { data: existing } = await q.maybeSingle();
    if (!existing) {
      const { error } = await supabase.from("league_roles").insert({
        organization_id: input.league.organization_id,
        league_id: input.league.id,
        user_id: userId,
        role,
        scope_sport_id: scopeSport,
        scope_team_id: scopeTeam,
        granted_by: check.data.userId,
      });
      if (error) return { ok: false, error: friendlyError(error) };
    }
    if (role === "team_captain" && scopeTeam && input.setTeamCaptain) {
      const { error } = await supabase.from("teams").update({ captain_user_id: userId }).eq("id", scopeTeam);
      if (error) return { ok: false, error: friendlyError(error) };
    }
    return { ok: true, data: { mode: "granted", userId, alreadyHad: !!existing } };
  }

  // No account yet → invitation (accept_invitation grants the role and, for captains, the team).
  return createInvitation(supabase, {
    league: input.league,
    email: email!,
    role,
    teamId: role === "team_captain" ? input.scopeTeamId ?? null : null,
    playerId: null,
    invitedBy: check.data.userId,
  });
}

async function createInvitation(
  supabase: Supa,
  args: { league: { id: string; organization_id: string }; email: string; role: LeagueRole; teamId: string | null; playerId: string | null; invitedBy: string },
): Promise<Result<GrantOutcome>> {
  let q = supabase
    .from("invitations")
    .select("token")
    .eq("league_id", args.league.id)
    .eq("email", args.email)
    .eq("role", args.role)
    .is("accepted_at", null);
  q = args.teamId ? q.eq("team_id", args.teamId) : q.is("team_id", null);
  q = args.playerId ? q.eq("player_id", args.playerId) : q.is("player_id", null);
  const { data: existing } = await q.limit(1).maybeSingle();
  if (existing) return { ok: true, data: { mode: "invited", token: existing.token, path: invitePath(existing.token), reused: true } };
  const { data, error } = await supabase
    .from("invitations")
    .insert({
      organization_id: args.league.organization_id,
      league_id: args.league.id,
      email: args.email,
      role: args.role,
      team_id: args.teamId,
      player_id: args.playerId,
      invited_by: args.invitedBy,
    })
    .select("token")
    .single();
  if (error || !data) return { ok: false, error: friendlyError(error) };
  return { ok: true, data: { mode: "invited", token: data.token, path: invitePath(data.token), reused: false } };
}

/** "Invite to claim account": invitation tied to an existing (unlinked) player profile. */
export async function invitePlayerToClaim(
  supabase: Supa,
  args: { league: { id: string; organization_id: string }; playerId: string; email: string },
): Promise<Result<{ token: string; path: string; reused: boolean }>> {
  const check = await assertStaff(supabase, args.league.id, false);
  if (!check.ok) return check;
  const { data: player } = await supabase.from("players").select("id, user_id, league_id").eq("id", args.playerId).maybeSingle();
  if (!player || player.league_id !== args.league.id) return { ok: false, error: "Player not found." };
  if (player.user_id) return { ok: false, error: "This player is already linked to an account." };
  const r = await createInvitation(supabase, {
    league: args.league,
    email: args.email.trim().toLowerCase(),
    role: "player",
    teamId: null,
    playerId: args.playerId,
    invitedBy: check.data.userId,
  });
  if (!r.ok) return r;
  if (r.data.mode !== "invited") return { ok: false, error: "Unexpected result" };
  return { ok: true, data: { token: r.data.token, path: r.data.path, reused: r.data.reused } };
}

export async function revokeInvitation(supabase: Supa, leagueId: string, invitationId: string): Promise<Result<null>> {
  const { error, count } = await supabase
    .from("invitations")
    .delete({ count: "exact" })
    .eq("id", invitationId)
    .eq("league_id", leagueId)
    .is("accepted_at", null);
  if (error) return { ok: false, error: friendlyError(error) };
  if (!count) return { ok: false, error: "Invitation not found or already accepted." };
  return { ok: true, data: null };
}
