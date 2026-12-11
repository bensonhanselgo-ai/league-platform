"use client";
import * as React from "react";
import { ArrowDown, ArrowUp, Plus, Trash2, X } from "lucide-react";
import type { Tiebreaker } from "@/lib/engine/types";
import { Button } from "@/components/ui/button";
import { Input, Select, Textarea } from "@/components/ui/input";
import { Field } from "@/components/ui/label";
import { FieldError, NumberInput, SectionTitle, Toggle } from "./form-bits";
import { ENTRANT_LABEL, FORMAT_OPTIONS, TIEBREAKER_TEXT, type EntrantTypeKey } from "./labels";
import { TIEBREAKERS, type CompetitionInput, type DivisionInput } from "./league-schema";

/** Ordered tiebreaker picker: reorder with arrow buttons, add from the remaining options. */
export function TiebreakerPicker({ value, onChange, idPrefix }: { value: Tiebreaker[]; onChange: (v: Tiebreaker[]) => void; idPrefix: string }) {
  const remaining = TIEBREAKERS.filter((t) => !value.includes(t));
  const move = (i: number, d: -1 | 1) => {
    const next = [...value];
    const [x] = next.splice(i, 1);
    next.splice(i + d, 0, x);
    onChange(next);
  };
  return (
    <div className="grid gap-2">
      <ol className="grid gap-1.5" aria-label="Tiebreaker order">
        {value.map((t, i) => (
          <li key={t} className="flex items-center gap-2 rounded-md border bg-card px-2 py-1.5 text-sm">
            <span className="w-5 text-center font-score text-muted-foreground">{i + 1}</span>
            <span className="flex-1">{TIEBREAKER_TEXT[t]}</span>
            <Button type="button" size="icon-sm" variant="ghost" aria-label={`Move ${TIEBREAKER_TEXT[t]} up`} disabled={i === 0} onClick={() => move(i, -1)}>
              <ArrowUp />
            </Button>
            <Button type="button" size="icon-sm" variant="ghost" aria-label={`Move ${TIEBREAKER_TEXT[t]} down`} disabled={i === value.length - 1} onClick={() => move(i, 1)}>
              <ArrowDown />
            </Button>
            <Button type="button" size="icon-sm" variant="ghost" aria-label={`Remove ${TIEBREAKER_TEXT[t]}`} disabled={value.length <= 1} onClick={() => onChange(value.filter((x) => x !== t))}>
              <X />
            </Button>
          </li>
        ))}
      </ol>
      {remaining.length ? (
        <Select
          id={`${idPrefix}-tb-add`}
          aria-label="Add tiebreaker"
          value=""
          onChange={(e) => {
            if (e.target.value) onChange([...value, e.target.value as Tiebreaker]);
          }}
        >
          <option value="">+ Add tiebreaker…</option>
          {remaining.map((t) => (
            <option key={t} value={t}>
              {TIEBREAKER_TEXT[t]}
            </option>
          ))}
        </Select>
      ) : null}
    </div>
  );
}

function DivisionsEditor({
  value,
  onChange,
  showBatches,
  errors,
  errorPrefix,
}: {
  value: DivisionInput[];
  onChange: (v: DivisionInput[]) => void;
  showBatches: boolean;
  errors: Record<string, string>;
  errorPrefix: string;
}) {
  const patch = (i: number, p: Partial<DivisionInput>) => onChange(value.map((d, j) => (j === i ? { ...d, ...p } : d)));
  return (
    <div className="grid gap-3">
      {value.map((d, i) => (
        <div key={i} className="grid gap-3 rounded-lg border bg-muted/30 p-3 sm:grid-cols-6">
          <Field label="Division name" className="sm:col-span-2" error={errors[`${errorPrefix}divisions.${i}.name`]}>
            <Input value={d.name} placeholder="e.g. Men's Open" onChange={(e) => patch(i, { name: e.target.value })} />
          </Field>
          <Field label="Gender">
            <Select value={d.gender} onChange={(e) => patch(i, { gender: e.target.value as DivisionInput["gender"] })}>
              <option value="">Any</option>
              <option value="male">Men</option>
              <option value="female">Women</option>
              <option value="mixed">Mixed</option>
            </Select>
          </Field>
          <Field label="Min age">
            <NumberInput value={d.minAge} min={0} onChange={(v) => patch(i, { minAge: v })} />
          </Field>
          <Field label="Max age" error={errors[`${errorPrefix}divisions.${i}.maxAge`]}>
            <NumberInput value={d.maxAge} min={0} onChange={(v) => patch(i, { maxAge: v })} />
          </Field>
          <Field label="Skill level">
            <Input value={d.skill} placeholder="e.g. A, B, Open" onChange={(e) => patch(i, { skill: e.target.value })} />
          </Field>
          {showBatches ? (
            <Field label="Graduation batches" className="sm:col-span-5" hint="Comma-separated, e.g. 1995, 1996, 1997">
              <Input value={d.batches} onChange={(e) => patch(i, { batches: e.target.value })} />
            </Field>
          ) : null}
          <div className="flex items-end sm:col-span-1 sm:justify-end">
            <Button type="button" variant="ghost" size="sm" onClick={() => onChange(value.filter((_, j) => j !== i))}>
              <Trash2 /> Remove
            </Button>
          </div>
        </div>
      ))}
      <div>
        <Button type="button" variant="outline" size="sm" onClick={() => onChange([...value, { name: "", gender: "", minAge: null, maxAge: null, skill: "", batches: "" }])}>
          <Plus /> Add division
        </Button>
      </div>
    </div>
  );
}

/**
 * Every field of a competition (wizard step 6 and the console's create/edit dialog).
 * `errors` are keyed by `${errorPrefix}${field}`.
 */
export function CompetitionFields({
  value,
  onChange,
  entrantTypes,
  errors = {},
  errorPrefix = "",
  idPrefix,
  showBatches = false,
  lockStructure = false,
}: {
  value: CompetitionInput;
  onChange: (patch: Partial<CompetitionInput>) => void;
  entrantTypes: EntrantTypeKey[];
  errors?: Record<string, string>;
  errorPrefix?: string;
  idPrefix: string;
  showBatches?: boolean;
  /** fixtures exist: format / entry type can no longer change */
  lockStructure?: boolean;
}) {
  const e = (k: string) => errors[errorPrefix + k];
  const id = (k: string) => `${idPrefix}-${k}`;
  const fmt = value.format;
  const hasPlayoffs = fmt === "groups_playoffs" || fmt === "league_playoffs";
  const hasTable = fmt === "round_robin" || hasPlayoffs;
  const isTeam = value.entrantType === "team";

  return (
    <div className="grid gap-6">
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label="Competition name" htmlFor={id("name")} className="sm:col-span-3" error={e("name")}>
          <Input id={id("name")} value={value.name} onChange={(ev) => onChange({ name: ev.target.value })} placeholder="e.g. Men's Open 2026" />
        </Field>
        <Field label="Entry type" htmlFor={id("et")} error={e("entrantType")} hint={lockStructure ? "Locked once fixtures exist." : undefined}>
          <Select id={id("et")} value={value.entrantType} disabled={lockStructure} onChange={(ev) => onChange({ entrantType: ev.target.value as EntrantTypeKey })}>
            {entrantTypes.map((t) => (
              <option key={t} value={t}>
                {ENTRANT_LABEL[t]}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Format" htmlFor={id("fmt")} className="sm:col-span-2" hint={lockStructure ? "Reset fixtures to change the format." : FORMAT_OPTIONS.find((f) => f.value === fmt)?.help}>
          <Select id={id("fmt")} value={fmt} disabled={lockStructure} onChange={(ev) => onChange({ format: ev.target.value as CompetitionInput["format"] })}>
            {FORMAT_OPTIONS.map((f) => (
              <option key={f.value} value={f.value}>
                {f.label}
              </option>
            ))}
          </Select>
        </Field>
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        {fmt === "round_robin" || hasPlayoffs ? (
          <Field label={fmt === "groups_playoffs" ? "Group rounds" : "Rounds"} htmlFor={id("rounds")} hint="1 = everyone meets once; 2 = home and away." error={e("rounds")}>
            <NumberInput id={id("rounds")} min={1} max={4} value={value.rounds} onChange={(v) => onChange({ rounds: v ?? 1 })} />
          </Field>
        ) : null}
        {fmt === "groups_playoffs" ? (
          <>
            <Field label="Number of groups" htmlFor={id("gc")} error={e("groupCount")}>
              <NumberInput id={id("gc")} min={1} max={16} value={value.groupCount} onChange={(v) => onChange({ groupCount: v ?? 1 })} />
            </Field>
            <Field label="Qualifiers per group" htmlFor={id("qpg")} error={e("qualifiersPerGroup")}>
              <NumberInput id={id("qpg")} min={1} max={8} value={value.qualifiersPerGroup} onChange={(v) => onChange({ qualifiersPerGroup: v ?? 1 })} />
            </Field>
          </>
        ) : null}
        {fmt === "league_playoffs" ? (
          <Field label="Playoff teams" htmlFor={id("pt")} error={e("playoffTeams")}>
            <NumberInput id={id("pt")} min={2} max={32} value={value.playoffTeams} onChange={(v) => onChange({ playoffTeams: v ?? 2 })} />
          </Field>
        ) : null}
        {hasPlayoffs ? (
          <Field label="Playoff format" htmlFor={id("pf")}>
            <Select id={id("pf")} value={value.playoffFormat} onChange={(ev) => onChange({ playoffFormat: ev.target.value as CompetitionInput["playoffFormat"] })}>
              <option value="single_elimination">Single elimination</option>
              <option value="double_elimination">Double elimination</option>
            </Select>
          </Field>
        ) : null}
      </div>
      {fmt === "single_elimination" || (hasPlayoffs && value.playoffFormat === "single_elimination") ? (
        <Toggle id={id("3p")} checked={value.thirdPlaceMatch} onChange={(v) => onChange({ thirdPlaceMatch: v })} label="Third-place match" help="Semifinal losers play for bronze." />
      ) : null}
      {fmt === "double_elimination" || (hasPlayoffs && value.playoffFormat === "double_elimination") ? (
        <Toggle id={id("gfr")} checked={value.grandFinalReset} onChange={(v) => onChange({ grandFinalReset: v })} label="Grand final reset" help="If the losers-bracket finalist wins the grand final, a deciding match is played." />
      ) : null}

      {hasTable ? (
        <div className="grid gap-4 rounded-lg border p-4 md:grid-cols-2">
          <div>
            <SectionTitle title="Standings points" description="League points awarded per result." />
            <div className="grid grid-cols-3 gap-3">
              <Field label="Win" htmlFor={id("pw")} error={e("pointsWin")}>
                <NumberInput id={id("pw")} min={0} max={10} value={value.pointsWin} onChange={(v) => onChange({ pointsWin: v ?? 0 })} />
              </Field>
              <Field label="Draw" htmlFor={id("pd")} error={e("pointsDraw")}>
                <NumberInput id={id("pd")} min={0} max={10} value={value.pointsDraw} onChange={(v) => onChange({ pointsDraw: v ?? 0 })} />
              </Field>
              <Field label="Loss" htmlFor={id("pl")} error={e("pointsLoss")}>
                <NumberInput id={id("pl")} min={0} max={10} value={value.pointsLoss} onChange={(v) => onChange({ pointsLoss: v ?? 0 })} />
              </Field>
            </div>
          </div>
          <div>
            <SectionTitle title="Tiebreakers" description="Applied in this order when entries are level." />
            <TiebreakerPicker idPrefix={idPrefix} value={value.tiebreakers} onChange={(t) => onChange({ tiebreakers: t })} />
            <FieldError error={e("tiebreakers")} />
          </div>
        </div>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Field label={isTeam ? "Roster minimum" : "Players per entry (min)"} htmlFor={id("rmin")} error={e("rosterMin")}>
          <NumberInput id={id("rmin")} min={1} value={value.rosterMin} onChange={(v) => onChange({ rosterMin: v ?? 1 })} />
        </Field>
        <Field label={isTeam ? "Roster maximum" : "Players per entry (max)"} htmlFor={id("rmax")} error={e("rosterMax")}>
          <NumberInput id={id("rmax")} min={1} value={value.rosterMax} onChange={(v) => onChange({ rosterMax: v ?? 1 })} />
        </Field>
        <Field label="Match length (minutes)" htmlFor={id("mm")} hint="Slot length used by the scheduler." error={e("matchMinutes")}>
          <NumberInput id={id("mm")} min={5} value={value.matchMinutes} onChange={(v) => onChange({ matchMinutes: v ?? 60 })} />
        </Field>
        <Field label="Rest between matches (min)" htmlFor={id("rest")} error={e("restMinutes")}>
          <NumberInput id={id("rest")} min={0} value={value.restMinutes} onChange={(v) => onChange({ restMinutes: v ?? 0 })} />
        </Field>
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <Field label="Registration deadline" htmlFor={id("rd")} error={e("registrationDeadline")}>
          <Input id={id("rd")} type="datetime-local" value={value.registrationDeadline} onChange={(ev) => onChange({ registrationDeadline: ev.target.value })} />
        </Field>
        <Field label="Starts on" htmlFor={id("so")} error={e("startsOn")}>
          <Input id={id("so")} type="date" value={value.startsOn} onChange={(ev) => onChange({ startsOn: ev.target.value })} />
        </Field>
        <Field label="Ends on" htmlFor={id("eo")} error={e("endsOn")}>
          <Input id={id("eo")} type="date" value={value.endsOn} onChange={(ev) => onChange({ endsOn: ev.target.value })} />
        </Field>
      </div>

      <div>
        <SectionTitle title="Divisions" description="Optional. Split entries by gender, age, skill or batch — each division gets its own fixtures and standings." />
        <DivisionsEditor value={value.divisions} onChange={(d) => onChange({ divisions: d })} showBatches={showBatches} errors={errors} errorPrefix={errorPrefix} />
      </div>

      <Field label="Rules & notes" htmlFor={id("rules")} hint="Shown on the public competition page (plain text).">
        <Textarea id={id("rules")} rows={4} value={value.rulesText} onChange={(ev) => onChange({ rulesText: ev.target.value })} placeholder="e.g. FIBA rules apply. 10-minute grace period, then forfeit." />
      </Field>
    </div>
  );
}
