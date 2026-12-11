import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { readFileSync } from "node:fs";
import path from "node:path";
import type { Database } from "@/lib/supabase/database.types";

function env() {
  const vars: Record<string, string> = {};
  try {
    for (const line of readFileSync(path.resolve(__dirname, "../../.env.local"), "utf8").split("\n")) {
      const m = line.match(/^([A-Z_]+)=(.*)$/);
      if (m) vars[m[1]] = m[2];
    }
  } catch {}
  return { ...vars, ...process.env } as Record<string, string>;
}
const E = env();
export const URL = E.NEXT_PUBLIC_SUPABASE_URL;
export const ANON = E.NEXT_PUBLIC_SUPABASE_ANON_KEY;
export const SERVICE = E.SUPABASE_SERVICE_ROLE_KEY;

export type DB = SupabaseClient<Database>;
const opts = { auth: { persistSession: false, autoRefreshToken: false } };

export const admin: DB = createClient<Database>(URL, SERVICE, opts);
export const anon = () => createClient<Database>(URL, ANON, opts);

const runId = Math.random().toString(36).slice(2, 8);
export const uniq = (s: string) => `${s}-${runId}`;

/** Creates a confirmed user and returns a client signed in as them. */
export async function makeUser(name: string): Promise<{ id: string; email: string; client: DB }> {
  const email = `${name.toLowerCase().replace(/\W+/g, ".")}.${runId}@test.local`;
  const password = "password123!";
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { full_name: name } });
  if (error) throw error;
  const client = createClient<Database>(URL, ANON, opts);
  const { error: e2 } = await client.auth.signInWithPassword({ email, password });
  if (e2) throw e2;
  return { id: data.user!.id, email, client };
}

export function must<T>(r: { data: T; error: { message: string } | null }): NonNullable<T> {
  if (r.error) throw new Error(r.error.message);
  return r.data as NonNullable<T>;
}
