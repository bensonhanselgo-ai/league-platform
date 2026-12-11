"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { formObject, optText, staffAction, zodError } from "@/components/manage/people/guard";
import { friendlyError, type ActionResult } from "@/lib/utils";

function refresh(slug: string) {
  revalidatePath(`/manage/${slug}/eligibility`);
  revalidatePath(`/manage/${slug}/players`, "layout");
}

export async function reviewEligibility(slug: string, id: string, status: "approved" | "rejected" | "pending", fd?: FormData): Promise<ActionResult> {
  const g = await staffAction(slug);
  if (!g.ok) return g;
  const parsed = z.object({ review_note: optText(1000) }).safeParse(fd ? formObject(fd) : {});
  if (!parsed.success) return zodError(parsed.error);
  if (status === "rejected" && !parsed.data.review_note) return { ok: false, error: "Add a note explaining why the record was rejected." };
  const reviewed = status !== "pending";
  const patch: { status: typeof status; reviewed_by: string | null; reviewed_at: string | null; review_note?: string } = {
    status,
    reviewed_by: reviewed ? g.access.user!.id : null,
    reviewed_at: reviewed ? new Date().toISOString() : null,
  };
  if (parsed.data.review_note !== null || fd) patch.review_note = parsed.data.review_note ?? "";
  const { error, count } = await g.supabase.from("player_eligibility").update(patch, { count: "exact" }).eq("id", id).eq("league_id", g.league.id);
  if (error) return { ok: false, error: friendlyError(error) };
  if (!count) return { ok: false, error: "Record not found" };
  refresh(slug);
  return { ok: true, message: status === "approved" ? "Approved" : status === "rejected" ? "Rejected" : "Moved back to pending" };
}

export async function bulkApproveEligibility(slug: string, ids: string[]): Promise<ActionResult<{ count: number }>> {
  const g = await staffAction(slug);
  if (!g.ok) return g;
  const parsed = z.array(z.uuid()).min(1, "Select at least one record").max(500).safeParse(ids);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid selection" };
  const { error, count } = await g.supabase
    .from("player_eligibility")
    .update({ status: "approved", reviewed_by: g.access.user!.id, reviewed_at: new Date().toISOString() }, { count: "exact" })
    .in("id", parsed.data)
    .eq("league_id", g.league.id)
    .eq("status", "pending");
  if (error) return { ok: false, error: friendlyError(error) };
  refresh(slug);
  return { ok: true, data: { count: count ?? 0 }, message: `Approved ${count ?? 0} record${count === 1 ? "" : "s"}` };
}

export async function deleteEligibility(slug: string, id: string): Promise<ActionResult> {
  const g = await staffAction(slug);
  if (!g.ok) return g;
  const { error } = await g.supabase.from("player_eligibility").delete().eq("id", id).eq("league_id", g.league.id);
  if (error) return { ok: false, error: friendlyError(error) };
  refresh(slug);
  return { ok: true, message: "Record deleted" };
}
