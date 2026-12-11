"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { checkbox, formObject, optInt, optText, optUuid, reqText, staffAction, zodError } from "@/components/manage/people/guard";
import { PLACEMENT_LABEL, SPONSOR_TIERS } from "@/components/manage/content/labels";
import { friendlyError, type ActionResult } from "@/lib/utils";

const optUrl = z.preprocess((v) => (typeof v === "string" && v.trim() === "" ? null : typeof v === "string" ? v.trim() : v), z.url("Enter a full URL (https://…)").nullable());

function refresh(slug: string) {
  revalidatePath(`/manage/${slug}/sponsors`);
  revalidatePath(`/l/${slug}`, "layout");
}

export async function enableSponsorship(slug: string): Promise<ActionResult> {
  const g = await staffAction(slug, { admin: true });
  if (!g.ok) return g;
  const { error } = await g.supabase.from("leagues").update({ sponsorship_enabled: true }).eq("id", g.league.id);
  if (error) return { ok: false, error: friendlyError(error) };
  revalidatePath(`/manage/${slug}`, "layout");
  return { ok: true, message: "Sponsorship enabled" };
}

const sponsorSchema = z.object({
  name: reqText(120),
  logo_url: optText(1000),
  website_url: optUrl,
  social_links: z.string().default(""),
  tier: z.enum(SPONSOR_TIERS),
  description: z.string().trim().max(2000).default(""),
  sort_order: optInt,
  active: checkbox,
});

/** "Facebook https://…" per line → [{label,url}] */
function parseLinks(text: string) {
  const out: { label: string; url: string }[] = [];
  for (const line of text.split("\n").map((l) => l.trim()).filter(Boolean)) {
    const m = /^(.*?)\s*(https?:\/\/\S+)$/.exec(line);
    if (!m) throw new Error(`Social link “${line}” needs a URL starting with https://`);
    let label = m[1].replace(/[:\-–]+$/, "").trim();
    if (!label) label = new URL(m[2]).hostname.replace(/^www\./, "");
    out.push({ label, url: m[2] });
  }
  return out.slice(0, 10);
}

export async function saveSponsor(slug: string, id: string | null, fd: FormData): Promise<ActionResult> {
  const g = await staffAction(slug);
  if (!g.ok) return g;
  const parsed = sponsorSchema.safeParse(formObject(fd));
  if (!parsed.success) return zodError(parsed.error);
  let social_links;
  try {
    social_links = parseLinks(parsed.data.social_links);
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
  const row = { ...parsed.data, social_links, sort_order: parsed.data.sort_order ?? 0 };
  const { error } = id
    ? await g.supabase.from("sponsors").update(row).eq("id", id).eq("league_id", g.league.id)
    : await g.supabase.from("sponsors").insert({ ...row, league_id: g.league.id, organization_id: g.league.organization_id });
  if (error) return { ok: false, error: friendlyError(error) };
  refresh(slug);
  return { ok: true, message: id ? "Sponsor saved" : "Sponsor added" };
}

export async function deleteSponsor(slug: string, id: string): Promise<ActionResult> {
  const g = await staffAction(slug);
  if (!g.ok) return g;
  const { error } = await g.supabase.from("sponsors").delete().eq("id", id).eq("league_id", g.league.id);
  if (error) return { ok: false, error: friendlyError(error) };
  refresh(slug);
  return { ok: true, message: "Sponsor deleted" };
}

const placementSchema = z.object({
  sponsor_id: z.uuid("Choose a sponsor"),
  placement: z.enum(Object.keys(PLACEMENT_LABEL) as [keyof typeof PLACEMENT_LABEL, ...(keyof typeof PLACEMENT_LABEL)[]]),
  competition_id: optUuid,
  match_id: optUuid,
  label: optText(120),
});

export async function savePlacement(slug: string, id: string | null, fd: FormData): Promise<ActionResult> {
  const g = await staffAction(slug);
  if (!g.ok) return g;
  const parsed = placementSchema.safeParse(formObject(fd));
  if (!parsed.success) return zodError(parsed.error);
  const d = parsed.data;
  if (d.placement === "competition" && !d.competition_id) return { ok: false, error: "Choose the competition" };
  if (d.placement === "match" && !d.match_id) return { ok: false, error: "Choose the match" };
  const row = {
    sponsor_id: d.sponsor_id,
    placement: d.placement,
    competition_id: d.placement === "competition" || d.placement === "scoreboard" ? d.competition_id : null,
    match_id: d.placement === "match" ? d.match_id : null,
    label: d.label,
  };
  const { error } = id
    ? await g.supabase.from("sponsor_placements").update(row).eq("id", id).eq("league_id", g.league.id)
    : await g.supabase.from("sponsor_placements").insert({ ...row, league_id: g.league.id, organization_id: g.league.organization_id });
  if (error) return { ok: false, error: friendlyError(error) };
  if (d.placement === "match" && d.match_id) {
    // the match page reads matches.sponsor_id
    await g.supabase.from("matches").update({ sponsor_id: d.sponsor_id }).eq("id", d.match_id).eq("league_id", g.league.id);
  }
  refresh(slug);
  return { ok: true, message: "Placement saved" };
}

export async function deletePlacement(slug: string, id: string): Promise<ActionResult> {
  const g = await staffAction(slug);
  if (!g.ok) return g;
  const { data: p } = await g.supabase.from("sponsor_placements").select("placement, match_id, sponsor_id").eq("id", id).maybeSingle();
  const { error } = await g.supabase.from("sponsor_placements").delete().eq("id", id).eq("league_id", g.league.id);
  if (error) return { ok: false, error: friendlyError(error) };
  if (p?.placement === "match" && p.match_id) {
    await g.supabase.from("matches").update({ sponsor_id: null }).eq("id", p.match_id).eq("sponsor_id", p.sponsor_id);
  }
  refresh(slug);
  return { ok: true, message: "Placement removed" };
}

const awardSchema = z.object({
  title: reqText(120),
  description: z.string().trim().max(2000).default(""),
  prize: z.string().trim().max(200).default(""),
  competition_id: optUuid,
  sponsor_id: optUuid,
  sort_order: optInt,
});

export async function saveAward(slug: string, id: string | null, fd: FormData): Promise<ActionResult> {
  const g = await staffAction(slug);
  if (!g.ok) return g;
  const parsed = awardSchema.safeParse(formObject(fd));
  if (!parsed.success) return zodError(parsed.error);
  const row = { ...parsed.data, sort_order: parsed.data.sort_order ?? 0 };
  const { error } = id
    ? await g.supabase.from("awards").update(row).eq("id", id).eq("league_id", g.league.id)
    : await g.supabase.from("awards").insert({ ...row, league_id: g.league.id, organization_id: g.league.organization_id });
  if (error) return { ok: false, error: friendlyError(error) };
  refresh(slug);
  return { ok: true, message: id ? "Award saved" : "Award added" };
}

export async function deleteAward(slug: string, id: string): Promise<ActionResult> {
  const g = await staffAction(slug);
  if (!g.ok) return g;
  const { error } = await g.supabase.from("awards").delete().eq("id", id).eq("league_id", g.league.id);
  if (error) return { ok: false, error: friendlyError(error) };
  refresh(slug);
  return { ok: true, message: "Award deleted" };
}
