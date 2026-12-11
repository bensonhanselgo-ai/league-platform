"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireStaff } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import type { Json } from "@/lib/supabase/database.types";
import { friendlyError, type ActionResult } from "@/lib/utils";
import { BUSINESS_MODELS, identitySchema, settingsSchema, VISIBILITIES } from "@/components/manage/league-schema";

async function adminCtx(slug: string) {
  const ctx = await requireStaff(slug);
  return { ...ctx, supabase: await createClient() };
}

function done(slug: string) {
  revalidatePath(`/manage/${slug}`, "layout");
  revalidatePath(`/l/${slug}`, "layout");
  revalidatePath("/leagues");
  revalidatePath("/manage");
}

const NOT_ADMIN = { ok: false as const, error: "Only league admins can change league settings." };

export async function updateIdentity(slug: string, input: unknown): Promise<ActionResult> {
  const parsed = identitySchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Check the form" };
  const { league, access, supabase } = await adminCtx(slug);
  if (!access.isAdmin) return NOT_ADMIN;
  const v = parsed.data;
  const { error } = await supabase
    .from("leagues")
    .update({
      name: v.name.trim(),
      organizer_name: v.organizerName.trim(),
      description: v.description.trim(),
      logo_url: v.logoUrl || null,
      cover_url: v.coverUrl || null,
      primary_color: v.primaryColor,
      secondary_color: v.secondaryColor,
      location: v.location.trim(),
      visibility: v.visibility,
    })
    .eq("id", league.id);
  if (error) return { ok: false, error: friendlyError(error) };
  done(slug);
  return { ok: true, message: "Branding saved" };
}

const classification = z.object({
  categoryKey: z.string().nullable(),
  categoryLabel: z.string().trim().min(2, "Name the category").max(60),
  businessModel: z.enum(BUSINESS_MODELS),
  sponsorshipEnabled: z.boolean(),
  visibility: z.enum(VISIBILITIES),
});

export async function updateClassification(slug: string, input: unknown): Promise<ActionResult> {
  const parsed = classification.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Check the form" };
  const { league, access, supabase } = await adminCtx(slug);
  if (!access.isAdmin) return NOT_ADMIN;
  const v = parsed.data;
  const { error } = await supabase
    .from("leagues")
    .update({ category_key: v.categoryKey || null, category_label: v.categoryLabel, business_model: v.businessModel, sponsorship_enabled: v.sponsorshipEnabled, visibility: v.visibility })
    .eq("id", league.id);
  if (error) return { ok: false, error: friendlyError(error) };
  done(slug);
  return { ok: true, message: "League type saved" };
}

export async function setLeagueStatus(slug: string, status: "draft" | "published" | "archived"): Promise<ActionResult> {
  if (!["draft", "published", "archived"].includes(status)) return { ok: false, error: "Invalid status" };
  const { league, access, supabase } = await adminCtx(slug);
  if (!access.isAdmin) return NOT_ADMIN;
  const { error } = await supabase
    .from("leagues")
    .update({ status, published_at: status === "published" ? (league.published_at ?? new Date().toISOString()) : league.published_at })
    .eq("id", league.id);
  if (error) return { ok: false, error: friendlyError(error) };
  done(slug);
  return { ok: true, message: { draft: "League unpublished (draft)", published: "League published", archived: "League archived" }[status] };
}

export async function updateSettings(slug: string, input: unknown): Promise<ActionResult> {
  const parsed = settingsSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Check the form" };
  const { league, access, supabase } = await adminCtx(slug);
  if (!access.isAdmin) return NOT_ADMIN;
  const settings = { ...((league.settings ?? {}) as Record<string, unknown>), ...parsed.data };
  const { error } = await supabase.from("leagues").update({ settings: settings as NonNullable<Json> }).eq("id", league.id);
  if (error) return { ok: false, error: friendlyError(error) };
  done(slug);
  return { ok: true, message: "Settings saved" };
}

const KINDS = ["open", "invited", "alumni", "graduation_batch", "employee", "student", "member", "age", "gender", "custom"] as const;
const ruleInput = z.object({
  kind: z.enum(KINDS),
  label: z.string().trim().min(2, "Give the rule a label").max(120),
  config: z.record(z.string(), z.union([z.string(), z.number(), z.boolean(), z.null(), z.array(z.union([z.string(), z.number()]))])),
  requiresProof: z.boolean(),
  enabled: z.boolean(),
});

export async function saveEligibilityRule(slug: string, ruleId: string | null, input: unknown): Promise<ActionResult> {
  const parsed = ruleInput.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Check the rule" };
  const { league, supabase } = await adminCtx(slug);
  const v = parsed.data;
  const config = Object.fromEntries(Object.entries(v.config).filter(([, x]) => x !== "" && x !== null)) as NonNullable<Json>;
  const row = { kind: v.kind, label: v.label, config, requires_proof: v.requiresProof, enabled: v.enabled };
  const { error } = ruleId
    ? await supabase.from("eligibility_rules").update(row).eq("id", ruleId).eq("league_id", league.id)
    : await supabase.from("eligibility_rules").insert({ ...row, league_id: league.id, organization_id: league.organization_id });
  if (error) return { ok: false, error: friendlyError(error) };
  done(slug);
  return { ok: true, message: ruleId ? "Rule updated" : "Rule added" };
}

export async function deleteEligibilityRule(slug: string, ruleId: string): Promise<ActionResult> {
  const { league, supabase } = await adminCtx(slug);
  const { error } = await supabase.from("eligibility_rules").delete().eq("id", ruleId).eq("league_id", league.id);
  if (error) return { ok: false, error: friendlyError(error) };
  done(slug);
  return { ok: true, message: "Rule deleted" };
}
