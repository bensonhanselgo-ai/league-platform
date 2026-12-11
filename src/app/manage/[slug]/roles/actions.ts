"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { formObject, optUuid, staffAction, zodError } from "@/components/manage/people/guard";
import { ADMIN_ONLY_ROLES, inviteOrGrant, revokeInvitation } from "@/lib/services/invitations";
import { friendlyError, type ActionResult } from "@/lib/utils";

const ROLES = ["league_admin", "tournament_organizer", "team_captain", "scorekeeper", "referee"] as const;

export async function grantRole(slug: string, fd: FormData): Promise<ActionResult<{ invitePath?: string }>> {
  const g = await staffAction(slug);
  if (!g.ok) return g;
  const parsed = z
    .object({
      target: z.enum(["user", "email"]),
      user_id: optUuid,
      email: z.preprocess((v) => (v === "" ? null : v), z.email("Enter a valid email").nullable()),
      role: z.enum(ROLES),
      scope_sport_id: optUuid,
      scope_team_id: optUuid,
    })
    .safeParse(formObject(fd));
  if (!parsed.success) return zodError(parsed.error);
  const d = parsed.data;
  if (ADMIN_ONLY_ROLES.includes(d.role) && !g.access.isAdmin) return { ok: false, error: "Only league admins can grant admin or organizer roles." };
  if (d.target === "user" && !d.user_id) return { ok: false, error: "Choose a person" };
  if (d.target === "email" && !d.email) return { ok: false, error: "Enter an email address" };
  if (d.role === "team_captain" && !d.scope_team_id) return { ok: false, error: "Choose the team" };
  if (d.scope_sport_id && !g.sports.some((s) => s.id === d.scope_sport_id)) return { ok: false, error: "Unknown sport" };

  const r = await inviteOrGrant(g.supabase, {
    league: g.league,
    userId: d.target === "user" ? d.user_id : null,
    email: d.target === "email" ? d.email : null,
    role: d.role,
    scopeSportId: d.scope_sport_id,
    scopeTeamId: d.scope_team_id,
    setTeamCaptain: d.role === "team_captain",
  });
  if (!r.ok) return r;
  revalidatePath(`/manage/${slug}/roles`);
  if (d.role === "team_captain") revalidatePath(`/manage/${slug}/teams`, "layout");
  if (r.data.mode === "granted") return { ok: true, message: r.data.alreadyHad ? "They already have this role" : "Role granted" };
  return {
    ok: true,
    data: { invitePath: r.data.path },
    message:
      (r.data.reused ? "An invitation for this email already exists — link below" : "No account with that email yet — invitation created") +
      (d.scope_sport_id ? ". Note: the sport scope applies only after you re-grant it once they accept." : ""),
  };
}

export async function revokeRole(slug: string, roleId: string): Promise<ActionResult> {
  const g = await staffAction(slug);
  if (!g.ok) return g;
  const { data: row } = await g.supabase.from("league_roles").select("user_id, role, scope_team_id").eq("id", roleId).eq("league_id", g.league.id).maybeSingle();
  if (!row) return { ok: false, error: "Role not found" };
  if (ADMIN_ONLY_ROLES.includes(row.role) && !g.access.isAdmin) return { ok: false, error: "Only league admins can revoke admin or organizer roles." };
  if (row.role === "league_admin" && row.user_id === g.access.user!.id) {
    const { count } = await g.supabase.from("league_roles").select("id", { count: "exact", head: true }).eq("league_id", g.league.id).eq("role", "league_admin");
    if ((count ?? 0) <= 1 && !g.access.isOrgAdmin && !g.access.isSuperAdmin) return { ok: false, error: "You are the only league admin. Grant another admin before removing yourself." };
  }
  const { error, count } = await g.supabase.from("league_roles").delete({ count: "exact" }).eq("id", roleId);
  if (error) return { ok: false, error: friendlyError(error) };
  if (!count) return { ok: false, error: "You don't have permission to do that." };
  if (row.role === "team_captain" && row.scope_team_id) {
    await g.supabase.from("teams").update({ captain_user_id: null }).eq("id", row.scope_team_id).eq("captain_user_id", row.user_id);
    revalidatePath(`/manage/${slug}/teams`, "layout");
  }
  revalidatePath(`/manage/${slug}/roles`);
  return { ok: true, message: "Role revoked" };
}

export async function cancelInvitation(slug: string, invitationId: string): Promise<ActionResult> {
  const g = await staffAction(slug);
  if (!g.ok) return g;
  const { data: inv } = await g.supabase.from("invitations").select("role").eq("id", invitationId).maybeSingle();
  if (inv && ADMIN_ONLY_ROLES.includes(inv.role) && !g.access.isAdmin) return { ok: false, error: "Only league admins can revoke admin or organizer invitations." };
  const r = await revokeInvitation(g.supabase, g.league.id, invitationId);
  if (!r.ok) return r;
  revalidatePath(`/manage/${slug}/roles`);
  return { ok: true, message: "Invitation revoked" };
}
