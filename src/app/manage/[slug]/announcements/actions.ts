"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { checkbox, formObject, optText, optUuid, reqText, staffAction, zodError } from "@/components/manage/people/guard";
import { friendlyError, localInputToIso, tzOffsetMinutes, type ActionResult } from "@/lib/utils";

const SCOPES = ["league", "sport", "competition", "division", "team", "captains"] as const;

const schema = z.object({
  title: reqText(160),
  body: z.string().max(20_000).default(""),
  image_url: optText(1000),
  attachments: z.preprocess(
    (v) => { try { return JSON.parse(typeof v === "string" && v ? v : "[]"); } catch { return []; } },
    z.array(z.object({ name: z.string().max(200), url: z.url() })).max(20),
  ),
  event_at: optText(40),
  event_location: optText(200),
  scope: z.enum(SCOPES),
  sport_id: optUuid,
  competition_id: optUuid,
  division_id: optUuid,
  team_id: optUuid,
  is_public: checkbox,
  pinned: checkbox,
  sponsor_id: optUuid,
  intent: z.enum(["draft", "publish", "save"]).default("save"),
});

export async function saveAnnouncement(slug: string, id: string | null, fd: FormData): Promise<ActionResult<{ id: string }>> {
  const g = await staffAction(slug);
  if (!g.ok) return g;
  const parsed = schema.safeParse(formObject(fd));
  if (!parsed.success) return zodError(parsed.error);
  const d = parsed.data;
  const need: Record<string, string | null> = { sport: d.sport_id, competition: d.competition_id, division: d.division_id, team: d.team_id };
  if (d.scope in need && !need[d.scope]) return { ok: false, error: `Choose the ${d.scope} this announcement is for.` };
  const row = {
    title: d.title,
    body: d.body.trim(),
    image_url: d.image_url,
    attachments: d.attachments,
    event_at: d.event_at ? localInputToIso(d.event_at, tzOffsetMinutes(g.league.timezone, new Date(d.event_at + ":00Z"))) : null,
    event_location: d.event_location,
    scope: d.scope,
    sport_id: d.scope === "sport" ? d.sport_id : null,
    competition_id: d.scope === "competition" || d.scope === "division" ? d.competition_id : null,
    division_id: d.scope === "division" ? d.division_id : null,
    team_id: d.scope === "team" ? d.team_id : null,
    // team and captains announcements are never public (RLS only shows them to members anyway)
    is_public: d.scope === "team" || d.scope === "captains" ? false : d.is_public,
    pinned: d.pinned,
    sponsor_id: g.league.sponsorship_enabled ? d.sponsor_id : null,
  };
  let annId = id;
  if (id) {
    const patch = d.intent === "publish" ? { ...row, published_at: new Date().toISOString() } : d.intent === "draft" ? { ...row, published_at: null } : row;
    const { error } = await g.supabase.from("announcements").update(patch).eq("id", id).eq("league_id", g.league.id);
    if (error) return { ok: false, error: friendlyError(error) };
  } else {
    const { data, error } = await g.supabase
      .from("announcements")
      .insert({ ...row, league_id: g.league.id, organization_id: g.league.organization_id, created_by: g.access.user!.id, published_at: d.intent === "publish" ? new Date().toISOString() : null })
      .select("id")
      .single();
    if (error) return { ok: false, error: friendlyError(error) };
    annId = data.id;
  }
  revalidatePath(`/manage/${slug}/announcements`);
  revalidatePath(`/l/${slug}`, "layout");
  return { ok: true, data: { id: annId! }, message: d.intent === "publish" ? "Published — members are being notified" : d.intent === "draft" ? "Saved as draft" : "Saved" };
}

export async function setPublished(slug: string, id: string, publish: boolean): Promise<ActionResult> {
  const g = await staffAction(slug);
  if (!g.ok) return g;
  const { error } = await g.supabase.from("announcements").update({ published_at: publish ? new Date().toISOString() : null }).eq("id", id).eq("league_id", g.league.id);
  if (error) return { ok: false, error: friendlyError(error) };
  revalidatePath(`/manage/${slug}/announcements`);
  revalidatePath(`/l/${slug}`, "layout");
  return { ok: true, message: publish ? "Published — members are being notified" : "Unpublished (back to draft)" };
}

export async function setPinned(slug: string, id: string, pinned: boolean): Promise<ActionResult> {
  const g = await staffAction(slug);
  if (!g.ok) return g;
  const { error } = await g.supabase.from("announcements").update({ pinned }).eq("id", id).eq("league_id", g.league.id);
  if (error) return { ok: false, error: friendlyError(error) };
  revalidatePath(`/manage/${slug}/announcements`);
  return { ok: true, message: pinned ? "Pinned" : "Unpinned" };
}

export async function deleteAnnouncement(slug: string, id: string): Promise<ActionResult> {
  const g = await staffAction(slug);
  if (!g.ok) return g;
  const { error } = await g.supabase.from("announcements").delete().eq("id", id).eq("league_id", g.league.id);
  if (error) return { ok: false, error: friendlyError(error) };
  revalidatePath(`/manage/${slug}/announcements`);
  return { ok: true, message: "Announcement deleted" };
}
