"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireStaff } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { friendlyError, type ActionResult } from "@/lib/utils";

const venueInput = z.object({
  name: z.string().trim().min(2, "Name the venue").max(100),
  address: z.string().trim().max(300),
  notes: z.string().trim().max(2000),
});

const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Use HH:MM");
const courtInput = z
  .object({
    venueId: z.uuid(),
    name: z.string().trim().min(1, "Name the court").max(60),
    openTime: time,
    closeTime: time,
    availableDates: z.array(z.iso.date()).max(366),
    sportIds: z.array(z.uuid()).max(20),
  })
  .refine((c) => c.openTime < c.closeTime, { message: "Closing time must be after opening time", path: ["closeTime"] });

function done(slug: string) {
  revalidatePath(`/manage/${slug}/venues`);
  revalidatePath(`/manage/${slug}/schedule`);
  revalidatePath(`/manage/${slug}`);
}

export async function saveVenue(slug: string, venueId: string | null, input: unknown): Promise<ActionResult> {
  const parsed = venueInput.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Check the form" };
  const { league } = await requireStaff(slug);
  const supabase = await createClient();
  const { error } = venueId
    ? await supabase.from("venues").update(parsed.data).eq("id", venueId).eq("league_id", league.id)
    : await supabase.from("venues").insert({ ...parsed.data, league_id: league.id, organization_id: league.organization_id });
  if (error) return { ok: false, error: friendlyError(error) };
  done(slug);
  return { ok: true, message: venueId ? "Venue updated" : "Venue added" };
}

export async function deleteVenue(slug: string, venueId: string): Promise<ActionResult> {
  const { league } = await requireStaff(slug);
  const supabase = await createClient();
  const { error } = await supabase.from("venues").delete().eq("id", venueId).eq("league_id", league.id);
  if (error) return { ok: false, error: friendlyError(error) };
  done(slug);
  return { ok: true, message: "Venue deleted — its matches keep their times but lose the court" };
}

export async function saveCourt(slug: string, courtId: string | null, input: unknown): Promise<ActionResult> {
  const parsed = courtInput.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Check the form" };
  const { league } = await requireStaff(slug);
  const supabase = await createClient();
  const c = parsed.data;
  const { data: venue } = await supabase.from("venues").select("id").eq("id", c.venueId).eq("league_id", league.id).maybeSingle();
  if (!venue) return { ok: false, error: "Venue not found" };
  const row = { venue_id: c.venueId, name: c.name, open_time: c.openTime, close_time: c.closeTime, available_dates: [...new Set(c.availableDates)].sort(), sport_ids: c.sportIds };
  const { error } = courtId
    ? await supabase.from("courts").update(row).eq("id", courtId).eq("league_id", league.id)
    : await supabase.from("courts").insert({ ...row, league_id: league.id, organization_id: league.organization_id });
  if (error) return { ok: false, error: friendlyError(error) };
  done(slug);
  return { ok: true, message: courtId ? "Court updated" : "Court added" };
}

export async function deleteCourt(slug: string, courtId: string): Promise<ActionResult> {
  const { league } = await requireStaff(slug);
  const supabase = await createClient();
  const { error } = await supabase.from("courts").delete().eq("id", courtId).eq("league_id", league.id);
  if (error) return { ok: false, error: friendlyError(error) };
  done(slug);
  return { ok: true, message: "Court deleted" };
}
