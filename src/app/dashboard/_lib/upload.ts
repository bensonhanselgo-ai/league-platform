import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";

const IMAGE_TYPES: Record<string, string> = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp", "image/gif": "gif" };
const DOC_TYPES: Record<string, string> = { ...IMAGE_TYPES, "application/pdf": "pdf" };

export function isFile(v: FormDataEntryValue | null): v is File {
  return typeof v === "object" && v !== null && "size" in v && (v as File).size > 0;
}

/**
 * Uploads a file with the user-bound client (storage RLS applies) and returns its storage path.
 * `kind` limits accepted types: images for public assets, images/PDF for private evidence.
 */
export async function uploadFile(
  supabase: SupabaseClient<Database>,
  bucket: "public-assets" | "private-documents",
  folder: string,
  file: File,
  kind: "image" | "document",
  maxBytes = 5 * 1024 * 1024,
): Promise<{ ok: true; path: string; publicUrl?: string } | { ok: false; error: string }> {
  const types = kind === "image" ? IMAGE_TYPES : DOC_TYPES;
  const ext = types[file.type];
  if (!ext) return { ok: false, error: kind === "image" ? "Upload a PNG, JPG, WebP or GIF image." : "Upload an image or a PDF." };
  if (file.size > maxBytes) return { ok: false, error: `File is too large (max ${Math.round(maxBytes / 1024 / 1024)} MB).` };
  const path = `${folder.replace(/\/+$/, "")}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
  const { error } = await supabase.storage.from(bucket).upload(path, file, { contentType: file.type, upsert: false });
  if (error) return { ok: false, error: error.message.includes("row-level security") ? "You don't have permission to upload here." : error.message };
  const publicUrl = bucket === "public-assets" ? supabase.storage.from(bucket).getPublicUrl(path).data.publicUrl : undefined;
  return { ok: true, path, publicUrl };
}
