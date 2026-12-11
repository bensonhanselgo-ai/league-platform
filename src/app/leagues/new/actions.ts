"use server";
import { revalidatePath } from "next/cache";
import { getUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import type { Json } from "@/lib/supabase/database.types";
import { friendlyError, tzOffsetMinutes, type ActionResult } from "@/lib/utils";
import { buildCreateLeaguePayload, structureSchema, wizardSchema } from "@/components/manage/league-schema";

/**
 * Creates the league atomically through RPC `create_league`, then queues staff invitations
 * (invitations need the league to exist; the staff policy allows the creator to insert them).
 */
export async function createLeagueAction(input: unknown, publish: boolean): Promise<ActionResult<{ slug: string; invitesFailed: number }>> {
  const user = await getUser();
  if (!user) return { ok: false, error: "Please sign in again to create the league." };

  const parsed = wizardSchema.safeParse(input);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return { ok: false, error: `${issue.path.join(" › ")}: ${issue.message}` };
  }
  const structure = structureSchema.safeParse({ sports: parsed.data.sports, venues: parsed.data.venues });
  if (!structure.success) return { ok: false, error: structure.error.issues[0]?.message ?? "Check the tournament structure." };

  const supabase = await createClient();
  const payload = buildCreateLeaguePayload(parsed.data, publish, tzOffsetMinutes("Asia/Manila"));
  const { data: leagueId, error } = await supabase.rpc("create_league", { p: payload as unknown as Json });
  if (error || !leagueId) return { ok: false, error: friendlyError(error) };

  const { data: league, error: lErr } = await supabase.from("leagues").select("slug, organization_id").eq("id", leagueId).single();
  if (lErr || !league) return { ok: false, error: friendlyError(lErr) };

  let invitesFailed = 0;
  const invites = parsed.data.admin.invites.filter((i) => i.email.toLowerCase() !== user.email.toLowerCase());
  if (invites.length) {
    const { error: invErr } = await supabase.from("invitations").insert(
      invites.map((i) => ({ organization_id: league.organization_id, league_id: leagueId, email: i.email.toLowerCase(), role: i.role, invited_by: user.id })),
    );
    if (invErr) invitesFailed = invites.length;
  }

  revalidatePath("/manage");
  revalidatePath("/leagues");
  return { ok: true, data: { slug: league.slug, invitesFailed } };
}
