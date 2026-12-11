"use server";
import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { friendlyError, type ActionResult } from "@/lib/utils";
import type { SignInput } from "@/components/signature/sign-form";

const schema = z.object({
  templateId: z.uuid(),
  playerId: z.uuid(),
  method: z.enum(["drawn", "typed"]),
  signature: z.string().min(2).max(500_000),
  signerName: z.string().trim().min(2, "Enter your full name").max(160),
  consents: z.object({ read: z.literal(true), agree: z.literal(true), privacy: z.literal(true), electronic: z.literal(true) }),
});

function clientIp(h: Headers) {
  const raw = h.get("x-forwarded-for")?.split(",")[0]?.trim() || h.get("x-real-ip")?.trim() || "";
  // inet only accepts a bare address
  const v = raw.replace(/^\[|\]$/g, "").replace(/^::ffff:/, "");
  return /^[0-9a-f:.]+$/i.test(v) && (v.includes(".") || v.includes(":")) ? v : null;
}

/** Signs the current version of a document for the user's own player identity (RPC `sign_document`). */
export async function signDocument(input: SignInput): Promise<ActionResult<{ id: string }>> {
  const parsed = schema.safeParse(input);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return { ok: false, error: issue?.path[0] === "consents" ? "Please accept all four acknowledgements." : issue?.message ?? "Check the form" };
  }
  const v = parsed.data;
  if (v.method === "drawn" && !v.signature.startsWith("data:image/png;base64,")) return { ok: false, error: "Draw your signature again." };
  const h = await headers();
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("sign_document", {
    p_template: v.templateId,
    p_player: v.playerId,
    p_method: v.method,
    p_signature: v.signature,
    p_signer_name: v.signerName,
    p_consents: { ...v.consents, acknowledged_at: new Date().toISOString() },
    p_ip: clientIp(h) ?? undefined,
    p_user_agent: h.get("user-agent")?.slice(0, 500) ?? undefined,
  });
  if (error) return { ok: false, error: friendlyError(error) };
  revalidatePath("/dashboard", "layout");
  return { ok: true, data: { id: data } };
}
