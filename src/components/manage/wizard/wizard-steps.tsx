"use client";
import * as React from "react";
import { Building2, ChevronDown, Plus, Sparkles, Trash2 } from "lucide-react";
import { SPORT_PRESETS, type SportKey } from "@/lib/sports";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input, Select, Textarea } from "@/components/ui/input";
import { Field } from "@/components/ui/label";
import { Alert } from "@/components/ui/misc";
import { SportIcon } from "@/components/league/sport-icon";
import { BrandingFields, BrandPreview } from "../branding-fields";
import { CompetitionFields } from "../competition-fields";
import { ChoiceCard, FieldError, NumberInput, SectionTitle, Toggle } from "../form-bits";
import { SportConfigForm } from "../sport-config-form";
import {
  BUSINESS_MODEL_OPTIONS,
  ELIGIBILITY_KIND_LABEL,
  ENTRANT_LABEL,
  FORMAT_LABEL,
  STAFF_ROLE_LABEL,
  TIEBREAKER_TEXT,
  VISIBILITY_OPTIONS,
} from "../labels";
import {
  DEFAULT_SETTINGS,
  defaultCompetition,
  defaultSportConfig,
  eligibilityToRules,
  emptyEligibility,
  newUid,
  STAFF_ROLES,
  validateStep,
  WIZARD_STEPS,
  type CompetitionInput,
  type EligibilityInput,
  type FieldErrors,
  type SettingsInput,
  type SportInput,
  type WizardState,
} from "../league-schema";
import { defaultWaiverText } from "../waiver-template";
import type { CategoryPreset } from "./league-wizard";

type StepProps = {
  state: WizardState;
  update: <K extends keyof WizardState>(key: K, value: WizardState[K] | ((prev: WizardState[K]) => WizardState[K])) => void;
  setState: React.Dispatch<React.SetStateAction<WizardState>>;
  errors: FieldErrors;
};

/* ============================================================== 1 identity */
export function IdentityStep({ state, update, errors, userId }: StepProps & { userId: string }) {
  return (
    <>
      <p className="mb-5 text-sm text-muted-foreground">Name and brand your league. Colours and images are used on the public portal and the organizer console.</p>
      <BrandingFields value={state.identity} onChange={(p) => update("identity", (prev) => ({ ...prev, ...p }))} errors={errors} uploadPrefix={`users/${userId}`} />
    </>
  );
}

/* ============================================================== 2 category */
function applyPreset(s: WizardState, p: CategoryPreset): WizardState {
  const d = p.defaults ?? {};
  const eligibility = emptyEligibility();
  for (const k of d.eligibility ?? []) {
    if (k in eligibility && k !== "custom") (eligibility[k as Exclude<keyof EligibilityInput, "custom">] as { enabled: boolean }).enabled = true;
  }
  if (!(d.eligibility ?? []).length) eligibility.open.enabled = true;
  return {
    ...s,
    category: { key: p.key, label: p.key === "custom" ? (s.category.key === "custom" ? s.category.label : "") : p.label },
    business: { model: d.business_model ?? s.business.model, sponsorshipEnabled: d.sponsorship ?? s.business.sponsorshipEnabled },
    identity: { ...s.identity, visibility: d.visibility ?? s.identity.visibility },
    eligibility,
    admin: { ...s.admin, settings: { ...DEFAULT_SETTINGS, ...(d.settings ?? {}) } },
  };
}

export function CategoryStep({ state, setState, update, errors, presets }: StepProps & { presets: CategoryPreset[] }) {
  return (
    <>
      <p className="mb-5 text-sm text-muted-foreground">
        Pick the closest category. It pre-fills sensible defaults for the business model, eligibility, visibility, sponsorship and settings — you can change all of them in the next steps.
      </p>
      <fieldset>
        <legend className="sr-only">League category</legend>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {presets.map((p) => (
            <ChoiceCard
              key={p.key}
              name="category"
              value={p.key}
              selected={state.category.key === p.key}
              onSelect={() => setState((s) => applyPreset(s, p))}
              title={p.label}
              description={
                <>
                  {p.description}
                  {p.key !== "custom" ? (
                    <span className="mt-1.5 flex flex-wrap gap-1">
                      {p.defaults.business_model ? <Badge variant="outline">{BUSINESS_MODEL_OPTIONS.find((b) => b.value === p.defaults.business_model)?.label}</Badge> : null}
                      {(p.defaults.eligibility ?? []).map((k) => (
                        <Badge key={k} variant="outline">
                          {ELIGIBILITY_KIND_LABEL[k as keyof typeof ELIGIBILITY_KIND_LABEL] ?? k}
                        </Badge>
                      ))}
                      {p.defaults.visibility && p.defaults.visibility !== "public" ? <Badge variant="outline">{p.defaults.visibility}</Badge> : null}
                    </span>
                  ) : null}
                </>
              }
            />
          ))}
        </div>
      </fieldset>
      <div className="mt-5 max-w-md">
        <Field
          label={state.category.key === "custom" || !state.category.key ? "Category name" : "Category label (shown on the portal)"}
          htmlFor="cat-label"
          error={errors["category.label"]}
          hint="Rename it however you like, e.g. “Inter-barangay”."
        >
          <Input id="cat-label" value={state.category.label} onChange={(e) => update("category", (c) => ({ ...c, label: e.target.value }))} placeholder="e.g. Parish youth league" />
        </Field>
      </div>
      {state.category.key ? (
        <Alert className="mt-4" variant="success">
          <Sparkles className="mr-1 inline size-4" /> Defaults applied. Choosing another category replaces them.
        </Alert>
      ) : null}
    </>
  );
}

/* ============================================================== 3 business */
export function BusinessStep({ state, update }: StepProps) {
  const b = state.business;
  return (
    <>
      <p className="mb-5 text-sm text-muted-foreground">How is the league funded? This is independent of the category.</p>
      <fieldset>
        <legend className="sr-only">Business model</legend>
        <div className="grid gap-3 sm:grid-cols-2">
          {BUSINESS_MODEL_OPTIONS.map((o) => (
            <ChoiceCard
              key={o.value}
              name="business"
              value={o.value}
              selected={b.model === o.value}
              onSelect={() =>
                update("business", (prev) => ({
                  model: o.value,
                  // sponsorship defaults on for sponsored / commercial leagues (still editable)
                  sponsorshipEnabled: o.value === "sponsored" || o.value === "commercial" ? true : prev.model === "sponsored" || prev.model === "commercial" ? false : prev.sponsorshipEnabled,
                }))
              }
              title={o.label}
              description={o.help}
            />
          ))}
        </div>
      </fieldset>
      <div className="mt-5 rounded-lg border p-4">
        <Toggle
          checked={b.sponsorshipEnabled}
          onChange={(v) => update("business", (prev) => ({ ...prev, sponsorshipEnabled: v }))}
          label="Enable sponsorship sections"
          help="Adds sponsor management, sponsor logos on the portal, scoreboards, matches and announcements."
        />
      </div>
      <Alert className="mt-4" title="Payments are not collected in this version">
        Fees for cost-sharing or commercial leagues are handled outside the platform for now. You can describe them in the league description.
      </Alert>
    </>
  );
}

/* ============================================================== 4 eligibility */
type SimpleKind = Exclude<keyof EligibilityInput, "custom">;

function RuleCard({ kind, state, onChange, children, help }: { kind: SimpleKind; state: EligibilityInput; onChange: (p: Partial<EligibilityInput[SimpleKind]>) => void; children?: React.ReactNode; help: string }) {
  const r = state[kind];
  return (
    <div className={cn("rounded-lg border p-3 transition-colors", r.enabled && "border-primary/40 bg-primary/[0.03]")}>
      <Toggle id={`elig-${kind}`} checked={r.enabled} onChange={(v) => onChange({ enabled: v })} label={ELIGIBILITY_KIND_LABEL[kind]} help={help} />
      {r.enabled ? (
        <div className="mt-2 grid gap-3 pl-12">
          {children}
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" className="size-4 accent-[var(--primary)]" checked={r.requiresProof} onChange={(e) => onChange({ requiresProof: e.target.checked })} />
            Requires proof / staff review
          </label>
        </div>
      ) : null}
    </div>
  );
}

export function EligibilityStep({ state, update, errors }: StepProps) {
  const e = state.eligibility;
  const set = <K extends SimpleKind>(k: K) => (p: Partial<EligibilityInput[K]>) => update("eligibility", (prev) => ({ ...prev, [k]: { ...prev[k], ...p } }));
  const err = (p: string) => errors[`eligibility.${p}`];
  return (
    <>
      <p className="mb-5 text-sm text-muted-foreground">
        Combine any rules. Players must satisfy all enabled rules; rules that require proof are reviewed by staff before the player is cleared to play.
      </p>
      <FieldError error={err("open")} />
      <div className="grid gap-3 lg:grid-cols-2">
        <RuleCard kind="open" state={e} onChange={set("open")} help="Anyone can register." />
        <RuleCard kind="invited" state={e} onChange={set("invited")} help="Only people or teams you invite can join." />
        <RuleCard kind="alumni" state={e} onChange={set("alumni")} help="Graduates of a school, verified by staff.">
          <Field label="School" error={err("alumni.school")}>
            <Input value={e.alumni.school} onChange={(ev) => set("alumni")({ school: ev.target.value })} placeholder="e.g. San Lorenzo Academy" />
          </Field>
        </RuleCard>
        <RuleCard kind="graduation_batch" state={e} onChange={set("graduation_batch")} help="Restrict to graduation years; teams can be formed by batch.">
          <div className="grid grid-cols-2 gap-3">
            <Field label="Earliest batch" error={err("graduation_batch.minBatch")}>
              <NumberInput value={e.graduation_batch.minBatch} placeholder="e.g. 1980" onChange={(v) => set("graduation_batch")({ minBatch: v })} />
            </Field>
            <Field label="Latest batch" error={err("graduation_batch.maxBatch")}>
              <NumberInput value={e.graduation_batch.maxBatch} placeholder="e.g. 2024" onChange={(v) => set("graduation_batch")({ maxBatch: v })} />
            </Field>
          </div>
        </RuleCard>
        <RuleCard kind="employee" state={e} onChange={set("employee")} help="Employees of a company (e.g. verified by work email domain).">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Company" error={err("employee.company")}>
              <Input value={e.employee.company} onChange={(ev) => set("employee")({ company: ev.target.value })} placeholder="e.g. TechCorp Inc." />
            </Field>
            <Field label="Email domain" error={err("employee.domain")}>
              <Input value={e.employee.domain} onChange={(ev) => set("employee")({ domain: ev.target.value })} placeholder="techcorp.com" />
            </Field>
          </div>
        </RuleCard>
        <RuleCard kind="student" state={e} onChange={set("student")} help="Currently enrolled students.">
          <Field label="School">
            <Input value={e.student.school} onChange={(ev) => set("student")({ school: ev.target.value })} placeholder="e.g. Cebu Institute of Technology" />
          </Field>
        </RuleCard>
        <RuleCard kind="member" state={e} onChange={set("member")} help="Members of a club or association.">
          <Field label="Club / association">
            <Input value={e.member.club} onChange={(ev) => set("member")({ club: ev.target.value })} />
          </Field>
        </RuleCard>
        <RuleCard kind="age" state={e} onChange={set("age")} help="Minimum and/or maximum age on the competition start date.">
          <div className="grid grid-cols-2 gap-3">
            <Field label="Minimum age" error={err("age.minAge")}>
              <NumberInput value={e.age.minAge} min={0} onChange={(v) => set("age")({ minAge: v })} />
            </Field>
            <Field label="Maximum age" error={err("age.maxAge")}>
              <NumberInput value={e.age.maxAge} min={0} onChange={(v) => set("age")({ maxAge: v })} />
            </Field>
          </div>
        </RuleCard>
        <RuleCard kind="gender" state={e} onChange={set("gender")} help="Men's, women's or mixed categories.">
          <div className="flex flex-wrap gap-3">
            {(["male", "female", "mixed"] as const).map((g) => (
              <label key={g} className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  className="size-4 accent-[var(--primary)]"
                  checked={e.gender.genders.includes(g)}
                  onChange={(ev) => set("gender")({ genders: ev.target.checked ? [...e.gender.genders, g] : e.gender.genders.filter((x) => x !== g) })}
                />
                {{ male: "Men", female: "Women", mixed: "Mixed" }[g]}
              </label>
            ))}
          </div>
          <FieldError error={err("gender.genders")} />
        </RuleCard>
      </div>

      <div className="mt-6">
        <SectionTitle title="Custom rules" description="Anything else, e.g. “Parishioners of St. Joseph” or “Must have played in 2025”." />
        <div className="grid gap-3">
          {e.custom.map((c, i) => (
            <div key={i} className="grid gap-3 rounded-lg border p-3 sm:grid-cols-[1fr_2fr_auto]">
              <Field label="Rule" error={err(`custom.${i}.label`)}>
                <Input value={c.label} onChange={(ev) => update("eligibility", (p) => ({ ...p, custom: p.custom.map((x, j) => (j === i ? { ...x, label: ev.target.value } : x)) }))} />
              </Field>
              <Field label="Description">
                <Input value={c.description} onChange={(ev) => update("eligibility", (p) => ({ ...p, custom: p.custom.map((x, j) => (j === i ? { ...x, description: ev.target.value } : x)) }))} />
              </Field>
              <div className="flex items-end gap-3">
                <label className="flex h-10 items-center gap-2 text-sm whitespace-nowrap">
                  <input
                    type="checkbox"
                    className="size-4 accent-[var(--primary)]"
                    checked={c.requiresProof}
                    onChange={(ev) => update("eligibility", (p) => ({ ...p, custom: p.custom.map((x, j) => (j === i ? { ...x, requiresProof: ev.target.checked } : x)) }))}
                  />
                  Requires proof
                </label>
                <Button type="button" variant="ghost" size="icon" aria-label="Remove rule" onClick={() => update("eligibility", (p) => ({ ...p, custom: p.custom.filter((_, j) => j !== i) }))}>
                  <Trash2 />
                </Button>
              </div>
            </div>
          ))}
          <div>
            <Button type="button" variant="outline" size="sm" onClick={() => update("eligibility", (p) => ({ ...p, custom: [...p.custom, { label: "", description: "", requiresProof: true }] }))}>
              <Plus /> Add custom rule
            </Button>
          </div>
        </div>
      </div>
    </>
  );
}

/* ============================================================== 5 sports */
const BUILTIN = SPORT_PRESETS.filter((p) => p.key !== "custom");

function newSport(key: SportKey, name: string): SportInput {
  return { uid: newUid(), key, name, config: defaultSportConfig(key), competitions: [defaultCompetition(key, `${name} Open`)] };
}

export function SportsStep({ state, update, errors }: StepProps) {
  const toggle = (key: SportKey) => {
    const preset = SPORT_PRESETS.find((p) => p.key === key)!;
    update("sports", (prev) => (prev.some((s) => s.key === key) ? prev.filter((s) => s.key !== key) : [...prev, newSport(key, preset.name)]));
  };
  const patch = (uid: string, p: Partial<SportInput>) => update("sports", (prev) => prev.map((s) => (s.uid === uid ? { ...s, ...p } : s)));
  return (
    <>
      <p className="mb-5 text-sm text-muted-foreground">Enable one or more sports. Each sport has its own scoring rules; you can add more sports later from the console.</p>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {BUILTIN.map((p) => {
          const on = state.sports.some((s) => s.key === p.key);
          return (
            <label key={p.key} className={cn("flex cursor-pointer flex-col gap-2 rounded-xl border bg-card p-4 transition-all hover:border-primary/40 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring", on && "border-primary ring-1 ring-primary")}>
              <span className="flex items-center gap-2">
                <input type="checkbox" className="size-4 accent-[var(--primary)]" checked={on} onChange={() => toggle(p.key)} />
                <SportIcon sport={p.key} className="size-5" />
                <span className="font-medium">{p.name}</span>
              </span>
              <span className="text-xs text-muted-foreground">{p.description}</span>
            </label>
          );
        })}
      </div>
      <div className="mt-3">
        <Button type="button" variant="outline" size="sm" onClick={() => update("sports", (prev) => [...prev, newSport("custom", "")])}>
          <Plus /> Add a custom sport
        </Button>
      </div>
      <FieldError error={errors["sports"]} />

      <div className="mt-6 grid gap-4">
        {state.sports.map((s, i) => (
          <details key={s.uid} open={s.key === "custom" || state.sports.length <= 2} className="group rounded-xl border">
            <summary className="flex cursor-pointer list-none items-center gap-3 p-4">
              <SportIcon sport={s.key} className="size-5" />
              <span className="font-semibold">{s.name || "Custom sport"}</span>
              <span className="text-xs text-muted-foreground">Scoring rules</span>
              <ChevronDown className="ml-auto size-4 transition-transform group-open:rotate-180" />
            </summary>
            <div className="grid gap-4 border-t p-4">
              <div className="flex flex-wrap items-end gap-3">
                <Field label={s.key === "custom" ? "Sport name" : "Display name"} className="min-w-56 flex-1" error={errors[`sports.${i}.name`]}>
                  <Input value={s.name} placeholder={s.key === "custom" ? "e.g. Futsal, Sepak takraw, Chess" : undefined} onChange={(e) => patch(s.uid, { name: e.target.value })} />
                </Field>
                <Button type="button" variant="ghost" size="sm" onClick={() => update("sports", (prev) => prev.filter((x) => x.uid !== s.uid))}>
                  <Trash2 /> Remove sport
                </Button>
              </div>
              <SportConfigForm sportKey={s.key} value={s.config} onChange={(config) => patch(s.uid, { config })} idPrefix={`sp-${s.uid}`} />
            </div>
          </details>
        ))}
      </div>
    </>
  );
}

/* ============================================================== 6 structure */
export function StructureStep({ state, update, errors }: StepProps) {
  const showBatches = state.eligibility.alumni.enabled || state.eligibility.graduation_batch.enabled;
  const patchComp = (si: number, ci: number, p: Partial<CompetitionInput>) =>
    update("sports", (prev) => prev.map((s, i) => (i !== si ? s : { ...s, competitions: s.competitions.map((c, j) => (j === ci ? { ...c, ...p } : c)) })));
  return (
    <>
      <p className="mb-5 text-sm text-muted-foreground">Set up one or more competitions per sport — e.g. Men&apos;s Open and Women&apos;s Open — and the venues where games are played.</p>
      <div className="grid gap-8">
        {state.sports.map((s, si) => {
          const preset = SPORT_PRESETS.find((p) => p.key === s.key)!;
          return (
            <section key={s.uid} aria-label={s.name}>
              <div className="mb-3 flex items-center gap-2">
                <SportIcon sport={s.key} className="size-5" />
                <h3 className="font-display text-lg font-semibold">{s.name}</h3>
                <Badge variant="outline">{s.competitions.length} competition{s.competitions.length === 1 ? "" : "s"}</Badge>
              </div>
              <FieldError error={errors[`sports.${si}.competitions`]} />
              <div className="grid gap-3">
                {s.competitions.map((c, ci) => {
                  const prefix = `sports.${si}.competitions.${ci}.`;
                  const hasErr = Object.keys(errors).some((k) => k.startsWith(prefix));
                  return (
                    <details key={ci} open={hasErr || s.competitions.length === 1} className={cn("group rounded-xl border", hasErr && "border-destructive/50")}>
                      <summary className="flex cursor-pointer list-none flex-wrap items-center gap-2 p-4">
                        <span className="font-medium">{c.name || "Untitled competition"}</span>
                        <Badge variant="secondary">{ENTRANT_LABEL[c.entrantType]}</Badge>
                        <Badge variant="secondary">{FORMAT_LABEL[c.format]}</Badge>
                        {c.divisions.length ? <Badge variant="outline">{c.divisions.length} divisions</Badge> : null}
                        <ChevronDown className="ml-auto size-4 transition-transform group-open:rotate-180" />
                      </summary>
                      <div className="border-t p-4">
                        <CompetitionFields
                          idPrefix={`c-${s.uid}-${ci}`}
                          value={c}
                          entrantTypes={preset.entrantTypes}
                          onChange={(p) => patchComp(si, ci, p)}
                          errors={errors}
                          errorPrefix={prefix}
                          showBatches={showBatches}
                        />
                        <div className="mt-4 flex justify-end">
                          <Button type="button" variant="ghost" size="sm" onClick={() => update("sports", (prev) => prev.map((x, i) => (i !== si ? x : { ...x, competitions: x.competitions.filter((_, j) => j !== ci) })))}>
                            <Trash2 /> Remove competition
                          </Button>
                        </div>
                      </div>
                    </details>
                  );
                })}
                <div>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => update("sports", (prev) => prev.map((x, i) => (i !== si ? x : { ...x, competitions: [...x.competitions, defaultCompetition(x.key, `${x.name} ${["Open", "Division B", "Women's", "Masters", "Juniors"][x.competitions.length % 5]}`)] })))}
                  >
                    <Plus /> Add {s.name} competition
                  </Button>
                </div>
              </div>
            </section>
          );
        })}

        <section aria-label="Venues and courts">
          <SectionTitle title="Venues & courts" description="Where are games played? You can set opening hours and available dates later under Venues." />
          <div className="grid gap-3">
            {state.venues.map((v, vi) => (
              <div key={vi} className="grid gap-3 rounded-xl border p-4">
                <div className="grid gap-3 sm:grid-cols-2">
                  <Field label="Venue name" error={errors[`venues.${vi}.name`]}>
                    <Input value={v.name} placeholder="e.g. Barangay Covered Court" onChange={(e) => update("venues", (p) => p.map((x, i) => (i === vi ? { ...x, name: e.target.value } : x)))} />
                  </Field>
                  <Field label="Address">
                    <Input value={v.address} onChange={(e) => update("venues", (p) => p.map((x, i) => (i === vi ? { ...x, address: e.target.value } : x)))} />
                  </Field>
                </div>
                <div className="grid gap-2">
                  <span className="text-sm font-medium">Courts</span>
                  <div className="flex flex-wrap gap-2">
                    {v.courts.map((c, ci) => (
                      <div key={ci} className="flex items-center gap-1">
                        <Input
                          aria-label={`Court ${ci + 1} name`}
                          className="w-36"
                          value={c}
                          onChange={(e) => update("venues", (p) => p.map((x, i) => (i === vi ? { ...x, courts: x.courts.map((y, j) => (j === ci ? e.target.value : y)) } : x)))}
                        />
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-sm"
                          aria-label="Remove court"
                          disabled={v.courts.length <= 1}
                          onClick={() => update("venues", (p) => p.map((x, i) => (i === vi ? { ...x, courts: x.courts.filter((_, j) => j !== ci) } : x)))}
                        >
                          <Trash2 />
                        </Button>
                      </div>
                    ))}
                    <Button type="button" variant="outline" size="sm" className="h-10" onClick={() => update("venues", (p) => p.map((x, i) => (i === vi ? { ...x, courts: [...x.courts, `Court ${x.courts.length + 1}`] } : x)))}>
                      <Plus /> Court
                    </Button>
                  </div>
                  <FieldError error={errors[`venues.${vi}.courts`]} />
                </div>
                <div className="flex justify-end">
                  <Button type="button" variant="ghost" size="sm" onClick={() => update("venues", (p) => p.filter((_, i) => i !== vi))}>
                    <Trash2 /> Remove venue
                  </Button>
                </div>
              </div>
            ))}
            <div>
              <Button type="button" variant="outline" size="sm" onClick={() => update("venues", (p) => [...p, { name: "", address: "", courts: ["Court 1"] }])}>
                <Building2 /> Add venue
              </Button>
            </div>
          </div>
        </section>
      </div>
    </>
  );
}

/* ============================================================== 7 admin */
const SETTING_TOGGLES: { key: Exclude<keyof SettingsInput, "minRestMinutes">; label: string; help: string }[] = [
  { key: "requireWaiverBeforePlay", label: "Require signed waiver before playing", help: "Players can't be cleared to play until they sign all required documents." },
  { key: "captainsCanCreateTeams", label: "Captains can create teams", help: "Anyone eligible can create a team and register it; otherwise only staff create teams." },
  { key: "publicShowsRosters", label: "Show rosters publicly", help: "Team rosters are visible on the public portal." },
  { key: "publicShowsPlayerStats", label: "Show player statistics publicly", help: "Box scores and leaderboards include player names." },
  { key: "scorekeepersCanFinalize", label: "Scorekeepers can finalize results", help: "Otherwise a tournament organizer confirms every result." },
];

export function AdminStep({ state, update, errors }: StepProps) {
  const a = state.admin;
  const setSettings = (p: Partial<SettingsInput>) => update("admin", (prev) => ({ ...prev, settings: { ...prev.settings, ...p } }));
  const setWaiver = (p: Partial<WizardState["admin"]["waiver"]>) => update("admin", (prev) => ({ ...prev, waiver: { ...prev.waiver, ...p } }));
  return (
    <div className="grid gap-8">
      <section>
        <SectionTitle title="League settings" />
        <div className="grid gap-1 sm:grid-cols-2">
          {SETTING_TOGGLES.map((t) => (
            <Toggle key={t.key} id={`set-${t.key}`} checked={a.settings[t.key]} onChange={(v) => setSettings({ [t.key]: v })} label={t.label} help={t.help} />
          ))}
        </div>
        <div className="mt-3 max-w-xs">
          <Field label="Minimum rest between a player's matches (minutes)" htmlFor="set-rest" error={errors["admin.settings.minRestMinutes"]} hint="Used by conflict checks across sports.">
            <NumberInput id="set-rest" min={0} value={a.settings.minRestMinutes} onChange={(v) => setSettings({ minRestMinutes: v ?? 0 })} />
          </Field>
        </div>
      </section>

      <section>
        <SectionTitle title="Waiver" description="Players sign it electronically (drawn or typed signature). Every edit creates a new version that must be re-signed." />
        <Toggle id="waiver-on" checked={a.waiver.enabled} onChange={(v) => setWaiver({ enabled: v })} label="Include a liability waiver & data privacy consent" />
        <FieldError error={errors["admin.waiver.enabled"]} />
        {a.waiver.enabled ? (
          <div className="mt-3 grid gap-3">
            <Field label="Title" htmlFor="waiver-title" error={errors["admin.waiver.title"]}>
              <Input id="waiver-title" value={a.waiver.title} onChange={(e) => setWaiver({ title: e.target.value })} />
            </Field>
            <Field label="Waiver text" htmlFor="waiver-body" error={errors["admin.waiver.body"]}>
              <Textarea id="waiver-body" rows={14} className="font-mono text-xs leading-relaxed" value={a.waiver.body} onChange={(e) => setWaiver({ body: e.target.value })} />
            </Field>
            <div>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setWaiver({ body: defaultWaiverText(state.identity.name, state.identity.organizerName || state.identity.name) })}
              >
                Reset to the default text
              </Button>
            </div>
          </div>
        ) : null}
      </section>

      <section>
        <SectionTitle title="Invite staff" description="Invitations are created with the league; invitees accept from their dashboard after signing in with that email." />
        <div className="grid gap-2">
          {a.invites.map((inv, i) => (
            <div key={i} className="grid gap-2 sm:grid-cols-[1fr_220px_auto]">
              <div>
                <Input
                  type="email"
                  aria-label="Email"
                  placeholder="name@example.com"
                  value={inv.email}
                  aria-invalid={!!errors[`admin.invites.${i}.email`]}
                  onChange={(e) => update("admin", (p) => ({ ...p, invites: p.invites.map((x, j) => (j === i ? { ...x, email: e.target.value.trim() } : x)) }))}
                />
                <FieldError error={errors[`admin.invites.${i}.email`]} />
              </div>
              <Select aria-label="Role" value={inv.role} onChange={(e) => update("admin", (p) => ({ ...p, invites: p.invites.map((x, j) => (j === i ? { ...x, role: e.target.value as (typeof STAFF_ROLES)[number] } : x)) }))}>
                {STAFF_ROLES.map((r) => (
                  <option key={r} value={r}>
                    {STAFF_ROLE_LABEL[r]}
                  </option>
                ))}
              </Select>
              <Button type="button" variant="ghost" size="icon" aria-label="Remove invite" onClick={() => update("admin", (p) => ({ ...p, invites: p.invites.filter((_, j) => j !== i) }))}>
                <Trash2 />
              </Button>
            </div>
          ))}
          <div>
            <Button type="button" variant="outline" size="sm" onClick={() => update("admin", (p) => ({ ...p, invites: [...p.invites, { email: "", role: "tournament_organizer" }] }))}>
              <Plus /> Add staff member
            </Button>
          </div>
        </div>
      </section>
    </div>
  );
}

/* ============================================================== summary */
function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid gap-1 py-2 sm:grid-cols-[180px_1fr]">
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd className="text-sm">{children}</dd>
    </div>
  );
}

function SummarySection({ title, step, onEdit, invalid, children }: { title: string; step: number; onEdit: (s: number) => void; invalid: boolean; children: React.ReactNode }) {
  return (
    <section className={cn("rounded-xl border p-4", invalid && "border-destructive/50")}>
      <div className="mb-1 flex items-center gap-2">
        <h3 className="font-semibold">{title}</h3>
        {invalid ? <Badge variant="destructive">Needs attention</Badge> : null}
        <Button type="button" variant="link" size="sm" className="ml-auto h-auto p-0" onClick={() => onEdit(step)}>
          Edit
        </Button>
      </div>
      <dl className="divide-y">{children}</dl>
    </section>
  );
}

export function SummaryStep({ state, onEdit, presets }: StepProps & { onEdit: (s: number) => void; presets: CategoryPreset[] }) {
  const inval = (i: number) => Object.keys(validateStep(i, state)).length > 0;
  const rules = eligibilityToRules(state.eligibility);
  const preset = presets.find((p) => p.key === state.category.key);
  const s = state.admin.settings;
  const idx = (k: (typeof WIZARD_STEPS)[number]["key"]) => WIZARD_STEPS.findIndex((x) => x.key === k);
  return (
    <div className="grid gap-4">
      <p className="text-sm text-muted-foreground">Review everything below. Save as a draft to keep it private to staff, or publish to open the portal ({VISIBILITY_OPTIONS.find((v) => v.value === state.identity.visibility)?.label.toLowerCase()}).</p>
      <BrandPreview value={state.identity} />
      <SummarySection title="Identity" step={idx("identity")} onEdit={onEdit} invalid={inval(idx("identity"))}>
        <Row label="Name">{state.identity.name || "—"}</Row>
        <Row label="Organizer">{state.identity.organizerName || "—"}</Row>
        <Row label="Location">{state.identity.location || "—"}</Row>
        <Row label="Visibility">{VISIBILITY_OPTIONS.find((v) => v.value === state.identity.visibility)?.label}</Row>
        <Row label="Colours">
          <span className="inline-flex items-center gap-2">
            <span className="size-4 rounded border" style={{ background: state.identity.primaryColor }} /> {state.identity.primaryColor}
            <span className="ml-2 size-4 rounded border" style={{ background: state.identity.secondaryColor }} /> {state.identity.secondaryColor}
          </span>
        </Row>
      </SummarySection>
      <SummarySection title="Category & business model" step={idx("category")} onEdit={onEdit} invalid={inval(idx("category")) || inval(idx("business"))}>
        <Row label="Category">
          {state.category.label || "—"} {preset && preset.label !== state.category.label ? <span className="text-muted-foreground">(based on {preset.label})</span> : null}
        </Row>
        <Row label="Business model">{BUSINESS_MODEL_OPTIONS.find((b) => b.value === state.business.model)?.label}</Row>
        <Row label="Sponsorship">{state.business.sponsorshipEnabled ? "Enabled" : "Off"}</Row>
      </SummarySection>
      <SummarySection title="Eligibility" step={idx("eligibility")} onEdit={onEdit} invalid={inval(idx("eligibility"))}>
        {rules.length ? (
          rules.map((r, i) => (
            <Row key={i} label={ELIGIBILITY_KIND_LABEL[r.kind]}>
              {r.label}
              {r.kind === "custom" && r.config.description ? <span className="text-muted-foreground"> — {String(r.config.description)}</span> : null}
              {r.requires_proof ? <Badge variant="warning" className="ml-2">Proof & review</Badge> : null}
            </Row>
          ))
        ) : (
          <Row label="Rules">None</Row>
        )}
      </SummarySection>
      <SummarySection title="Sports & competitions" step={idx("structure")} onEdit={onEdit} invalid={inval(idx("sports")) || inval(idx("structure"))}>
        {state.sports.map((sp) => (
          <Row key={sp.uid} label={sp.name}>
            <ul className="grid gap-1.5">
              {sp.competitions.map((c, i) => (
                <li key={i}>
                  <span className="font-medium">{c.name}</span> — {ENTRANT_LABEL[c.entrantType]}, {FORMAT_LABEL[c.format]}
                  {c.divisions.length ? `, divisions: ${c.divisions.map((d) => d.name).join(", ")}` : ""}
                  <div className="text-xs text-muted-foreground">
                    Win/draw/loss {c.pointsWin}/{c.pointsDraw}/{c.pointsLoss} · tiebreakers: {c.tiebreakers.map((t) => TIEBREAKER_TEXT[t]).join(" → ")} · roster {c.rosterMin}–{c.rosterMax} · {c.matchMinutes} min matches
                    {c.startsOn ? ` · ${c.startsOn}${c.endsOn ? ` to ${c.endsOn}` : ""}` : ""}
                  </div>
                </li>
              ))}
              {!sp.competitions.length ? <li className="text-destructive">No competitions</li> : null}
            </ul>
          </Row>
        ))}
        <Row label="Venues">{state.venues.length ? state.venues.map((v) => `${v.name} (${v.courts.length} court${v.courts.length === 1 ? "" : "s"})`).join(", ") : "None yet — add later under Venues"}</Row>
      </SummarySection>
      <SummarySection title="Administration" step={idx("admin")} onEdit={onEdit} invalid={inval(idx("admin"))}>
        <Row label="Settings">
          <ul className="grid gap-0.5">
            {SETTING_TOGGLES.map((t) => (
              <li key={t.key}>
                {s[t.key] ? "✓" : "✗"} {t.label}
              </li>
            ))}
            <li>Minimum rest: {s.minRestMinutes} min</li>
          </ul>
        </Row>
        <Row label="Waiver">{state.admin.waiver.enabled ? `${state.admin.waiver.title} (${state.admin.waiver.body.length.toLocaleString()} characters)` : "None"}</Row>
        <Row label="Staff invites">{state.admin.invites.length ? state.admin.invites.map((i) => `${i.email} (${STAFF_ROLE_LABEL[i.role]})`).join(", ") : "None"}</Row>
      </SummarySection>
    </div>
  );
}
