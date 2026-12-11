import "server-only";
import type { Database } from "./database.types";
import { createClient } from "@supabase/supabase-js";

/**
 * Service-role client. Bypasses RLS — only use after an explicit permission check,
 * and never return its raw results to a less-privileged user.
 */
export function createAdminClient() {
  return createClient<Database>(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
