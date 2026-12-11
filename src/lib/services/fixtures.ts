import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "@/lib/supabase/database.types";
import {
  assignGroups,
  generateDoubleElimination,
  generateGroupStage,
  generateRoundRobin,
  generateSingleElimination,
  qualifiersFromGroups,
  type FixtureSpec,
} from "@/lib/engine";
import { buildStandings, competitionRules, type CompetitionRules } from "@/lib/data/competition";
import type { ServiceResult } from "./scoring";

type DB = SupabaseClient<Database>;

function seeded<T extends { id: string; seed: number | null; name: string }>(entrants: T[]) {
  return [...entrants].sort((a, b) => (a.seed ?? 1e9) - (b.seed ?? 1e9) || a.name.localeCompare(b.name)).map((e) => e.id);
}

async function persistStage(supabase: DB, competitionId: string, name: string, kind: string, sequence: number, divisionId: string | null, fixtures: FixtureSpec[], config: Record<string, unknown> = {}) {
  const { data, error } = await supabase.rpc("create_stage", {
    p_competition: competitionId,
    p_name: name,
    p_kind: kind,
    p_sequence: sequence,
    p_config: config as Json,
    p_division: divisionId as string,
    p_fixtures: fixtures as unknown as Json,
  });
  if (error) throw new Error(error.message);
  return data as string;
}

/**
 * Generates the first stage of a competition from its format and approved entrants.
 * Divisions are scheduled independently (each division gets its own stage).
 */
export async function generateFixtures(supabase: DB, competitionId: string): Promise<ServiceResult<{ stages: number; matches: number }>> {
  const { data: comp } = await supabase.from("competitions").select("*").eq("id", competitionId).single();
  if (!comp) return { ok: false, error: "Competition not found" };
  const { data: existing } = await supabase.from("stages").select("id").eq("competition_id", competitionId);
  if (existing?.length) return { ok: false, error: "Fixtures already exist. Reset them first to regenerate." };
  const { data: entrants } = await supabase.from("entrants").select("id, name, seed, division_id").eq("competition_id", competitionId).eq("status", "approved");
  const { data: divisions } = await supabase.from("divisions").select("id, name").eq("competition_id", competitionId).order("sort_order");
  const rules: CompetitionRules = competitionRules(comp);

  const buckets: { divisionId: string | null; label: string; ids: string[] }[] = [];
  if (divisions?.length) {
    for (const d of divisions) {
      const ids = seeded((entrants ?? []).filter((e) => e.division_id === d.id));
      if (ids.length) buckets.push({ divisionId: d.id, label: d.name, ids });
    }
    const unassigned = (entrants ?? []).filter((e) => !e.division_id);
    if (unassigned.length) return { ok: false, error: `${unassigned.length} approved entr${unassigned.length === 1 ? "y has" : "ies have"} no division. Assign divisions first.` };
  } else {
    buckets.push({ divisionId: null, label: "", ids: seeded(entrants ?? []) });
  }
  if (!buckets.length || buckets.every((b) => b.ids.length < 2)) return { ok: false, error: "At least two approved entries are needed to generate fixtures." };

  let matches = 0;
  try {
    for (const b of buckets) {
      if (b.ids.length < 2) continue;
      const suffix = b.label ? ` — ${b.label}` : "";
      let fixtures: FixtureSpec[];
      let kind: string;
      let name: string;
      switch (comp.format) {
        case "single_elimination":
          fixtures = generateSingleElimination(b.ids, { thirdPlaceMatch: !!rules.thirdPlaceMatch });
          kind = "single_elimination";
          name = "Knockout";
          break;
        case "double_elimination":
          if (b.ids.length < 2) continue;
          fixtures = generateDoubleElimination(b.ids, { grandFinalReset: rules.grandFinalReset ?? true });
          kind = "double_elimination";
          name = "Double elimination";
          break;
        case "groups_playoffs": {
          const groupCount = Math.max(1, Math.min(rules.groupCount ?? 2, Math.floor(b.ids.length / 2)));
          const groups = assignGroups(b.ids, groupCount);
          for (const [label, ids] of Object.entries(groups)) {
            await supabase.from("entrants").update({ group_label: label }).in("id", ids);
          }
          fixtures = generateGroupStage(groups, rules.rounds ?? 1).fixtures;
          kind = "group";
          name = "Group stage";
          break;
        }
        default: // round_robin, league_playoffs
          fixtures = generateRoundRobin(b.ids, { rounds: rules.rounds ?? 1 }).fixtures;
          kind = "round_robin";
          name = comp.format === "league_playoffs" ? "Regular season" : "Round robin";
      }
      await persistStage(supabase, competitionId, name + suffix, kind, 1, b.divisionId, fixtures);
      matches += fixtures.filter((f) => !f.isBye).length;
    }
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Could not generate fixtures" };
  }
  return { ok: true, data: { stages: buckets.length, matches } };
}

/**
 * Builds the playoff bracket from final group / league standings.
 * Requires every match of the qualifying stage to be official (finalized, forfeit, cancelled).
 */
export async function generatePlayoffs(supabase: DB, competitionId: string, divisionId: string | null): Promise<ServiceResult<{ matches: number }>> {
  const { data: comp } = await supabase.from("competitions").select("*").eq("id", competitionId).single();
  if (!comp) return { ok: false, error: "Competition not found" };
  if (comp.format !== "groups_playoffs" && comp.format !== "league_playoffs") return { ok: false, error: "This competition format has no playoff stage." };
  const rules = competitionRules(comp);
  const [{ data: sport }, { data: stages }, { data: matches }, { data: entrants }] = await Promise.all([
    supabase.from("sports").select("sport_key").eq("id", comp.sport_id).single(),
    supabase.from("stages").select("*").eq("competition_id", competitionId),
    supabase.from("matches").select("*").eq("competition_id", competitionId),
    supabase.from("entrants").select("*").eq("competition_id", competitionId),
  ]);
  const scoped = (stages ?? []).filter((s) => (s.division_id ?? null) === divisionId);
  const qualifying = scoped.filter((s) => s.kind === "round_robin" || s.kind === "group");
  if (!qualifying.length) return { ok: false, error: "Generate and play the qualifying stage first." };
  if (scoped.some((s) => s.kind === "single_elimination" || s.kind === "double_elimination")) return { ok: false, error: "Playoffs have already been generated." };
  const qMatches = (matches ?? []).filter((m) => qualifying.some((s) => s.id === m.stage_id));
  const pending = qMatches.filter((m) => !["finalized", "forfeit", "cancelled", "bye"].includes(m.status));
  if (pending.length) return { ok: false, error: `${pending.length} qualifying match${pending.length === 1 ? " is" : "es are"} not yet official.` };

  const tables = buildStandings(sport?.sport_key ?? "custom", comp, qualifying, qMatches, entrants ?? []);
  let seeds: string[];
  if (comp.format === "groups_playoffs") {
    const byGroup: Record<string, (typeof tables)[number]["rows"]> = {};
    for (const t of tables) byGroup[t.groupLabel ?? "A"] = t.rows;
    seeds = qualifiersFromGroups(byGroup, rules.qualifiersPerGroup ?? 2);
  } else {
    seeds = (tables[0]?.rows ?? []).slice(0, rules.playoffTeams ?? 4).map((r) => r.entrantId);
  }
  if (seeds.length < 2) return { ok: false, error: "Not enough qualifiers for a playoff." };
  const dbl = rules.playoffFormat === "double_elimination";
  const fixtures = dbl ? generateDoubleElimination(seeds, { grandFinalReset: rules.grandFinalReset ?? true }) : generateSingleElimination(seeds, { thirdPlaceMatch: !!rules.thirdPlaceMatch });
  // record playoff seeds for display
  await Promise.all(seeds.map((id, i) => supabase.from("entrants").update({ seed: i + 1 }).eq("id", id)));
  try {
    const div = divisionId ? (await supabase.from("divisions").select("name").eq("id", divisionId).single()).data?.name : null;
    await persistStage(supabase, competitionId, "Playoffs" + (div ? ` — ${div}` : ""), dbl ? "double_elimination" : "single_elimination", 2, divisionId, fixtures, { seeds });
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Could not create playoffs" };
  }
  return { ok: true, data: { matches: fixtures.filter((f) => !f.isBye).length } };
}
