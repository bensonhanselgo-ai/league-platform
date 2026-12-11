"use client";
import * as React from "react";
import { Pencil, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox, Input, Select, Textarea } from "@/components/ui/input";
import { Field } from "@/components/ui/label";
import type { ActionResult } from "@/lib/utils";
import { FormDialog } from "./action-ui";
import { FileUpload } from "./file-upload";
import { PLACEMENT_LABEL, SPONSOR_TIERS, TIER_LABEL } from "./labels";

type Act = (fd: FormData) => Promise<ActionResult>;

export type SponsorValues = {
  name: string;
  logo_url: string | null;
  website_url: string | null;
  social_links: { label: string; url: string }[];
  tier: (typeof SPONSOR_TIERS)[number];
  description: string;
  sort_order: number;
  active: boolean;
};

const trigger = (edit: boolean, label: string) =>
  edit ? <Button variant="ghost" size="icon-sm" aria-label={`Edit ${label}`}><Pencil /></Button> : <Button><Plus /> {label}</Button>;

export function SponsorDialog({ leagueId, values, action }: { leagueId: string; values?: SponsorValues; action: Act }) {
  return (
    <FormDialog wide title={values ? `Edit ${values.name}` : "Add sponsor"} trigger={trigger(!!values, values?.name ?? "Add sponsor")} action={action}>
      <div className="grid gap-4 sm:grid-cols-[1fr_12rem]">
        <Field label="Name" htmlFor="sp-name"><Input id="sp-name" name="name" required maxLength={120} defaultValue={values?.name} /></Field>
        <Field label="Tier" htmlFor="sp-tier">
          <Select id="sp-tier" name="tier" defaultValue={values?.tier ?? "partner"}>{SPONSOR_TIERS.map((t) => <option key={t} value={t}>{TIER_LABEL[t]}</option>)}</Select>
        </Field>
      </div>
      <Field label="Logo"><FileUpload bucket="public-assets" prefix={`${leagueId}/sponsors`} name="logo_url" defaultValue={values?.logo_url} /></Field>
      <Field label="Website" htmlFor="sp-web"><Input id="sp-web" name="website_url" type="url" placeholder="https://" defaultValue={values?.website_url ?? ""} /></Field>
      <Field label="Social links" htmlFor="sp-social" hint="One per line: “Facebook https://facebook.com/…”">
        <Textarea id="sp-social" name="social_links" className="min-h-20" defaultValue={(values?.social_links ?? []).map((l) => `${l.label} ${l.url}`).join("\n")} />
      </Field>
      <Field label="Description" htmlFor="sp-desc"><Textarea id="sp-desc" name="description" maxLength={2000} defaultValue={values?.description} /></Field>
      <div className="flex flex-wrap items-end gap-4">
        <Field label="Display order" htmlFor="sp-order"><Input id="sp-order" name="sort_order" type="number" className="w-28" defaultValue={values?.sort_order ?? 0} /></Field>
        <label className="flex h-10 items-center gap-2 text-sm"><Checkbox name="active" defaultChecked={values?.active ?? true} /> Active (shown publicly)</label>
      </div>
    </FormDialog>
  );
}

export type PlacementValues = { sponsor_id: string; placement: keyof typeof PLACEMENT_LABEL; competition_id: string | null; match_id: string | null; label: string | null };

export function PlacementDialog({
  values,
  sponsors,
  competitions,
  matches,
  action,
}: {
  values?: PlacementValues;
  sponsors: { id: string; name: string }[];
  competitions: { id: string; name: string }[];
  matches: { id: string; label: string; competition_id: string }[];
  action: Act;
}) {
  const [placement, setPlacement] = React.useState<keyof typeof PLACEMENT_LABEL>(values?.placement ?? "homepage");
  const [comp, setComp] = React.useState(values?.competition_id ?? "");
  const compMatches = matches.filter((m) => !comp || m.competition_id === comp);
  return (
    <FormDialog title={values ? "Edit placement" : "Add placement"} trigger={values ? trigger(true, "placement") : <Button variant="outline" disabled={!sponsors.length}><Plus /> Add placement</Button>} action={action}>
      <Field label="Sponsor" htmlFor="pl-sponsor">
        <Select id="pl-sponsor" name="sponsor_id" required defaultValue={values?.sponsor_id ?? ""}><option value="">Choose…</option>{sponsors.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Select>
      </Field>
      <Field label="Where" htmlFor="pl-where">
        <Select id="pl-where" name="placement" value={placement} onChange={(e) => setPlacement(e.target.value as keyof typeof PLACEMENT_LABEL)}>
          {Object.entries(PLACEMENT_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </Select>
      </Field>
      {placement === "competition" || placement === "scoreboard" || placement === "match" ? (
        <Field label={placement === "scoreboard" ? "Competition (optional — all scoreboards if empty)" : placement === "match" ? "Competition (filter)" : "Competition"} htmlFor="pl-comp">
          <Select id="pl-comp" name="competition_id" required={placement === "competition"} value={comp} onChange={(e) => setComp(e.target.value)}>
            <option value="">{placement === "competition" ? "Choose…" : "All competitions"}</option>
            {competitions.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </Select>
        </Field>
      ) : null}
      {placement === "match" ? (
        <Field label="Match" htmlFor="pl-match" hint={!compMatches.length ? "No matches scheduled yet" : undefined}>
          <Select id="pl-match" name="match_id" required defaultValue={values?.match_id ?? ""}><option value="">Choose…</option>{compMatches.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}</Select>
        </Field>
      ) : null}
      <Field label="Label" htmlFor="pl-label" hint="e.g. “Official ball partner”"><Input id="pl-label" name="label" maxLength={120} defaultValue={values?.label ?? ""} /></Field>
    </FormDialog>
  );
}

export type AwardValues = { title: string; description: string; prize: string; competition_id: string | null; sponsor_id: string | null; sort_order: number };

export function AwardDialog({ values, sponsors, competitions, action }: { values?: AwardValues; sponsors: { id: string; name: string }[]; competitions: { id: string; name: string }[]; action: Act }) {
  return (
    <FormDialog title={values ? `Edit ${values.title}` : "Add award or prize"} trigger={values ? trigger(true, values.title) : <Button variant="outline"><Plus /> Add award</Button>} action={action}>
      <Field label="Title" htmlFor="aw-title"><Input id="aw-title" name="title" required maxLength={120} defaultValue={values?.title} placeholder="Most Valuable Player" /></Field>
      <Field label="Prize" htmlFor="aw-prize"><Input id="aw-prize" name="prize" maxLength={200} defaultValue={values?.prize} placeholder="₱10,000 + trophy" /></Field>
      <Field label="Description" htmlFor="aw-desc"><Textarea id="aw-desc" name="description" maxLength={2000} defaultValue={values?.description} /></Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Competition" htmlFor="aw-comp">
          <Select id="aw-comp" name="competition_id" defaultValue={values?.competition_id ?? ""}><option value="">Whole league</option>{competitions.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select>
        </Field>
        <Field label="Sponsor" htmlFor="aw-sponsor">
          <Select id="aw-sponsor" name="sponsor_id" defaultValue={values?.sponsor_id ?? ""}><option value="">None</option>{sponsors.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Select>
        </Field>
      </div>
      <Field label="Display order" htmlFor="aw-order"><Input id="aw-order" name="sort_order" type="number" className="w-28" defaultValue={values?.sort_order ?? 0} /></Field>
    </FormDialog>
  );
}
