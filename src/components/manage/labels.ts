/**
 * Client-safe label maps for the organizer console and setup wizard.
 * (`@/lib/data/competition` is server-only, so the few labels client components need live here;
 * the Record types keep them exhaustive against the engine / DB enums.)
 */
import type { Tiebreaker } from "@/lib/engine/types";
import type { Database } from "@/lib/supabase/database.types";

export type CompetitionFormat = Database["public"]["Enums"]["competition_format"];
export type EntrantTypeKey = Database["public"]["Enums"]["entrant_type"];
export type BusinessModel = Database["public"]["Enums"]["business_model"];
export type Visibility = Database["public"]["Enums"]["visibility"];
export type MatchStatus = Database["public"]["Enums"]["match_status"];

export const FORMAT_OPTIONS: { value: CompetitionFormat; label: string; help: string }[] = [
  { value: "round_robin", label: "Round robin", help: "Everyone plays everyone. Standings decide the winner." },
  { value: "single_elimination", label: "Single elimination", help: "Knockout bracket — lose once and you are out." },
  { value: "double_elimination", label: "Double elimination", help: "Winners and losers brackets; two losses to be eliminated." },
  { value: "groups_playoffs", label: "Groups + playoffs", help: "Round-robin groups, then the top finishers enter a bracket." },
  { value: "league_playoffs", label: "League + playoffs", help: "A full regular season, then the top teams qualify for playoffs." },
];
export const FORMAT_LABEL: Record<CompetitionFormat, string> = Object.fromEntries(FORMAT_OPTIONS.map((f) => [f.value, f.label])) as Record<CompetitionFormat, string>;

export const ENTRANT_LABEL: Record<EntrantTypeKey, string> = {
  team: "Teams",
  singles: "Singles",
  doubles: "Doubles",
  mixed_doubles: "Mixed doubles",
};

export const TIEBREAKER_TEXT: Record<Tiebreaker, string> = {
  league_points: "League points",
  wins: "Wins",
  win_pct: "Win %",
  head_to_head: "Head-to-head",
  score_diff: "Score differential",
  score_for: "Score for",
  score_ratio: "Score ratio",
  secondary_diff: "Point differential (sets/games)",
  secondary_ratio: "Point ratio (sets/games)",
  fewest_forfeits: "Fewest forfeits",
};

export const BUSINESS_MODEL_OPTIONS: { value: BusinessModel; label: string; help: string }[] = [
  { value: "free", label: "Free", help: "No fees. Run by volunteers or an organization's budget." },
  { value: "cost_sharing", label: "Cost-sharing", help: "Participants split venue, referee and equipment costs." },
  { value: "sponsored", label: "Sponsored", help: "Sponsors fund prizes, venues or uniforms in exchange for visibility." },
  { value: "commercial", label: "Commercial", help: "Run as a business with registration fees and partners." },
];

export const VISIBILITY_OPTIONS: { value: Visibility; label: string; help: string }[] = [
  { value: "public", label: "Public", help: "Listed in the league directory; anyone can view schedules and results." },
  { value: "unlisted", label: "Unlisted", help: "Anyone with the link can view, but it is not listed." },
  { value: "private", label: "Private", help: "Only members (players, captains, staff) can view." },
];

export const STATUS_TEXT: Record<MatchStatus, string> = {
  scheduled: "Scheduled",
  in_progress: "Live",
  completed: "Awaiting confirmation",
  finalized: "Final",
  postponed: "Postponed",
  cancelled: "Cancelled",
  forfeit: "Forfeit",
  bye: "Bye",
};

export const STAFF_ROLE_LABEL = {
  league_admin: "League admin",
  tournament_organizer: "Tournament organizer",
  scorekeeper: "Scorekeeper",
  referee: "Referee / official",
} as const;

export const OFFICIAL_KIND_LABEL = {
  referee: "Referee",
  scorekeeper: "Scorekeeper",
  umpire: "Umpire",
  line_judge: "Line judge",
  other: "Other",
} as const;

export const ELIGIBILITY_KIND_LABEL = {
  open: "Open to everyone",
  invited: "Invited only",
  alumni: "Verified alumni",
  graduation_batch: "Graduation batch",
  employee: "Employees",
  student: "Students",
  member: "Club members",
  age: "Age",
  gender: "Gender / category",
  custom: "Custom rule",
} as const;
export type EligibilityKind = keyof typeof ELIGIBILITY_KIND_LABEL;
