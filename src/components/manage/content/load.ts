import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";

type Supa = SupabaseClient<Database>;

/** Selector options for scoping announcements / placements / awards. */
export async function loadScopeOptions(supabase: Supa, league: { id: string; sponsorship_enabled: boolean }, sports: { id: string; name: string }[]) {
  const [{ data: competitions }, { data: divisions }, { data: teams }, { data: sponsors }] = await Promise.all([
    supabase.from("competitions").select("id, name, sport_id").eq("league_id", league.id).order("created_at"),
    supabase.from("divisions").select("id, name, competition_id").eq("league_id", league.id).order("sort_order"),
    supabase.from("teams").select("id, name").eq("league_id", league.id).order("name"),
    league.sponsorship_enabled ? supabase.from("sponsors").select("id, name").eq("league_id", league.id).order("sort_order") : Promise.resolve({ data: null }),
  ]);
  return {
    sports: sports.map((s) => ({ id: s.id, name: s.name })),
    competitions: competitions ?? [],
    divisions: divisions ?? [],
    teams: teams ?? [],
    sponsors: league.sponsorship_enabled ? sponsors ?? [] : null,
  };
}
