import type { League } from "@/lib/auth";

/** Whether team affiliation (company / club) is relevant for this league (CONVENTIONS rule 9). */
export function affiliationMeta(league: Pick<League, "category_key">, ruleKinds: string[]) {
  const corporate = league.category_key === "corporate" || ruleKinds.includes("employee");
  const club = league.category_key === "club" || ruleKinds.includes("member");
  return {
    showAffiliation: corporate || club,
    affiliationLabel: corporate ? "Company / department" : club ? "Club" : "Affiliation",
  };
}

export const ENTRANT_STATUS_VARIANT = {
  pending: "warning",
  approved: "success",
  rejected: "destructive",
  withdrawn: "outline",
} as const;

export const ELIG_STATUS_VARIANT = {
  pending: "warning",
  approved: "success",
  rejected: "destructive",
  missing: "outline",
} as const;
