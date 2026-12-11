"use client";
import * as React from "react";
import { cn } from "@/lib/utils";
import { Input } from "@/components/ui/input";

/** Numeric input bound to `number | null` (empty = null). */
export function NumberInput({
  value,
  onChange,
  className,
  ...props
}: Omit<React.ComponentProps<"input">, "value" | "onChange" | "type"> & { value: number | null | undefined; onChange: (v: number | null) => void }) {
  const [text, setText] = React.useState(value == null ? "" : String(value));
  const [prev, setPrev] = React.useState(value);
  if (prev !== value) {
    setPrev(value);
    if (value == null ? text !== "" : Number(text) !== value) setText(value == null ? "" : String(value));
  }
  return (
    <Input
      type="number"
      inputMode="numeric"
      className={cn("tabular-nums", className)}
      value={text}
      onChange={(e) => {
        const t = e.target.value;
        setText(t);
        if (t === "") onChange(null);
        else if (Number.isFinite(Number(t))) onChange(Number(t));
      }}
      {...props}
    />
  );
}

/** Accessible switch row: label + optional help, whole row clickable. */
export function Toggle({
  checked,
  onChange,
  label,
  help,
  id,
  disabled,
  className,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  label: React.ReactNode;
  help?: React.ReactNode;
  id?: string;
  disabled?: boolean;
  className?: string;
}) {
  const auto = React.useId();
  const htmlId = id ?? auto;
  return (
    <label htmlFor={htmlId} className={cn("flex cursor-pointer items-start gap-3 rounded-lg py-2", disabled && "cursor-not-allowed opacity-60", className)}>
      <span className="relative mt-0.5 inline-flex shrink-0">
        <input
          id={htmlId}
          type="checkbox"
          role="switch"
          className="peer sr-only"
          checked={checked}
          disabled={disabled}
          onChange={(e) => onChange(e.target.checked)}
        />
        <span className="h-5 w-9 rounded-full bg-input transition-colors peer-checked:bg-primary peer-focus-visible:ring-2 peer-focus-visible:ring-ring peer-focus-visible:ring-offset-2" />
        <span className="absolute left-0.5 top-0.5 size-4 rounded-full bg-white shadow transition-transform peer-checked:translate-x-4" />
      </span>
      <span className="grid gap-0.5">
        <span className="text-sm font-medium leading-tight">{label}</span>
        {help ? <span className="text-xs text-muted-foreground">{help}</span> : null}
      </span>
    </label>
  );
}

export function FieldError({ error }: { error?: string }) {
  if (!error) return null;
  return <p className="text-xs text-destructive">{error}</p>;
}

/** Colour picker + hex text input pair. */
export function ColorInput({ value, onChange, id, label }: { value: string; onChange: (v: string) => void; id: string; label: string }) {
  const [text, setText] = React.useState(value);
  const [prev, setPrev] = React.useState(value);
  if (prev !== value) {
    setPrev(value);
    setText(value);
  }
  return (
    <div className="flex items-center gap-2">
      <input
        type="color"
        aria-label={`${label} picker`}
        value={/^#[0-9a-f]{6}$/i.test(value) ? value : "#000000"}
        onChange={(e) => onChange(e.target.value)}
        className="h-10 w-12 shrink-0 cursor-pointer rounded-md border border-input bg-card p-1"
      />
      <Input
        id={id}
        value={text}
        maxLength={7}
        className="font-mono uppercase"
        onChange={(e) => {
          let t = e.target.value.trim();
          if (t && !t.startsWith("#")) t = "#" + t;
          setText(t);
          if (/^#[0-9a-f]{6}$/i.test(t)) onChange(t.toLowerCase());
        }}
      />
    </div>
  );
}

/** Small card-style choice (radio semantics). */
export function ChoiceCard({
  selected,
  onSelect,
  title,
  description,
  icon,
  name,
  value,
}: {
  selected: boolean;
  onSelect: () => void;
  title: React.ReactNode;
  description?: React.ReactNode;
  icon?: React.ReactNode;
  name: string;
  value: string;
}) {
  return (
    <label
      className={cn(
        "flex cursor-pointer gap-3 rounded-xl border bg-card p-4 transition-all hover:border-primary/40 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring",
        selected && "border-primary ring-1 ring-primary",
      )}
    >
      <input type="radio" name={name} value={value} checked={selected} onChange={onSelect} className="sr-only" />
      {icon ? <span className="mt-0.5 text-muted-foreground [&_svg]:size-5">{icon}</span> : null}
      <span className="grid gap-1">
        <span className="font-medium leading-tight">{title}</span>
        {description ? <span className="text-xs text-muted-foreground">{description}</span> : null}
      </span>
    </label>
  );
}

export function SectionTitle({ title, description, className }: { title: string; description?: React.ReactNode; className?: string }) {
  return (
    <div className={cn("mb-3", className)}>
      <h3 className="font-semibold">{title}</h3>
      {description ? <p className="text-sm text-muted-foreground">{description}</p> : null}
    </div>
  );
}
