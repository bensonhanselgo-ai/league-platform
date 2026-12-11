"use client";
import { useMemo, useState } from "react";
import { Check, Search } from "lucide-react";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

export type PartnerOption = { id: string; name: string; gender: string | null; busy: boolean };

/** Searchable partner chooser for doubles; writes the selected id into a hidden `partner_id` field. */
export function PartnerPicker({ options, requireGender }: { options: PartnerOption[]; requireGender?: "male" | "female" | null }) {
  const [q, setQ] = useState("");
  const [sel, setSel] = useState<string | null>(null);
  const list = useMemo(() => {
    const s = q.trim().toLowerCase();
    return options.filter((o) => !s || o.name.toLowerCase().includes(s)).slice(0, 25);
  }, [q, options]);
  const selected = options.find((o) => o.id === sel);
  return (
    <div className="grid gap-2">
      <input type="hidden" name="partner_id" value={sel ?? ""} />
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input className="pl-9" placeholder="Search your partner by name" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search partner" />
      </div>
      {requireGender && <p className="text-xs text-muted-foreground">Mixed doubles: your partner must be {requireGender}.</p>}
      <div className="max-h-52 overflow-y-auto rounded-lg border" role="listbox" aria-label="Partners">
        {list.length ? list.map((o) => {
          const wrongGender = !!requireGender && o.gender !== requireGender;
          return (
            <button
              key={o.id}
              type="button"
              role="option"
              aria-selected={sel === o.id}
              disabled={o.busy}
              onClick={() => setSel(o.id)}
              className={cn("flex w-full items-center gap-2 border-b px-3 py-2 text-left text-sm last:border-0 hover:bg-muted disabled:cursor-not-allowed disabled:opacity-50", sel === o.id && "bg-accent/15")}
            >
              <span className="min-w-0 flex-1 truncate">{o.name}</span>
              {o.busy ? <span className="text-xs text-muted-foreground">already entered</span> : wrongGender ? <span className="text-xs text-muted-foreground">{o.gender ?? "gender not set"}</span> : null}
              {sel === o.id && <Check className="size-4" />}
            </button>
          );
        }) : <p className="p-4 text-center text-sm text-muted-foreground">No players found. Your partner needs a player profile in this league first.</p>}
      </div>
      {selected && <p className="text-sm">Partner: <strong>{selected.name}</strong></p>}
    </div>
  );
}
