/** Client-safe label maps shared by server pages and client forms. */
export const SCOPE_LABEL = {
  league: "Whole league",
  sport: "A sport",
  competition: "A competition",
  division: "A division",
  team: "A team",
  captains: "Team captains",
} as const;

export const DOC_KIND_LABEL = {
  waiver: "Waiver / release",
  consent: "Consent form",
  code_of_conduct: "Code of conduct",
  participation: "Participation agreement",
  custom: "Custom document",
} as const;

export const SPONSOR_TIERS = ["title", "presenting", "gold", "silver", "bronze", "partner", "media"] as const;
export const TIER_LABEL: Record<(typeof SPONSOR_TIERS)[number], string> = {
  title: "Title sponsor",
  presenting: "Presenting",
  gold: "Gold",
  silver: "Silver",
  bronze: "Bronze",
  partner: "Partner",
  media: "Media partner",
};

export const PLACEMENT_LABEL = {
  league_title: "League title sponsor",
  homepage: "League homepage",
  competition: "Competition page",
  scoreboard: "Live scoreboard",
  match: "Specific match",
  announcement: "Announcements",
} as const;
