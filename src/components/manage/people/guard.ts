import "server-only";
import { z } from "zod";
import { getLeagueContext } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

/**
 * Server-action guard for the organizer console. The real enforcement is RLS (every query uses the
 * user-bound client); this only produces a friendly error early.
 */
export async function staffAction(slug: string, opts: { admin?: boolean } = {}) {
  const ctx = await getLeagueContext(slug);
  if (!ctx.access.user) return { ok: false as const, error: "Please sign in again." };
  if (!ctx.access.isStaff) return { ok: false as const, error: "Only league staff can do that." };
  if (opts.admin && !ctx.access.isAdmin) return { ok: false as const, error: "Only league admins can do that." };
  const supabase = await createClient();
  return { ok: true as const, ...ctx, supabase };
}

/** FormData → plain object (repeated keys become arrays only for the given names). */
export function formObject(fd: FormData, arrays: string[] = []) {
  const o: Record<string, unknown> = {};
  for (const [k, v] of fd.entries()) {
    if (typeof v !== "string") continue;
    if (arrays.includes(k)) {
      const arr = (o[k] as string[] | undefined) ?? [];
      arr.push(v);
      o[k] = arr;
    } else o[k] = v;
  }
  for (const k of arrays) o[k] ??= [];
  return o;
}

/** "" → null, trims strings. */
export const optText = (max = 500) =>
  z.preprocess((v) => (typeof v === "string" ? (v.trim() === "" ? null : v.trim()) : v ?? null), z.string().max(max).nullable());
export const optUuid = z.preprocess((v) => (v === "" || v === undefined ? null : v), z.uuid().nullable());
export const optInt = z.preprocess((v) => (v === "" || v === undefined || v === null ? null : Number(v)), z.number().int().nullable());
export const checkbox = z.preprocess((v) => v === "on" || v === "true" || v === true, z.boolean());
export const reqText = (max = 200) => z.string().trim().min(1, "Required").max(max);

export function zodError(err: z.ZodError) {
  const fieldErrors: Record<string, string[]> = {};
  for (const i of err.issues) (fieldErrors[String(i.path[0] ?? "form")] ??= []).push(i.message);
  return { ok: false as const, error: "Please check the form", fieldErrors };
}
