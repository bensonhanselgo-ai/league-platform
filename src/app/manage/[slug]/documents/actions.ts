"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { checkbox, formObject, optText, optUuid, reqText, staffAction, zodError } from "@/components/manage/people/guard";
import { friendlyError, type ActionResult } from "@/lib/utils";

const KINDS = ["waiver", "consent", "code_of_conduct", "participation", "custom"] as const;

const docSchema = z.object({
  kind: z.enum(KINDS),
  title: reqText(160),
  body: z.string().trim().min(20, "The document text is too short").max(100_000),
  required: checkbox,
  applies_to_competition_id: optUuid,
  file_path: optText(500),
});

function refresh(slug: string, id?: string) {
  revalidatePath(`/manage/${slug}/documents`);
  if (id) revalidatePath(`/manage/${slug}/documents/${id}`);
  revalidatePath(`/manage/${slug}/players`, "layout");
}

/** Create or edit a document through RPC `upsert_document` (a changed body creates a new version that must be re-signed). */
export async function saveDocument(slug: string, templateId: string | null, fd: FormData): Promise<ActionResult<{ id: string; newVersion: boolean }>> {
  const g = await staffAction(slug);
  if (!g.ok) return g;
  const parsed = docSchema.safeParse(formObject(fd));
  if (!parsed.success) return zodError(parsed.error);
  const d = parsed.data;
  let before: number | null = null;
  if (templateId) {
    const { data } = await g.supabase.from("document_templates").select("current_version").eq("id", templateId).eq("league_id", g.league.id).maybeSingle();
    if (!data) return { ok: false, error: "Document not found" };
    before = data.current_version;
  }
  const { data: id, error } = await g.supabase.rpc("upsert_document", {
    p_league: g.league.id,
    p_template: templateId as string, // null creates a new template
    p_kind: d.kind,
    p_title: d.title,
    p_body: d.body,
    p_required: d.required,
  });
  if (error || !id) return { ok: false, error: friendlyError(error) };
  // fields the RPC does not manage
  const { data: t, error: te } = await g.supabase
    .from("document_templates")
    .update({ kind: d.kind, applies_to_competition_id: d.applies_to_competition_id })
    .eq("id", id)
    .select("current_version")
    .single();
  if (te) return { ok: false, error: friendlyError(te) };
  const newVersion = before !== null && t.current_version !== before;
  if (d.file_path !== undefined) {
    const { error: fe } = await g.supabase.from("document_versions").update({ file_path: d.file_path }).eq("template_id", id).eq("version", t.current_version);
    if (fe) return { ok: false, error: friendlyError(fe) };
  }
  refresh(slug, id);
  return {
    ok: true,
    data: { id, newVersion },
    message: !templateId ? "Document created" : newVersion ? `Saved as version ${t.current_version} — players must re-sign` : "Document saved",
  };
}

export async function setDocumentActive(slug: string, templateId: string, active: boolean): Promise<ActionResult> {
  const g = await staffAction(slug);
  if (!g.ok) return g;
  const { error } = await g.supabase.from("document_templates").update({ active }).eq("id", templateId).eq("league_id", g.league.id);
  if (error) return { ok: false, error: friendlyError(error) };
  refresh(slug, templateId);
  return { ok: true, message: active ? "Document reactivated" : "Document deactivated" };
}

export async function setDocumentRequired(slug: string, templateId: string, required: boolean): Promise<ActionResult> {
  const g = await staffAction(slug);
  if (!g.ok) return g;
  const { error } = await g.supabase.from("document_templates").update({ required }).eq("id", templateId).eq("league_id", g.league.id);
  if (error) return { ok: false, error: friendlyError(error) };
  refresh(slug, templateId);
  return { ok: true, message: required ? "Marked as required" : "Marked as optional" };
}

export type SignatureRecord = {
  id: string;
  signer_name: string;
  signer_account: string | null;
  player_name: string | null;
  template_title: string;
  version: number;
  current_version: number;
  signature_method: string;
  signature_data: string;
  consent_text: string;
  consents: Record<string, unknown>;
  content_hash: string;
  version_hash: string | null;
  ip_address: string | null;
  user_agent: string | null;
  signed_at: string;
  revoked_at: string | null;
};

/** Full signature record including the image — staff only (RLS: signatures_read). */
export async function getSignature(slug: string, signatureId: string): Promise<ActionResult<SignatureRecord>> {
  const g = await staffAction(slug);
  if (!g.ok) return g;
  const { data: s, error } = await g.supabase
    .from("document_signatures")
    .select("*, document_versions(version, content_hash), document_templates(title, current_version), players(display_name)")
    .eq("id", signatureId)
    .eq("league_id", g.league.id)
    .maybeSingle();
  if (error) return { ok: false, error: friendlyError(error) };
  if (!s) return { ok: false, error: "Signature not found" };
  const { data: prof } = await g.supabase.from("profiles").select("full_name, display_name").eq("id", s.signer_user_id).maybeSingle();
  const v = s.document_versions as { version: number; content_hash: string } | null;
  const t = s.document_templates as { title: string; current_version: number } | null;
  return {
    ok: true,
    data: {
      id: s.id,
      signer_name: s.signer_name,
      signer_account: prof ? prof.display_name || prof.full_name : null,
      player_name: (s.players as { display_name: string | null } | null)?.display_name ?? null,
      template_title: t?.title ?? "Document",
      version: v?.version ?? 0,
      current_version: t?.current_version ?? 0,
      signature_method: s.signature_method,
      signature_data: s.signature_data,
      consent_text: s.consent_text,
      consents: (s.consents ?? {}) as Record<string, unknown>,
      content_hash: s.content_hash,
      version_hash: v?.content_hash ?? null,
      ip_address: (s.ip_address as string | null) ?? null,
      user_agent: s.user_agent,
      signed_at: s.signed_at,
      revoked_at: s.revoked_at,
    },
  };
}

export async function revokeSignature(slug: string, signatureId: string): Promise<ActionResult> {
  const g = await staffAction(slug);
  if (!g.ok) return g;
  const { error } = await g.supabase.from("document_signatures").update({ revoked_at: new Date().toISOString() }).eq("id", signatureId).eq("league_id", g.league.id);
  if (error) return { ok: false, error: friendlyError(error) };
  refresh(slug);
  return { ok: true, message: "Signature revoked — the player must sign again" };
}

export async function templateFileUrl(slug: string, path: string): Promise<ActionResult<{ url: string }>> {
  const g = await staffAction(slug);
  if (!g.ok) return g;
  if (!path.startsWith(`${g.league.id}/`)) return { ok: false, error: "File not found" };
  const { data, error } = await g.supabase.storage.from("private-documents").createSignedUrl(path, 600);
  if (error || !data) return { ok: false, error: error?.message ?? "File not found" };
  return { ok: true, data: { url: data.signedUrl } };
}
