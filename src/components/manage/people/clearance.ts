/**
 * Client-safe clearance computation that mirrors the DB function `player_clearance`
 * (enabled eligibility rules with `requires_proof` must have an approved record — other rules are
 * registration criteria checked when entries are approved; when the league requires it,
 * the current version of every active required document that applies must be signed).
 */
export type RuleLite = { id: string; label: string; kind: string; enabled: boolean; requires_proof: boolean };
export type EligLite = { player_id: string; rule_id: string; status: "pending" | "approved" | "rejected" };
export type TemplateLite = {
  id: string;
  title: string;
  kind: string;
  required: boolean;
  active: boolean;
  current_version: number;
  applies_to_competition_id: string | null;
  current_version_id: string | null;
};
export type SignatureLite = { id: string; player_id: string; template_id: string; version_id: string; version: number; revoked_at: string | null };

export type DocState = "signed" | "outdated" | "missing";
export type Clearance = {
  cleared: boolean;
  eligibility: { rule_id: string; label: string; status: "pending" | "rejected" | "missing" }[];
  documents: { template_id: string; title: string; state: Exclude<DocState, "signed"> }[];
  waiversRequired: boolean;
};

export function reviewRules(rules: RuleLite[]) {
  return rules.filter((r) => r.enabled && r.requires_proof);
}

export function docStateFor(t: TemplateLite, sigs: SignatureLite[]): DocState {
  const mine = sigs.filter((s) => s.template_id === t.id && !s.revoked_at);
  if (mine.some((s) => s.version_id === t.current_version_id)) return "signed";
  return mine.length ? "outdated" : "missing";
}

/** Required documents that apply to a player in the given competitions (league-wide docs always apply). */
export function requiredDocsFor(templates: TemplateLite[], competitionIds: string[] | null) {
  return templates.filter(
    (t) => t.active && t.required && (!t.applies_to_competition_id || competitionIds === null || competitionIds.includes(t.applies_to_competition_id)),
  );
}

export function computeClearance(args: {
  playerId: string;
  rules: RuleLite[];
  elig: EligLite[];
  templates: TemplateLite[];
  signatures: SignatureLite[];
  competitionIds: string[] | null;
  waiversRequired: boolean;
}): Clearance {
  const mineElig = args.elig.filter((e) => e.player_id === args.playerId);
  const eligibility = reviewRules(args.rules)
    .map((r) => ({ rule_id: r.id, label: r.label, status: (mineElig.find((e) => e.rule_id === r.id)?.status ?? "missing") as Clearance["eligibility"][number]["status"] | "approved" }))
    .filter((x): x is Clearance["eligibility"][number] => x.status !== "approved");
  const sigs = args.signatures.filter((s) => s.player_id === args.playerId);
  const documents = requiredDocsFor(args.templates, args.competitionIds)
    .map((t) => ({ template_id: t.id, title: t.title, state: docStateFor(t, sigs) }))
    .filter((d): d is Clearance["documents"][number] => d.state !== "signed");
  return {
    cleared: eligibility.length === 0 && (!args.waiversRequired || documents.length === 0),
    eligibility,
    documents,
    waiversRequired: args.waiversRequired,
  };
}

/** Shape returned by the RPCs `team_clearance` / `my_player_clearance`. */
export type RpcClearance = {
  cleared: boolean;
  eligibility: { rule_id: string; label: string; status: string }[];
  documents: { template_id: string; title: string; version: number }[];
  waiversRequired: boolean;
};
