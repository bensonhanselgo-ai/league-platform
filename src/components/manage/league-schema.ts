/**
 * Shared (client + server) zod schemas for the league setup wizard and the organizer console.
 * The wizard validates each step on the client; server actions re-validate the whole payload.
 */
import { z } from "zod";
import { DEFAULT_RULES } from "@/lib/engine/standings";
import type { Tiebreaker } from "@/lib/engine/types";
import { getSportModule, SPORT_PRESETS, type SportKey } from "@/lib/sports";
import { localInputToIso } from "@/lib/utils";
import type { EligibilityKind } from "./labels";

export const SPORT_KEYS = ["basketball", "volleyball", "badminton", "pickleball", "custom"] as const;
export const ENTRANT_TYPES = ["team", "singles", "doubles", "mixed_doubles"] as const;
export const FORMAT_KEYS = ["round_robin", "single_elimination", "double_elimination", "groups_playoffs", "league_playoffs"] as const;
export const VISIBILITIES = ["public", "private", "unlisted"] as const;
export const BUSINESS_MODELS = ["free", "cost_sharing", "sponsored", "commercial"] as const;
export const STAFF_ROLES = ["league_admin", "tournament_organizer", "scorekeeper", "referee"] as const;
export const TIEBREAKERS = [
  "league_points", "wins", "win_pct", "head_to_head", "score_diff", "score_for", "score_ratio", "secondary_diff", "secondary_ratio", "fewest_forfeits",
] as const satisfies readonly Tiebreaker[];
export const DIVISION_GENDERS = ["", "male", "female", "mixed"] as const;

const hex = z.string().regex(/^#[0-9a-fA-F]{6}$/, "Use a hex colour like #0f172a");
const optUrl = z.union([z.literal(""), z.url("Enter a valid URL (https://…)")]);
const int = (min: number, max: number, label = "Value") =>
  z.number({ error: `${label} is required` }).int(`${label} must be a whole number`).min(min, `${label} must be at least ${min}`).max(max, `${label} must be at most ${max}`);
const optInt = (min: number, max: number, label?: string) => int(min, max, label).nullable();
const dateStr = z.union([z.literal(""), z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use a valid date")]);
const dateTimeStr = z.union([z.literal(""), z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/, "Use a valid date and time")]);

/* ------------------------------------------------------------------ identity */
export const identitySchema = z.object({
  name: z.string().trim().min(3, "League name must be at least 3 characters").max(100),
  organizerName: z.string().trim().max(120),
  description: z.string().max(2000),
  logoUrl: optUrl,
  coverUrl: optUrl,
  primaryColor: hex,
  secondaryColor: hex,
  location: z.string().max(200),
  visibility: z.enum(VISIBILITIES),
});
export type IdentityInput = z.infer<typeof identitySchema>;

/* ------------------------------------------------------------------ category / business */
export const categorySchema = z.object({
  key: z.string().nullable(),
  label: z.string().trim().min(2, "Give the category a name").max(60),
});
export const businessSchema = z.object({
  model: z.enum(BUSINESS_MODELS),
  sponsorshipEnabled: z.boolean(),
});

/* ------------------------------------------------------------------ eligibility */
const ruleBase = { enabled: z.boolean(), requiresProof: z.boolean() };
export const eligibilitySchema = z
  .object({
    open: z.object(ruleBase),
    invited: z.object(ruleBase),
    alumni: z.object({ ...ruleBase, school: z.string().max(160) }),
    graduation_batch: z.object({ ...ruleBase, minBatch: optInt(1900, 2100, "Batch"), maxBatch: optInt(1900, 2100, "Batch") }),
    employee: z.object({ ...ruleBase, company: z.string().max(160), domain: z.string().max(160) }),
    student: z.object({ ...ruleBase, school: z.string().max(160) }),
    member: z.object({ ...ruleBase, club: z.string().max(160) }),
    age: z.object({ ...ruleBase, minAge: optInt(0, 120, "Age"), maxAge: optInt(0, 120, "Age") }),
    gender: z.object({ ...ruleBase, genders: z.array(z.enum(["male", "female", "mixed"])) }),
    custom: z.array(z.object({ label: z.string().trim().min(2, "Name the rule").max(80), description: z.string().max(500), requiresProof: z.boolean() })).max(20),
  })
  .superRefine((e, ctx) => {
    const anyEnabled = (["open", "invited", "alumni", "graduation_batch", "employee", "student", "member", "age", "gender"] as const).some((k) => e[k].enabled) || e.custom.length > 0;
    if (!anyEnabled) ctx.addIssue({ code: "custom", path: ["open"], message: "Choose at least one eligibility rule (use “Open to everyone” for open leagues)." });
    const b = e.graduation_batch;
    if (b.enabled && b.minBatch != null && b.maxBatch != null && b.minBatch > b.maxBatch)
      ctx.addIssue({ code: "custom", path: ["graduation_batch", "maxBatch"], message: "Latest batch must be after the earliest batch." });
    const a = e.age;
    if (a.enabled && a.minAge == null && a.maxAge == null) ctx.addIssue({ code: "custom", path: ["age", "minAge"], message: "Set a minimum and/or maximum age." });
    if (a.enabled && a.minAge != null && a.maxAge != null && a.minAge > a.maxAge)
      ctx.addIssue({ code: "custom", path: ["age", "maxAge"], message: "Maximum age must be at least the minimum." });
    if (e.employee.enabled && !e.employee.company.trim() && !e.employee.domain.trim())
      ctx.addIssue({ code: "custom", path: ["employee", "company"], message: "Enter the company or its email domain." });
    if (e.employee.domain && !/^@?[a-z0-9.-]+\.[a-z]{2,}$/i.test(e.employee.domain.trim()))
      ctx.addIssue({ code: "custom", path: ["employee", "domain"], message: "Use a domain like company.com" });
    if (e.gender.enabled && !e.gender.genders.length) ctx.addIssue({ code: "custom", path: ["gender", "genders"], message: "Pick at least one category." });
  });
export type EligibilityInput = z.infer<typeof eligibilitySchema>;

/* ------------------------------------------------------------------ competitions */
export const divisionSchema = z.object({
  /** existing divisions.id when editing */
  id: z.string().optional(),
  name: z.string().trim().min(1, "Name the division").max(60),
  gender: z.enum(DIVISION_GENDERS),
  minAge: optInt(0, 120, "Age"),
  maxAge: optInt(0, 120, "Age"),
  skill: z.string().max(60),
  /** comma separated graduation batches, e.g. "2005, 2006" */
  batches: z.string().max(300),
});
export type DivisionInput = z.infer<typeof divisionSchema>;

export const competitionSchema = z
  .object({
    name: z.string().trim().min(2, "Name the competition").max(100),
    entrantType: z.enum(ENTRANT_TYPES),
    format: z.enum(FORMAT_KEYS),
    rounds: int(1, 4, "Rounds"),
    groupCount: int(1, 16, "Groups"),
    qualifiersPerGroup: int(1, 8, "Qualifiers per group"),
    playoffTeams: int(2, 32, "Playoff teams"),
    playoffFormat: z.enum(["single_elimination", "double_elimination"]),
    thirdPlaceMatch: z.boolean(),
    grandFinalReset: z.boolean(),
    pointsWin: int(0, 10, "Points"),
    pointsDraw: int(0, 10, "Points"),
    pointsLoss: int(0, 10, "Points"),
    tiebreakers: z.array(z.enum(TIEBREAKERS)).min(1, "Keep at least one tiebreaker"),
    rosterMin: int(1, 100, "Roster minimum"),
    rosterMax: int(1, 100, "Roster maximum"),
    matchMinutes: int(5, 600, "Match length"),
    restMinutes: int(0, 600, "Rest"),
    registrationDeadline: dateTimeStr,
    startsOn: dateStr,
    endsOn: dateStr,
    divisions: z.array(divisionSchema).max(20),
    rulesText: z.string().max(20000),
  })
  .superRefine((c, ctx) => {
    if (c.rosterMin > c.rosterMax) ctx.addIssue({ code: "custom", path: ["rosterMax"], message: "Roster maximum must be at least the minimum." });
    if (c.startsOn && c.endsOn && c.endsOn < c.startsOn) ctx.addIssue({ code: "custom", path: ["endsOn"], message: "End date must be on or after the start date." });
    const names = c.divisions.map((d) => d.name.trim().toLowerCase());
    names.forEach((n, i) => {
      if (n && names.indexOf(n) !== i) ctx.addIssue({ code: "custom", path: ["divisions", i, "name"], message: "Division names must be unique." });
    });
    c.divisions.forEach((d, i) => {
      if (d.minAge != null && d.maxAge != null && d.minAge > d.maxAge) ctx.addIssue({ code: "custom", path: ["divisions", i, "maxAge"], message: "Max age must be at least min age." });
    });
  });
export type CompetitionInput = z.infer<typeof competitionSchema>;

/* ------------------------------------------------------------------ sports */
export const sportSchema = z.object({
  uid: z.string(),
  key: z.enum(SPORT_KEYS),
  name: z.string().trim().min(2, "Name the sport").max(60),
  config: z.record(z.string(), z.unknown()),
  competitions: z.array(competitionSchema).max(20),
});
export type SportInput = z.infer<typeof sportSchema>;

const uniqueSportNames = (sports: { name: string }[], ctx: z.RefinementCtx) => {
  const names = sports.map((s) => s.name.trim().toLowerCase());
  names.forEach((n, i) => {
    if (names.indexOf(n) !== i) ctx.addIssue({ code: "custom", path: ["sports", i, "name"], message: "Each sport needs a different name." });
  });
};

export const sportsStepSchema = z
  .object({ sports: z.array(sportSchema.omit({ competitions: true })).min(1, "Pick at least one sport") })
  .superRefine((v, ctx) => uniqueSportNames(v.sports, ctx));

export const venueSchema = z.object({
  name: z.string().trim().min(2, "Name the venue").max(100),
  address: z.string().max(300),
  courts: z.array(z.string().trim().min(1, "Name the court").max(60)).min(1, "Add at least one court").max(30),
});

export const structureSchema = z
  .object({ sports: z.array(sportSchema).min(1), venues: z.array(venueSchema).max(20) })
  .superRefine((v, ctx) => {
    v.sports.forEach((s, i) => {
      if (!s.competitions.length) ctx.addIssue({ code: "custom", path: ["sports", i, "competitions"], message: `Add at least one competition for ${s.name}.` });
      const preset = SPORT_PRESETS.find((p) => p.key === s.key);
      s.competitions.forEach((c, j) => {
        if (preset && !preset.entrantTypes.includes(c.entrantType))
          ctx.addIssue({ code: "custom", path: ["sports", i, "competitions", j, "entrantType"], message: `${preset.name} does not support this entry type.` });
      });
    });
  });

/* ------------------------------------------------------------------ administration */
export const settingsSchema = z.object({
  requireWaiverBeforePlay: z.boolean(),
  captainsCanCreateTeams: z.boolean(),
  publicShowsRosters: z.boolean(),
  publicShowsPlayerStats: z.boolean(),
  scorekeepersCanFinalize: z.boolean(),
  minRestMinutes: int(0, 600, "Minimum rest"),
});
export type SettingsInput = z.infer<typeof settingsSchema>;

export const inviteSchema = z.object({ email: z.email("Enter a valid email"), role: z.enum(STAFF_ROLES) });

export const adminSchema = z
  .object({
    settings: settingsSchema,
    waiver: z.object({ enabled: z.boolean(), title: z.string().trim().max(160), body: z.string().max(50000) }),
    invites: z.array(inviteSchema).max(50),
  })
  .superRefine((a, ctx) => {
    if (a.waiver.enabled && a.waiver.title.length < 3) ctx.addIssue({ code: "custom", path: ["waiver", "title"], message: "Give the waiver a title." });
    if (a.waiver.enabled && a.waiver.body.trim().length < 50) ctx.addIssue({ code: "custom", path: ["waiver", "body"], message: "The waiver text is too short." });
    if (a.settings.requireWaiverBeforePlay && !a.waiver.enabled)
      ctx.addIssue({ code: "custom", path: ["waiver", "enabled"], message: "Players must sign a waiver before playing — include one, or turn that setting off." });
    const emails = a.invites.map((i) => i.email.toLowerCase());
    emails.forEach((e, i) => {
      if (emails.indexOf(e) !== i) ctx.addIssue({ code: "custom", path: ["invites", i, "email"], message: "This email is listed twice." });
    });
  });

/* ------------------------------------------------------------------ whole wizard */
export const wizardSchema = z.object({
  identity: identitySchema,
  category: categorySchema,
  business: businessSchema,
  eligibility: eligibilitySchema,
  sports: z.array(sportSchema).min(1),
  venues: z.array(venueSchema).max(20),
  admin: adminSchema,
});
export type WizardState = z.infer<typeof wizardSchema>;

export const WIZARD_STEPS = [
  { key: "identity", title: "Identity", short: "Identity" },
  { key: "category", title: "Category", short: "Category" },
  { key: "business", title: "Business model", short: "Business" },
  { key: "eligibility", title: "Eligibility", short: "Eligibility" },
  { key: "sports", title: "Sports & scoring", short: "Sports" },
  { key: "structure", title: "Tournament structure", short: "Structure" },
  { key: "admin", title: "Administration", short: "Admin" },
  { key: "summary", title: "Review & create", short: "Review" },
] as const;

export type FieldErrors = Record<string, string>;

function issuesToErrors(issues: z.core.$ZodIssue[], prefix = ""): FieldErrors {
  const out: FieldErrors = {};
  for (const i of issues) {
    const key = prefix + i.path.map(String).join(".");
    if (!out[key]) out[key] = i.message;
  }
  return out;
}

/** Validates a single wizard step; returns `{}` when valid, otherwise errors keyed by dotted path. */
export function validateStep(step: number, s: WizardState): FieldErrors {
  const run = (schema: z.ZodType, value: unknown, prefix: string) => {
    const r = schema.safeParse(value);
    return r.success ? {} : issuesToErrors(r.error.issues, prefix);
  };
  switch (WIZARD_STEPS[step]?.key) {
    case "identity":
      return run(identitySchema, s.identity, "identity.");
    case "category":
      return run(categorySchema, s.category, "category.");
    case "business":
      return run(businessSchema, s.business, "business.");
    case "eligibility":
      return run(eligibilitySchema, s.eligibility, "eligibility.");
    case "sports":
      return run(sportsStepSchema, { sports: s.sports.map((x) => ({ uid: x.uid, key: x.key, name: x.name, config: x.config })) }, "");
    case "structure":
      return run(structureSchema, { sports: s.sports, venues: s.venues }, "");
    case "admin":
      return run(adminSchema, s.admin, "admin.");
    default:
      return run(wizardSchema, s, "");
  }
}

/* ------------------------------------------------------------------ defaults */
export function defaultCompetition(sportKey: SportKey, name: string): CompetitionInput {
  const preset = SPORT_PRESETS.find((p) => p.key === sportKey);
  const rules = DEFAULT_RULES[sportKey] ?? DEFAULT_RULES.custom;
  const isTeam = (preset?.defaultEntrantType ?? "team") === "team";
  return {
    name,
    entrantType: preset?.defaultEntrantType ?? "team",
    format: "round_robin",
    rounds: 1,
    groupCount: 2,
    qualifiersPerGroup: 2,
    playoffTeams: 4,
    playoffFormat: "single_elimination",
    thirdPlaceMatch: false,
    grandFinalReset: true,
    pointsWin: rules.pointsWin,
    pointsDraw: rules.pointsDraw,
    pointsLoss: rules.pointsLoss,
    tiebreakers: [...rules.tiebreakers],
    rosterMin: isTeam ? (sportKey === "volleyball" ? 6 : 5) : 1,
    rosterMax: isTeam ? (sportKey === "volleyball" ? 14 : 15) : preset?.defaultEntrantType === "singles" ? 1 : 2,
    matchMinutes: sportKey === "basketball" ? 60 : sportKey === "volleyball" ? 75 : 40,
    restMinutes: 30,
    registrationDeadline: "",
    startsOn: "",
    endsOn: "",
    divisions: [],
    rulesText: "",
  };
}

/** Initial sports.config for a newly enabled sport (format omitted = follow the competition entry type). */
export function defaultSportConfig(key: SportKey): Record<string, unknown> {
  const cfg = { ...(getSportModule(key).defaultConfig as Record<string, unknown>) };
  if (key === "badminton" || key === "pickleball") delete cfg.format;
  return cfg;
}

export function newUid() {
  return Math.random().toString(36).slice(2, 10);
}

export function emptyEligibility(): EligibilityInput {
  const base = { enabled: false, requiresProof: false };
  return {
    open: { ...base },
    invited: { ...base },
    alumni: { ...base, requiresProof: true, school: "" },
    graduation_batch: { ...base, minBatch: null, maxBatch: null },
    employee: { ...base, requiresProof: true, company: "", domain: "" },
    student: { ...base, requiresProof: true, school: "" },
    member: { ...base, club: "" },
    age: { ...base, minAge: null, maxAge: null },
    gender: { ...base, genders: [] },
    custom: [],
  };
}

export const DEFAULT_SETTINGS: SettingsInput = {
  requireWaiverBeforePlay: true,
  captainsCanCreateTeams: true,
  publicShowsRosters: true,
  publicShowsPlayerStats: true,
  scorekeepersCanFinalize: false,
  minRestMinutes: 30,
};

/* ------------------------------------------------------------------ payload builders */
export type EligibilityRulePayload = { kind: EligibilityKind; label: string; config: Record<string, unknown>; requires_proof: boolean };

export function eligibilityToRules(e: EligibilityInput): EligibilityRulePayload[] {
  const out: EligibilityRulePayload[] = [];
  if (e.open.enabled) out.push({ kind: "open", label: "Open to everyone", config: {}, requires_proof: e.open.requiresProof });
  if (e.invited.enabled) out.push({ kind: "invited", label: "Invited only", config: {}, requires_proof: e.invited.requiresProof });
  if (e.alumni.enabled)
    out.push({ kind: "alumni", label: e.alumni.school.trim() ? `Verified alumni of ${e.alumni.school.trim()}` : "Verified alumni", config: { school: e.alumni.school.trim() || undefined }, requires_proof: e.alumni.requiresProof });
  if (e.graduation_batch.enabled) {
    const { minBatch, maxBatch } = e.graduation_batch;
    const label = minBatch && maxBatch ? `Batch ${minBatch}–${maxBatch}` : minBatch ? `Batch ${minBatch} or later` : maxBatch ? `Batch ${maxBatch} or earlier` : "Graduation batch";
    out.push({ kind: "graduation_batch", label, config: { minBatch: minBatch ?? undefined, maxBatch: maxBatch ?? undefined }, requires_proof: e.graduation_batch.requiresProof });
  }
  if (e.employee.enabled) {
    const domain = e.employee.domain.trim().replace(/^@/, "").toLowerCase();
    out.push({ kind: "employee", label: e.employee.company.trim() ? `Employees of ${e.employee.company.trim()}` : `Employees (@${domain})`, config: { company: e.employee.company.trim() || undefined, domain: domain || undefined }, requires_proof: e.employee.requiresProof });
  }
  if (e.student.enabled)
    out.push({ kind: "student", label: e.student.school.trim() ? `Students of ${e.student.school.trim()}` : "Students", config: { school: e.student.school.trim() || undefined }, requires_proof: e.student.requiresProof });
  if (e.member.enabled)
    out.push({ kind: "member", label: e.member.club.trim() ? `Members of ${e.member.club.trim()}` : "Club members", config: { club: e.member.club.trim() || undefined }, requires_proof: e.member.requiresProof });
  if (e.age.enabled) {
    const { minAge, maxAge } = e.age;
    const label = minAge != null && maxAge != null ? `Age ${minAge}–${maxAge}` : minAge != null ? `Age ${minAge}+` : `Age ${maxAge} and under`;
    out.push({ kind: "age", label, config: { minAge: minAge ?? undefined, maxAge: maxAge ?? undefined }, requires_proof: e.age.requiresProof });
  }
  if (e.gender.enabled) {
    const names = e.gender.genders.map((g) => ({ male: "Men", female: "Women", mixed: "Mixed" })[g]);
    out.push({ kind: "gender", label: `Category: ${names.join(", ")}`, config: { genders: e.gender.genders }, requires_proof: e.gender.requiresProof });
  }
  for (const c of e.custom) out.push({ kind: "custom", label: c.label.trim(), config: { description: c.description.trim() }, requires_proof: c.requiresProof });
  return out;
}

export function divisionCriteria(d: DivisionInput) {
  const batches = d.batches
    .split(/[,\s]+/)
    .map((x) => parseInt(x, 10))
    .filter((n) => Number.isFinite(n));
  return {
    gender: d.gender || null,
    minAge: d.minAge ?? undefined,
    maxAge: d.maxAge ?? undefined,
    skill: d.skill.trim() || undefined,
    batches: batches.length ? batches : undefined,
  };
}

export function divisionFromRow(row: { id?: string; name: string; criteria: unknown }): DivisionInput {
  const c = (row.criteria ?? {}) as { gender?: string | null; minAge?: number; maxAge?: number; skill?: string; batches?: number[] };
  return {
    id: row.id,
    name: row.name,
    gender: (DIVISION_GENDERS as readonly string[]).includes(c.gender ?? "") ? ((c.gender ?? "") as DivisionInput["gender"]) : "",
    minAge: c.minAge ?? null,
    maxAge: c.maxAge ?? null,
    skill: c.skill ?? "",
    batches: (c.batches ?? []).join(", "),
  };
}

/** competitions.rules jsonb from the form (see CompetitionRules in @/lib/data/competition). */
export function competitionRulesFromInput(c: CompetitionInput, existing: Record<string, unknown> = {}) {
  const rules: Record<string, unknown> = {
    ...existing,
    rounds: c.rounds,
    matchMinutes: c.matchMinutes,
    restMinutes: c.restMinutes,
    rosterMin: c.rosterMin,
    rosterMax: c.rosterMax,
    standings: { pointsWin: c.pointsWin, pointsDraw: c.pointsDraw, pointsLoss: c.pointsLoss, tiebreakers: c.tiebreakers },
  };
  for (const k of ["groupCount", "qualifiersPerGroup", "playoffTeams", "playoffFormat", "thirdPlaceMatch", "grandFinalReset"]) delete rules[k];
  if (c.format === "single_elimination") rules.thirdPlaceMatch = c.thirdPlaceMatch;
  if (c.format === "double_elimination") rules.grandFinalReset = c.grandFinalReset;
  if (c.format === "groups_playoffs") Object.assign(rules, { groupCount: c.groupCount, qualifiersPerGroup: c.qualifiersPerGroup });
  if (c.format === "league_playoffs") rules.playoffTeams = c.playoffTeams;
  if (c.format === "groups_playoffs" || c.format === "league_playoffs") {
    Object.assign(rules, { playoffFormat: c.playoffFormat, thirdPlaceMatch: c.thirdPlaceMatch, grandFinalReset: c.grandFinalReset });
  }
  return rules;
}

/** Inverse of competitionRulesFromInput for edit forms. */
export function competitionInputFromRow(
  sportKey: SportKey,
  row: {
    name: string; entrant_type: CompetitionInput["entrantType"]; format: CompetitionInput["format"]; rules: unknown; rules_text: string;
    registration_deadline: string | null; starts_on: string | null; ends_on: string | null;
  },
  divisions: { id?: string; name: string; criteria: unknown }[],
  isoToLocal: (iso: string | null) => string,
): CompetitionInput {
  const d = defaultCompetition(sportKey, row.name);
  const r = (row.rules ?? {}) as Record<string, unknown>;
  const st = (r.standings ?? {}) as Record<string, unknown>;
  const num = (v: unknown, fb: number) => (typeof v === "number" && Number.isFinite(v) ? v : fb);
  return {
    ...d,
    name: row.name,
    entrantType: row.entrant_type,
    format: row.format,
    rounds: num(r.rounds, d.rounds),
    groupCount: num(r.groupCount, d.groupCount),
    qualifiersPerGroup: num(r.qualifiersPerGroup, d.qualifiersPerGroup),
    playoffTeams: num(r.playoffTeams, d.playoffTeams),
    playoffFormat: r.playoffFormat === "double_elimination" ? "double_elimination" : "single_elimination",
    thirdPlaceMatch: typeof r.thirdPlaceMatch === "boolean" ? r.thirdPlaceMatch : d.thirdPlaceMatch,
    grandFinalReset: typeof r.grandFinalReset === "boolean" ? r.grandFinalReset : d.grandFinalReset,
    pointsWin: num(st.pointsWin, d.pointsWin),
    pointsDraw: num(st.pointsDraw, d.pointsDraw),
    pointsLoss: num(st.pointsLoss, d.pointsLoss),
    tiebreakers: Array.isArray(st.tiebreakers) && st.tiebreakers.length ? (st.tiebreakers as Tiebreaker[]).filter((t) => (TIEBREAKERS as readonly string[]).includes(t)) : d.tiebreakers,
    rosterMin: num(r.rosterMin, d.rosterMin),
    rosterMax: num(r.rosterMax, d.rosterMax),
    matchMinutes: num(r.matchMinutes, d.matchMinutes),
    restMinutes: num(r.restMinutes, d.restMinutes),
    registrationDeadline: isoToLocal(row.registration_deadline),
    startsOn: row.starts_on ?? "",
    endsOn: row.ends_on ?? "",
    divisions: divisions.map(divisionFromRow),
    rulesText: row.rules_text ?? "",
  };
}

/** Sport config as stored in sports.config (empty select values are dropped). */
export function cleanSportConfig(key: SportKey, config: Record<string, unknown>) {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(config)) {
    if (v === "" || v === undefined) continue;
    out[k] = v;
  }
  if (key === "custom") {
    // parse once so stored values are always well-formed for the scoring console
    return getSportModule("custom").parseConfig(out) as Record<string, unknown>;
  }
  return out;
}

/** create_league(p jsonb) payload. `tzOffset` converts datetime-local values (league time zone). */
export function buildCreateLeaguePayload(s: WizardState, publish: boolean, tzOffset = 480) {
  return {
    name: s.identity.name.trim(),
    organizer_name: s.identity.organizerName.trim(),
    description: s.identity.description.trim(),
    logo_url: s.identity.logoUrl,
    cover_url: s.identity.coverUrl,
    primary_color: s.identity.primaryColor,
    secondary_color: s.identity.secondaryColor,
    location: s.identity.location.trim(),
    visibility: s.identity.visibility,
    category_key: s.category.key ?? "",
    category_label: s.category.label.trim(),
    business_model: s.business.model,
    sponsorship_enabled: s.business.sponsorshipEnabled,
    publish,
    settings: s.admin.settings,
    eligibility: eligibilityToRules(s.eligibility),
    sports: s.sports.map((sp) => ({
      sport_key: sp.key,
      name: sp.name.trim(),
      config: cleanSportConfig(sp.key, sp.key === "custom" ? { ...sp.config, sportName: sp.name.trim() } : sp.config),
      competitions: sp.competitions.map((c) => ({
        name: c.name.trim(),
        entrant_type: c.entrantType,
        format: c.format,
        rules: competitionRulesFromInput(c),
        rules_text: c.rulesText,
        registration_deadline: c.registrationDeadline ? localInputToIso(c.registrationDeadline, tzOffset) : "",
        starts_on: c.startsOn,
        ends_on: c.endsOn,
        divisions: c.divisions.map((d) => ({ name: d.name.trim(), criteria: divisionCriteria(d) })),
      })),
    })),
    venues: s.venues.map((v) => ({ name: v.name.trim(), address: v.address.trim(), courts: v.courts.map((c) => c.trim()) })),
    documents: s.admin.waiver.enabled ? [{ kind: "waiver", title: s.admin.waiver.title.trim(), body: s.admin.waiver.body, required: true }] : [],
  };
}
