"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { friendlyError, type ActionResult } from "@/lib/utils";

const idList = z.array(z.uuid()).max(100);

/** Records that the signed-in user has seen these announcements (RLS: own rows only). */
export async function markAnnouncementsRead(ids: string[]): Promise<ActionResult> {
  const parsed = idList.safeParse(ids);
  if (!parsed.success || !parsed.data.length) return { ok: true };
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: "Not signed in" };
  const { error } = await supabase
    .from("announcement_reads")
    .upsert(parsed.data.map((announcement_id) => ({ announcement_id, user_id: user.id })), { onConflict: "announcement_id,user_id", ignoreDuplicates: true });
  if (error) return { ok: false, error: friendlyError(error) };
  return { ok: true };
}

export async function markNotificationRead(id: string): Promise<ActionResult> {
  const parsed = z.uuid().safeParse(id);
  if (!parsed.success) return { ok: false, error: "Invalid notification" };
  const supabase = await createClient();
  const { error } = await supabase.from("notifications").update({ read_at: new Date().toISOString() }).eq("id", parsed.data).is("read_at", null);
  if (error) return { ok: false, error: friendlyError(error) };
  revalidatePath("/dashboard", "layout");
  return { ok: true };
}

export async function markAllNotificationsRead(): Promise<ActionResult> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: "Not signed in" };
  const { error } = await supabase.from("notifications").update({ read_at: new Date().toISOString() }).eq("user_id", user.id).is("read_at", null);
  if (error) return { ok: false, error: friendlyError(error) };
  revalidatePath("/dashboard", "layout");
  return { ok: true, message: "All notifications marked as read" };
}

export async function deleteNotification(id: string): Promise<ActionResult> {
  const parsed = z.uuid().safeParse(id);
  if (!parsed.success) return { ok: false, error: "Invalid notification" };
  const supabase = await createClient();
  const { error } = await supabase.from("notifications").delete().eq("id", parsed.data);
  if (error) return { ok: false, error: friendlyError(error) };
  revalidatePath("/dashboard", "layout");
  return { ok: true };
}
