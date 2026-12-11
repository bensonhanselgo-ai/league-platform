"use client";
import * as React from "react";
import { Archive, Eye, EyeOff, Loader2, Pencil, Plus, Rocket, Save, Trash2, Undo2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input, Select, Textarea } from "@/components/ui/input";
import { Field } from "@/components/ui/label";
import {
  deleteEligibilityRule,
  saveEligibilityRule,
  setLeagueStatus,
  updateClassification,
  updateIdentity,
  updateSettings,
} from "@/app/manage/[slug]/settings/actions";
import { BrandingFields } from "./branding-fields";
import { ConfirmActionButton, useActionRunner } from "./competition-dialogs";
import { ChoiceCard, NumberInput, Toggle } from "./form-bits";
import { BUSINESS_MODEL_OPTIONS, ELIGIBILITY_KIND_LABEL, VISIBILITY_OPTIONS, type BusinessModel, type EligibilityKind, type Visibility } from "./labels";
import { identitySchema, type IdentityInput, type SettingsInput } from "./league-schema";

export type RuleRow = { id: string; kind: EligibilityKind; label: string; config: Record<string, unknown>; requires_proof: boolean; enabled: boolean; pending: number };

export function IdentitySettings({ slug, leagueId, initial }: { slug: string; leagueId: string; initial: IdentityInput }) {
  const [value, setValue] = React.useState(initial);
  const [errors, setErrors] = React.useState<Record<string, string>>({});
  const { run, pending } = useActionRunner();
  return (
    <Card>
      <CardHeader>
        <CardTitle>Identity & branding</CardTitle>
        <CardDescription>Shown on the public portal, the console and in documents.</CardDescription>
      </CardHeader>
      <CardContent>
        <BrandingFields value={value} onChange={(p) => setValue((v) => ({ ...v, ...p }))} errors={errors} uploadPrefix={leagueId} showVisibility={false} />
      </CardContent>
      <CardFooter>
        <Button
          disabled={pending}
          onClick={() => {
            const r = identitySchema.safeParse(value);
            if (!r.success) {
              const e: Record<string, string> = {};
              for (const i of r.error.issues) e["identity." + i.path.join(".")] ??= i.message;
              setErrors(e);
              return;
            }
            setErrors({});
            void run(() => updateIdentity(slug, value));
          }}
        >
          {pending ? <Loader2 className="animate-spin" /> : <Save />} Save branding
        </Button>
      </CardFooter>
    </Card>
  );
}

export function ClassificationSettings({
  slug,
  presets,
  initial,
}: {
  slug: string;
  presets: { key: string; label: string }[];
  initial: { categoryKey: string | null; categoryLabel: string; businessModel: BusinessModel; sponsorshipEnabled: boolean; visibility: Visibility };
}) {
  const [v, setV] = React.useState(initial);
  const { run, pending } = useActionRunner();
  return (
    <Card>
      <CardHeader>
        <CardTitle>Category, business model & visibility</CardTitle>
        <CardDescription>These are independent: e.g. an alumni league can be sponsored and unlisted.</CardDescription>
      </CardHeader>
      <CardContent className="grid gap-5">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Category preset" htmlFor="st-cat">
            <Select
              id="st-cat"
              value={v.categoryKey ?? ""}
              onChange={(e) => {
                const p = presets.find((x) => x.key === e.target.value);
                setV({ ...v, categoryKey: e.target.value || null, categoryLabel: p && p.key !== "custom" ? p.label : v.categoryLabel });
              }}
            >
              <option value="">None</option>
              {presets.map((p) => (
                <option key={p.key} value={p.key}>
                  {p.label}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Category label" htmlFor="st-catl">
            <Input id="st-catl" value={v.categoryLabel} onChange={(e) => setV({ ...v, categoryLabel: e.target.value })} />
          </Field>
        </div>
        <fieldset>
          <legend className="mb-2 text-sm font-medium">Business model</legend>
          <div className="grid gap-2 sm:grid-cols-2">
            {BUSINESS_MODEL_OPTIONS.map((o) => (
              <ChoiceCard key={o.value} name="st-bm" value={o.value} selected={v.businessModel === o.value} onSelect={() => setV({ ...v, businessModel: o.value })} title={o.label} description={o.help} />
            ))}
          </div>
        </fieldset>
        <Toggle id="st-sp" checked={v.sponsorshipEnabled} onChange={(x) => setV({ ...v, sponsorshipEnabled: x })} label="Sponsorship sections" help="Sponsor management and sponsor placements on the portal." />
        <fieldset>
          <legend className="mb-2 text-sm font-medium">Visibility</legend>
          <div className="grid gap-2 sm:grid-cols-3">
            {VISIBILITY_OPTIONS.map((o) => (
              <ChoiceCard key={o.value} name="st-vis" value={o.value} selected={v.visibility === o.value} onSelect={() => setV({ ...v, visibility: o.value })} title={o.label} description={o.help} />
            ))}
          </div>
        </fieldset>
      </CardContent>
      <CardFooter>
        <Button disabled={pending} onClick={() => run(() => updateClassification(slug, v))}>
          {pending ? <Loader2 className="animate-spin" /> : <Save />} Save
        </Button>
      </CardFooter>
    </Card>
  );
}

export function PublishSettings({ slug, status }: { slug: string; status: "draft" | "published" | "archived" }) {
  const { run, pending } = useActionRunner();
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          Publishing <Badge variant={status === "published" ? "success" : status === "draft" ? "warning" : "secondary"}>{status}</Badge>
        </CardTitle>
        <CardDescription>Drafts are visible to staff only. Published leagues follow the visibility setting above.</CardDescription>
      </CardHeader>
      <CardFooter className="flex-wrap">
        {status !== "published" ? (
          <Button variant="brand" disabled={pending} onClick={() => run(() => setLeagueStatus(slug, "published"))}>
            {pending ? <Loader2 className="animate-spin" /> : <Rocket />} Publish
          </Button>
        ) : (
          <Button variant="outline" disabled={pending} onClick={() => run(() => setLeagueStatus(slug, "draft"))}>
            {pending ? <Loader2 className="animate-spin" /> : <EyeOff />} Unpublish (back to draft)
          </Button>
        )}
      </CardFooter>
    </Card>
  );
}

const SETTING_TOGGLES: { key: Exclude<keyof SettingsInput, "minRestMinutes">; label: string; help: string }[] = [
  { key: "requireWaiverBeforePlay", label: "Require signed waiver before playing", help: "Players aren't cleared to play until they sign all required documents." },
  { key: "captainsCanCreateTeams", label: "Captains can create teams", help: "Otherwise only staff create teams." },
  { key: "publicShowsRosters", label: "Show rosters publicly", help: "Team rosters on the public portal." },
  { key: "publicShowsPlayerStats", label: "Show player statistics publicly", help: "Player names in box scores and leaderboards." },
  { key: "scorekeepersCanFinalize", label: "Scorekeepers can finalize results", help: "Otherwise an organizer confirms each result." },
];

export function SettingsToggles({ slug, initial }: { slug: string; initial: SettingsInput }) {
  const [v, setV] = React.useState(initial);
  const { run, pending } = useActionRunner();
  return (
    <Card>
      <CardHeader>
        <CardTitle>League rules & permissions</CardTitle>
      </CardHeader>
      <CardContent className="grid gap-1 sm:grid-cols-2">
        {SETTING_TOGGLES.map((t) => (
          <Toggle key={t.key} id={`st-${t.key}`} checked={v[t.key]} onChange={(x) => setV({ ...v, [t.key]: x })} label={t.label} help={t.help} />
        ))}
        <Field label="Minimum rest between a player's matches (minutes)" htmlFor="st-rest" className="mt-2 max-w-xs">
          <NumberInput id="st-rest" min={0} value={v.minRestMinutes} onChange={(x) => setV({ ...v, minRestMinutes: x ?? 0 })} />
        </Field>
      </CardContent>
      <CardFooter>
        <Button disabled={pending} onClick={() => run(() => updateSettings(slug, v))}>
          {pending ? <Loader2 className="animate-spin" /> : <Save />} Save settings
        </Button>
      </CardFooter>
    </Card>
  );
}

type RuleForm = { id: string | null; kind: EligibilityKind; label: string; config: Record<string, unknown>; requiresProof: boolean; enabled: boolean };

function describeConfig(kind: EligibilityKind, c: Record<string, unknown>) {
  const parts: string[] = [];
  if (kind === "graduation_batch") parts.push(`Batches ${c.minBatch ?? "any"}–${c.maxBatch ?? "any"}`);
  if (kind === "age") parts.push(`Age ${c.minAge ?? "any"}–${c.maxAge ?? "any"}`);
  if (kind === "gender" && Array.isArray(c.genders)) parts.push((c.genders as string[]).join(", "));
  for (const k of ["school", "company", "domain", "club", "description"]) if (c[k]) parts.push(String(c[k]));
  return parts.join(" · ");
}

export function EligibilitySettings({ slug, rules }: { slug: string; rules: RuleRow[] }) {
  const [form, setForm] = React.useState<RuleForm | null>(null);
  const { run, pending } = useActionRunner();
  const cfg = (k: string) => (form?.config[k] ?? "") as string | number;
  const setCfg = (k: string, val: unknown) => form && setForm({ ...form, config: { ...form.config, [k]: val } });
  return (
    <Card>
      <CardHeader className="flex-row items-start gap-2">
        <div className="flex-1">
          <CardTitle>Eligibility rules</CardTitle>
          <CardDescription>Players must satisfy every enabled rule. Rules that require proof are reviewed under Eligibility.</CardDescription>
        </div>
        <Button size="sm" variant="outline" onClick={() => setForm({ id: null, kind: "custom", label: "", config: {}, requiresProof: true, enabled: true })}>
          <Plus /> Add rule
        </Button>
      </CardHeader>
      <CardContent className="grid gap-2">
        {rules.length === 0 ? <p className="text-sm text-muted-foreground">No rules — the league is open to everyone.</p> : null}
        {rules.map((r) => (
          <div key={r.id} className="flex flex-wrap items-center gap-2 rounded-lg border p-3">
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-medium">{r.label}</span>
                <Badge variant="outline">{ELIGIBILITY_KIND_LABEL[r.kind]}</Badge>
                {r.requires_proof ? <Badge variant="warning">Proof & review</Badge> : null}
                {!r.enabled ? <Badge variant="secondary">Disabled</Badge> : null}
                {r.pending ? <Badge variant="warning">{r.pending} pending</Badge> : null}
              </div>
              {describeConfig(r.kind, r.config) ? <div className="text-xs text-muted-foreground">{describeConfig(r.kind, r.config)}</div> : null}
            </div>
            <Button size="sm" variant="ghost" disabled={pending} onClick={() => run(() => saveEligibilityRule(slug, r.id, { kind: r.kind, label: r.label, config: r.config, requiresProof: r.requires_proof, enabled: !r.enabled }))}>
              {r.enabled ? <EyeOff /> : <Eye />} {r.enabled ? "Disable" : "Enable"}
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setForm({ id: r.id, kind: r.kind, label: r.label, config: r.config, requiresProof: r.requires_proof, enabled: r.enabled })}>
              <Pencil /> Edit
            </Button>
            <ConfirmActionButton size="icon-sm" variant="ghost" aria-label={`Delete ${r.label}`} action={() => deleteEligibilityRule(slug, r.id)} confirm={`Delete “${r.label}”? Submitted proofs for this rule are deleted too.`}>
              <Trash2 />
            </ConfirmActionButton>
          </div>
        ))}
      </CardContent>
      <Dialog open={!!form} onOpenChange={(o) => !o && setForm(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{form?.id ? "Edit rule" : "Add eligibility rule"}</DialogTitle>
            <DialogDescription>Rules combine: players must meet all enabled rules.</DialogDescription>
          </DialogHeader>
          {form ? (
            <div className="grid gap-3">
              <Field label="Kind" htmlFor="er-kind">
                <Select id="er-kind" value={form.kind} onChange={(e) => setForm({ ...form, kind: e.target.value as EligibilityKind, config: {} })}>
                  {(Object.keys(ELIGIBILITY_KIND_LABEL) as EligibilityKind[]).map((k) => (
                    <option key={k} value={k}>
                      {ELIGIBILITY_KIND_LABEL[k]}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Label" htmlFor="er-label" hint="Shown to players, e.g. “Verified alumni of SLA”.">
                <Input id="er-label" value={form.label} onChange={(e) => setForm({ ...form, label: e.target.value })} />
              </Field>
              {form.kind === "alumni" || form.kind === "student" ? (
                <Field label="School">
                  <Input value={cfg("school")} onChange={(e) => setCfg("school", e.target.value)} />
                </Field>
              ) : null}
              {form.kind === "member" ? (
                <Field label="Club / association">
                  <Input value={cfg("club")} onChange={(e) => setCfg("club", e.target.value)} />
                </Field>
              ) : null}
              {form.kind === "employee" ? (
                <div className="grid grid-cols-2 gap-3">
                  <Field label="Company">
                    <Input value={cfg("company")} onChange={(e) => setCfg("company", e.target.value)} />
                  </Field>
                  <Field label="Email domain">
                    <Input value={cfg("domain")} onChange={(e) => setCfg("domain", e.target.value.replace(/^@/, ""))} />
                  </Field>
                </div>
              ) : null}
              {form.kind === "graduation_batch" || form.kind === "age" ? (
                <div className="grid grid-cols-2 gap-3">
                  {(form.kind === "age" ? ["minAge", "maxAge"] : ["minBatch", "maxBatch"]).map((k) => (
                    <Field key={k} label={{ minAge: "Minimum age", maxAge: "Maximum age", minBatch: "Earliest batch", maxBatch: "Latest batch" }[k]!}>
                      <NumberInput value={(form.config[k] as number | undefined) ?? null} onChange={(x) => setCfg(k, x)} />
                    </Field>
                  ))}
                </div>
              ) : null}
              {form.kind === "gender" ? (
                <div className="flex gap-3">
                  {["male", "female", "mixed"].map((g) => {
                    const list = (form.config.genders as string[] | undefined) ?? [];
                    return (
                      <label key={g} className="flex items-center gap-2 text-sm">
                        <input type="checkbox" className="size-4 accent-[var(--primary)]" checked={list.includes(g)} onChange={(e) => setCfg("genders", e.target.checked ? [...list, g] : list.filter((x) => x !== g))} />
                        {{ male: "Men", female: "Women", mixed: "Mixed" }[g]}
                      </label>
                    );
                  })}
                </div>
              ) : null}
              {form.kind === "custom" ? (
                <Field label="Description">
                  <Textarea rows={3} value={cfg("description")} onChange={(e) => setCfg("description", e.target.value)} />
                </Field>
              ) : null}
              <Toggle id="er-proof" checked={form.requiresProof} onChange={(x) => setForm({ ...form, requiresProof: x })} label="Requires proof / staff review" />
              <Toggle id="er-enabled" checked={form.enabled} onChange={(x) => setForm({ ...form, enabled: x })} label="Enabled" />
            </div>
          ) : null}
          <DialogFooter>
            <Button variant="outline" onClick={() => setForm(null)}>
              Cancel
            </Button>
            <Button
              disabled={pending || !form}
              onClick={() => form && run(() => saveEligibilityRule(slug, form.id, { kind: form.kind, label: form.label || ELIGIBILITY_KIND_LABEL[form.kind], config: form.config, requiresProof: form.requiresProof, enabled: form.enabled }), { onOk: () => setForm(null) })}
            >
              {pending ? <Loader2 className="animate-spin" /> : null} Save rule
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  );
}

export function DangerZone({ slug, status, name }: { slug: string; status: "draft" | "published" | "archived"; name: string }) {
  return (
    <Card className="border-destructive/40">
      <CardHeader>
        <CardTitle className="text-destructive">Danger zone</CardTitle>
        <CardDescription>Archiving hides the league from the directory and stops registration. Results and history are kept; you can restore it later.</CardDescription>
      </CardHeader>
      <CardFooter>
        {status === "archived" ? (
          <ConfirmActionButton variant="outline" action={() => setLeagueStatus(slug, "draft")} confirm={`Restore ${name} as a draft?`}>
            <Undo2 /> Restore league
          </ConfirmActionButton>
        ) : (
          <ConfirmActionButton variant="destructive" action={() => setLeagueStatus(slug, "archived")} confirm={`Archive ${name}? Players will no longer be able to register.`}>
            <Archive /> Archive league
          </ConfirmActionButton>
        )}
      </CardFooter>
    </Card>
  );
}
