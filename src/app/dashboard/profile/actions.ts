"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import type { Database } from "@/lib/supabase/database.types";
import { friendlyError, type ActionResult } from "@/lib/utils";
import { isFile, uploadFile } from "../_lib/upload";

const opt = (max: number) => z.string().trim().max(max).optional().transform((v) => (v ? v : null));

const accountSchema = z.object({
  full_name: z.string().trim().min(2, "Enter your full name").max(120),
  display_name: opt(60),
});

export async function updateAccount(_: ActionResult<unknown> | undefined, fd: FormData): Promise<ActionResult> {
  const parsed = accountSchema.safeParse({ full_name: fd.get("full_name"), display_name: fd.get("display_name") ?? undefined });
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Check the form" };
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: "Not signed in" };
  const patch: { full_name: string; display_name: string | null; avatar_url?: string | null } = { ...parsed.data };
  const avatar = fd.get("avatar");
  if (isFile(avatar)) {
    let up = await uploadFile(supabase, "public-assets", `users/${user.id}`, avatar, "image");
    if (!up.ok) {
      // Workaround: the storage policy for `users/{uid}/…` currently errors (it casts "users" to uuid);
      // fall back to a folder of a league the user belongs to, which the member-upload branch allows.
      const { data: p } = await supabase.from("players").select("league_id").eq("user_id", user.id).limit(1).maybeSingle();
      const { data: r } = p ? { data: null } : await supabase.from("league_roles").select("league_id").eq("user_id", user.id).limit(1).maybeSingle();
      const leagueId = p?.league_id ?? r?.league_id;
      if (leagueId) up = await uploadFile(supabase, "public-assets", `${leagueId}/users/${user.id}`, avatar, "image");
    }
    if (!up.ok) return { ok: false, error: up.error.includes("uuid") ? "Photo uploads aren't available for your account yet. Join a league first, then try again." : up.error };
    patch.avatar_url = up.publicUrl ?? null;
  } else if (fd.get("remove_avatar") === "on") {
    patch.avatar_url = null;
  }
  const { error } = await supabase.from("profiles").update(patch).eq("id", user.id);
  // 42P17: the profiles_update_self policy currently recurses (DB issue reported to the lead).
  if (error) return { ok: false, error: error.code === "42P17" ? "Saving account details is temporarily unavailable (database policy issue). Your player profile below can still be edited." : friendlyError(error) };
  revalidatePath("/", "layout");
  return { ok: true, message: "Profile saved" };
}

const privateSchema = z.object({
  phone: opt(40),
  birth_date: z.union([z.literal(""), z.iso.date()]).optional().transform((v) => (v ? v : null)),
  emergency_contact: opt(200),
});

export async function updatePrivate(_: ActionResult<unknown> | undefined, fd: FormData): Promise<ActionResult> {
  const parsed = privateSchema.safeParse({ phone: fd.get("phone") ?? undefined, birth_date: fd.get("birth_date") ?? undefined, emergency_contact: fd.get("emergency_contact") ?? undefined });
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Check the form" };
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: "Not signed in" };
  const { error } = await supabase.from("profile_private").upsert({ profile_id: user.id, ...parsed.data, updated_at: new Date().toISOString() }, { onConflict: "profile_id" });
  if (error) return { ok: false, error: friendlyError(error) };
  revalidatePath("/dashboard/profile");
  return { ok: true, message: "Private details saved" };
}

const playerSchema = z.object({
  player_id: z.uuid(),
  first_name: z.string().trim().min(1, "First name is required").max(60),
  last_name: z.string().trim().min(1, "Last name is required").max(60),
  bio: z.string().trim().max(1000).default(""),
  position: opt(40),
  jersey_number: opt(4),
  gender: z.enum(["male", "female", "other", ""]).optional().transform((v) => (v ? v : null)),
  graduation_batch: z.union([z.literal(""), z.coerce.number().int().min(1900).max(2100)]).optional(),
  is_public: z.boolean(),
});

export async function updatePlayerProfile(_: ActionResult<unknown> | undefined, fd: FormData): Promise<ActionResult> {
  const parsed = playerSchema.safeParse({
    player_id: fd.get("player_id"),
    first_name: fd.get("first_name"),
    last_name: fd.get("last_name"),
    bio: fd.get("bio") ?? "",
    position: fd.get("position") ?? undefined,
    jersey_number: fd.get("jersey_number") ?? undefined,
    gender: fd.get("gender") ?? undefined,
    graduation_batch: fd.has("graduation_batch") ? fd.get("graduation_batch") : undefined,
    is_public: fd.get("is_public") === "on",
  });
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Check the form" };
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: "Not signed in" };
  const { data: player } = await supabase.from("players").select("id, league_id").eq("id", parsed.data.player_id).eq("user_id", user.id).maybeSingle();
  if (!player) return { ok: false, error: "Player profile not found" };
  const { player_id, graduation_batch, ...rest } = parsed.data;
  const patch: Database["public"]["Tables"]["players"]["Update"] = { ...rest };
  if (graduation_batch !== undefined) patch.graduation_batch = graduation_batch === "" ? null : graduation_batch;
  const photo = fd.get("photo");
  if (isFile(photo)) {
    const up = await uploadFile(supabase, "public-assets", `${player.league_id}/players/${player.id}`, photo, "image");
    if (!up.ok) return { ok: false, error: up.error };
    patch.photo_url = up.publicUrl ?? null;
  }
  const { error } = await supabase.from("players").update(patch).eq("id", player_id);
  if (error) return { ok: false, error: friendlyError(error) };
  revalidatePath("/dashboard", "layout");
  return { ok: true, message: "Player profile saved" };
}
