"use client";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useTransition } from "react";
import { Loader2, X } from "lucide-react";
import { Input, Select } from "@/components/ui/input";
import { Button } from "@/components/ui/button";

export type ScheduleFilterOptions = {
  sports: { id: string; name: string }[];
  competitions: { id: string; name: string; sportId: string }[];
  venues: { id: string; name: string; courts: { id: string; name: string }[] }[];
};

const KEYS = ["sport", "competition", "place", "date", "show"] as const;

/** Querystring-driven schedule filters (sport, competition, venue/court, date, upcoming/results). */
export function ScheduleFilters({ options }: { options: ScheduleFilterOptions }) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [pending, start] = useTransition();
  const sport = params.get("sport") ?? "";

  const set = (key: (typeof KEYS)[number], value: string) => {
    const next = new URLSearchParams(params.toString());
    if (value) next.set(key, value);
    else next.delete(key);
    if (key === "sport") next.delete("competition");
    start(() => router.replace(`${pathname}${next.size ? `?${next}` : ""}`, { scroll: false }));
  };
  const active = KEYS.some((k) => params.get(k));
  const comps = options.competitions.filter((c) => !sport || c.sportId === sport);

  return (
    <div className="mb-6 grid grid-cols-2 gap-2 rounded-xl border bg-card p-3 sm:flex sm:flex-wrap sm:items-center">
      <Select aria-label="Show" value={params.get("show") ?? ""} onChange={(e) => set("show", e.target.value)} className="sm:w-36">
        <option value="">All matches</option>
        <option value="upcoming">Upcoming</option>
        <option value="results">Results</option>
        <option value="live">Live now</option>
      </Select>
      {options.sports.length > 1 && (
        <Select aria-label="Sport" value={sport} onChange={(e) => set("sport", e.target.value)} className="sm:w-40">
          <option value="">All sports</option>
          {options.sports.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </Select>
      )}
      {comps.length > 1 && (
        <Select aria-label="Competition" value={params.get("competition") ?? ""} onChange={(e) => set("competition", e.target.value)} className="sm:w-52">
          <option value="">All competitions</option>
          {comps.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </Select>
      )}
      {options.venues.length > 0 && (
        <Select aria-label="Venue or court" value={params.get("place") ?? ""} onChange={(e) => set("place", e.target.value)} className="sm:w-52">
          <option value="">All venues</option>
          {options.venues.map((v) => (
            <optgroup key={v.id} label={v.name}>
              <option value={`v:${v.id}`}>All of {v.name}</option>
              {v.courts.map((c) => (
                <option key={c.id} value={`c:${c.id}`}>
                  {c.name}
                </option>
              ))}
            </optgroup>
          ))}
        </Select>
      )}
      <Input type="date" aria-label="Date" value={params.get("date") ?? ""} onChange={(e) => set("date", e.target.value)} className="sm:w-44" />
      <div className="col-span-2 flex items-center gap-2 sm:col-span-1 sm:ml-auto">
        {pending && <Loader2 className="size-4 animate-spin text-muted-foreground" aria-label="Loading" />}
        {active && (
          <Button variant="ghost" size="sm" onClick={() => start(() => router.replace(pathname, { scroll: false }))}>
            <X /> Clear filters
          </Button>
        )}
      </div>
    </div>
  );
}
