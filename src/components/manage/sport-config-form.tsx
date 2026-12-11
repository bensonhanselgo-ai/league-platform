"use client";
import * as React from "react";
import { Plus, Trash2 } from "lucide-react";
import { configFields, type SportKey } from "@/lib/sports";
import { Button } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/input";
import { Field } from "@/components/ui/label";
import { NumberInput, Toggle } from "./form-bits";

type Cfg = Record<string, unknown>;
type StatCat = { key: string; label: string; abbr: string };

/** Numeric select fields whose option values must be stored as numbers. */
const NUMERIC_SELECTS = new Set(["bestOf"]);

function slugKey(s: string) {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 24);
}

/**
 * Scoring configuration form generated from `configFields(key)`. The custom sport additionally gets
 * editors for quick score values and stat categories.
 */
export function SportConfigForm({ sportKey, value, onChange, idPrefix }: { sportKey: SportKey; value: Cfg; onChange: (next: Cfg) => void; idPrefix: string }) {
  const fields = configFields(sportKey).filter((f) => f.name !== "sportName");
  const set = (k: string, v: unknown) => onChange({ ...value, [k]: v });
  const structure = String(value.structure ?? "periods");

  return (
    <div className="grid gap-4">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {fields.map((f) => {
          const id = `${idPrefix}-${f.name}`;
          if (sportKey === "custom" && f.name === "segments" && structure === "single") return null;
          if (f.type === "boolean")
            return (
              <div key={f.name} className="sm:col-span-1">
                <Toggle id={id} checked={!!value[f.name]} onChange={(v) => set(f.name, v)} label={f.label} help={f.help} />
              </div>
            );
          if (f.type === "select") {
            const options = [...(f.options ?? [])];
            const followEntrant = f.name === "format" && (sportKey === "badminton" || sportKey === "pickleball");
            return (
              <Field key={f.name} label={f.label} htmlFor={id} hint={followEntrant ? "Usually follows each competition's entry type." : f.help}>
                <Select
                  id={id}
                  value={value[f.name] == null ? "" : String(value[f.name])}
                  onChange={(e) => {
                    const v = e.target.value;
                    if (v === "") {
                      const next = { ...value };
                      delete next[f.name];
                      onChange(next);
                    } else set(f.name, NUMERIC_SELECTS.has(f.name) ? Number(v) : v);
                  }}
                >
                  {followEntrant ? <option value="">Match the competition&apos;s entry type</option> : null}
                  {options.map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                </Select>
              </Field>
            );
          }
          if (f.type === "number")
            return (
              <Field key={f.name} label={f.label} htmlFor={id} hint={f.help}>
                <NumberInput id={id} min={0} value={(value[f.name] as number | null | undefined) ?? null} placeholder={f.nullable ? "No limit" : undefined} onChange={(v) => set(f.name, v)} />
              </Field>
            );
          return (
            <Field key={f.name} label={f.label} htmlFor={id} hint={f.help}>
              <Input id={id} value={String(value[f.name] ?? "")} onChange={(e) => set(f.name, e.target.value)} />
            </Field>
          );
        })}
      </div>
      {sportKey === "custom" ? <CustomExtras value={value} onChange={onChange} idPrefix={idPrefix} /> : null}
    </div>
  );
}

function CustomExtras({ value, onChange, idPrefix }: { value: Cfg; onChange: (next: Cfg) => void; idPrefix: string }) {
  const scoreValues = Array.isArray(value.scoreValues) ? (value.scoreValues as number[]) : [1];
  const cats = Array.isArray(value.statCategories) ? (value.statCategories as StatCat[]) : [];
  const [sv, setSv] = React.useState(scoreValues.join(", "));
  const setCats = (next: StatCat[]) => onChange({ ...value, statCategories: next });
  return (
    <div className="grid gap-4 rounded-lg border border-dashed p-4">
      <Field label="Quick score buttons" htmlFor={`${idPrefix}-sv`} hint="Comma-separated values the scorekeeper can add with one tap, e.g. 1, 2, 3 (negative values undo).">
        <Input
          id={`${idPrefix}-sv`}
          value={sv}
          onChange={(e) => {
            setSv(e.target.value);
            const nums = e.target.value
              .split(/[,\s]+/)
              .map(Number)
              .filter((n) => Number.isFinite(n) && n !== 0);
            onChange({ ...value, scoreValues: nums.length ? [...new Set(nums)].slice(0, 12) : [1] });
          }}
        />
      </Field>
      <div className="grid gap-2">
        <div className="flex items-center justify-between">
          <span className="text-sm font-medium">Stat categories</span>
          <Button type="button" size="sm" variant="outline" onClick={() => setCats([...cats, { key: "", label: "", abbr: "" }])}>
            <Plus /> Add stat
          </Button>
        </div>
        {cats.length === 0 ? <p className="text-xs text-muted-foreground">Optional. Add stats such as assists, saves or fouls to track per player.</p> : null}
        {cats.map((c, i) => (
          <div key={i} className="grid grid-cols-[1fr_5rem_auto] gap-2">
            <Input
              aria-label="Stat name"
              placeholder="Stat name, e.g. Assists"
              value={c.label}
              onChange={(e) => setCats(cats.map((x, j) => (j === i ? { ...x, label: e.target.value, key: slugKey(e.target.value) || x.key } : x)))}
            />
            <Input aria-label="Abbreviation" placeholder="AST" maxLength={5} value={c.abbr} onChange={(e) => setCats(cats.map((x, j) => (j === i ? { ...x, abbr: e.target.value.toUpperCase() } : x)))} />
            <Button type="button" size="icon" variant="ghost" aria-label="Remove stat" onClick={() => setCats(cats.filter((_, j) => j !== i))}>
              <Trash2 />
            </Button>
          </div>
        ))}
      </div>
    </div>
  );
}
