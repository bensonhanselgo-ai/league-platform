"use client";
import * as React from "react";
import { Check, Search } from "lucide-react";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

export type PickerOption = { id: string; label: string; hint?: string | null; disabled?: boolean };

/** Searchable single-select that writes the chosen id into a hidden input. */
export function PlayerPicker({ name, options, placeholder = "Search players…", defaultValue, onChange }: { name: string; options: PickerOption[]; placeholder?: string; defaultValue?: string; onChange?: (id: string) => void }) {
  const [q, setQ] = React.useState("");
  const [value, setValue] = React.useState(defaultValue ?? "");
  const selected = options.find((o) => o.id === value);
  const needle = q.trim().toLowerCase();
  const matches = (needle ? options.filter((o) => `${o.label} ${o.hint ?? ""}`.toLowerCase().includes(needle)) : options).slice(0, 30);
  return (
    <div className="grid gap-2">
      <input type="hidden" name={name} value={value} />
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder={placeholder} className="pl-9" aria-label={placeholder} />
      </div>
      <div className="max-h-56 overflow-y-auto rounded-md border" role="listbox">
        {matches.length ? (
          matches.map((o) => (
            <button
              key={o.id}
              type="button"
              role="option"
              aria-selected={o.id === value}
              disabled={o.disabled}
              onClick={() => { setValue(o.id); onChange?.(o.id); }}
              className={cn(
                "flex w-full items-center gap-2 border-b px-3 py-2 text-left text-sm last:border-0 hover:bg-muted disabled:cursor-not-allowed disabled:opacity-50",
                o.id === value && "bg-muted font-medium",
              )}
            >
              <span className="min-w-0 flex-1 truncate">{o.label}</span>
              {o.hint ? <span className="shrink-0 text-xs text-muted-foreground">{o.hint}</span> : null}
              {o.id === value ? <Check className="size-4 shrink-0" /> : null}
            </button>
          ))
        ) : (
          <p className="px-3 py-4 text-center text-sm text-muted-foreground">No matches</p>
        )}
      </div>
      {selected ? <p className="text-xs text-muted-foreground">Selected: <span className="font-medium text-foreground">{selected.label}</span></p> : null}
    </div>
  );
}
