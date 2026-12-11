import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import type { EligLite, RuleLite, SignatureLite, TemplateLite } from "./clearance";

type Supa = SupabaseClient<Database>;

/** Eligibility rules of the league plus flags for which optional player/team fields apply (CONVENTIONS rule 9). */
export async function loadRules(supabase: Supa, leagueId: string) {
  const { data } = await supabase
    .from("eligibility_rules")
    .select("id, label, kind, enabled, requires_proof, config")
    .eq("league_id", leagueId)
    .order("created_at");
  const rules = (data ?? []) as (RuleLite & { config: unknown })[];
  const kinds = new Set(rules.filter((r) => r.enabled).map((r) => r.kind));
  return {
    rules,
    showBatch: kinds.has("alumni") || kinds.has("graduation_batch"),
    showEmployee: kinds.has("employee"),
    showStudent: kinds.has("student"),
    showMember: kinds.has("member"),
  };
}

export async function loadTemplates(supabase: Supa, leagueId: string): Promise<TemplateLite[]> {
  const [{ data: templates }, { data: versions }] = await Promise.all([
    supabase
      .from("document_templates")
      .select("id, title, kind, required, active, current_version, applies_to_competition_id")
      .eq("league_id", leagueId)
      .order("created_at"),
    supabase.from("document_versions").select("id, template_id, version").eq("league_id", leagueId),
  ]);
  return (templates ?? []).map((t) => ({
    ...t,
    current_version_id: versions?.find((v) => v.template_id === t.id && v.version === t.current_version)?.id ?? null,
  }));
}

export async function loadSignatures(supabase: Supa, leagueId: string): Promise<SignatureLite[]> {
  const { data } = await supabase
    .from("document_signatures")
    .select("id, player_id, template_id, version_id, revoked_at, document_versions(version)")
    .eq("league_id", leagueId);
  return (data ?? []).map((s) => ({
    id: s.id,
    player_id: s.player_id,
    template_id: s.template_id,
    version_id: s.version_id,
    revoked_at: s.revoked_at,
    version: (s.document_versions as { version: number } | null)?.version ?? 0,
  }));
}

export async function loadEligibility(supabase: Supa, leagueId: string): Promise<EligLite[]> {
  const { data } = await supabase.from("player_eligibility").select("player_id, rule_id, status").eq("league_id", leagueId);
  return data ?? [];
}

export type RosterRow = {
  player_id: string;
  entrant_id: string;
  competition_id: string;
  jersey_number: string | null;
  is_captain: boolean;
  entrant_name: string;
  team_id: string | null;
  entrant_status: string;
};

export async function loadRosters(supabase: Supa, leagueId: string): Promise<RosterRow[]> {
  const { data } = await supabase
    .from("entrant_players")
    .select("player_id, entrant_id, competition_id, jersey_number, is_captain, entrants(name, team_id, status)")
    .eq("league_id", leagueId);
  return (data ?? []).map((r) => {
    const e = r.entrants as { name: string; team_id: string | null; status: string } | null;
    return {
      player_id: r.player_id,
      entrant_id: r.entrant_id,
      competition_id: r.competition_id,
      jersey_number: r.jersey_number,
      is_captain: r.is_captain,
      entrant_name: e?.name ?? "",
      team_id: e?.team_id ?? null,
      entrant_status: e?.status ?? "pending",
    };
  });
}

export async function loadCompetitions(supabase: Supa, leagueId: string) {
  const { data } = await supabase
    .from("competitions")
    .select("id, name, sport_id, entrant_type, status, rules, registration_deadline")
    .eq("league_id", leagueId)
    .order("created_at");
  return data ?? [];
}

/** Display names for user ids (RLS: staff can read profiles of league members). */
export async function loadProfileNames(supabase: Supa, ids: (string | null | undefined)[]) {
  const unique = Array.from(new Set(ids.filter((x): x is string => !!x)));
  if (!unique.length) return new Map<string, string>();
  const { data } = await supabase.from("profiles").select("id, full_name, display_name").in("id", unique);
  return new Map((data ?? []).map((p) => [p.id, p.display_name || p.full_name || "Unnamed user"]));
}

export function waiversRequired(settings: { requireWaiverBeforePlay?: boolean }) {
  return settings.requireWaiverBeforePlay ?? true;
}
