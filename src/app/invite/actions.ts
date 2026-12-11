"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { friendlyError, type ActionResult } from "@/lib/utils";

const tokenSchema = z.string().trim().min(8).max(200);

/**
 * Accepts an invitation addressed to the signed-in user's email (RPC `accept_invitation`
 * verifies the email and links the player identity / grants the role).
 * Returns where to go next: the team console for captains, otherwise the dashboard.
 */
export async function acceptInvitation(token: string): Promise<ActionResult<{ redirectTo: string }>> {
  const parsed = tokenSchema.safeParse(token);
  if (!parsed.success) return { ok: false, error: "Invalid invitation link." };
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: "Sign in to accept this invitation." };
  // Readable (RLS) only when it is addressed to this account's email.
  const { data: inv } = await supabase.from("invitations").select("role, team_id, league_id").eq("token", parsed.data).maybeSingle();
  const { error } = await supabase.rpc("accept_invitation", { p_token: parsed.data });
  if (error) return { ok: false, error: friendlyError(error) };
  revalidatePath("/dashboard");
  const redirectTo = inv?.role === "team_captain" && inv.team_id ? `/team/${inv.team_id}` : "/dashboard";
  return { ok: true, data: { redirectTo }, message: "Invitation accepted" };
}
