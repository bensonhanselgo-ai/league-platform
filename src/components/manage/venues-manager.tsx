"use client";
import * as React from "react";
import { Building2, Clock, Loader2, MapPin, Pencil, Plus, Trash2, X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input, Textarea } from "@/components/ui/input";
import { Field } from "@/components/ui/label";
import { EmptyState } from "@/components/ui/misc";
import { SportIcon } from "@/components/league/sport-icon";
import { deleteCourt, deleteVenue, saveCourt, saveVenue } from "@/app/manage/[slug]/venues/actions";
import { ConfirmActionButton, useActionRunner } from "./competition-dialogs";

export type VenueWithCourts = {
  id: string;
  name: string;
  address: string;
  notes: string;
  courts: { id: string; name: string; open: string; close: string; dates: string[]; sportIds: string[]; upcoming: number }[];
};

type VenueForm = { id: string | null; name: string; address: string; notes: string };
type CourtForm = { id: string | null; venueId: string; name: string; openTime: string; closeTime: string; availableDates: string[]; sportIds: string[] };

function addDays(key: string, n: number) {
  const d = new Date(key + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

function fmtDates(dates: string[]) {
  if (!dates.length) return "Every date in the competition window";
  if (dates.length <= 3) return dates.join(", ");
  return `${dates.length} dates (${dates[0]} → ${dates[dates.length - 1]})`;
}

export function VenuesManager({ slug, venues, sports }: { slug: string; venues: VenueWithCourts[]; sports: { id: string; name: string; key: string }[] }) {
  const [venueForm, setVenueForm] = React.useState<VenueForm | null>(null);
  const [courtForm, setCourtForm] = React.useState<CourtForm | null>(null);
  const sportName = new Map(sports.map((s) => [s.id, s]));

  return (
    <div className="grid gap-4">
      <div>
        <Button variant="brand" onClick={() => setVenueForm({ id: null, name: "", address: "", notes: "" })}>
          <Building2 /> Add venue
        </Button>
      </div>
      {venues.length === 0 ? <EmptyState icon={<MapPin />} title="No venues yet" description="Add the gyms, covered courts or halls where games are played, then their courts." /> : null}
      {venues.map((v) => (
        <Card key={v.id}>
          <CardHeader className="flex-row flex-wrap items-start gap-2">
            <div className="min-w-0 flex-1">
              <h2 className="font-semibold">{v.name}</h2>
              {v.address ? (
                <p className="flex items-center gap-1 text-sm text-muted-foreground">
                  <MapPin className="size-3.5" /> {v.address}
                </p>
              ) : null}
              {v.notes ? <p className="mt-1 text-xs text-muted-foreground">{v.notes}</p> : null}
            </div>
            <div className="flex gap-1">
              <Button size="sm" variant="ghost" onClick={() => setVenueForm({ id: v.id, name: v.name, address: v.address, notes: v.notes })}>
                <Pencil /> Edit
              </Button>
              <ConfirmActionButton size="sm" variant="ghost" action={() => deleteVenue(slug, v.id)} confirm={`Delete ${v.name} and its ${v.courts.length} court(s)?`}>
                <Trash2 /> Delete
              </ConfirmActionButton>
            </div>
          </CardHeader>
          <CardContent className="grid gap-2">
            {v.courts.map((c) => (
              <div key={c.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 rounded-lg border p-3">
                <span className="font-medium">{c.name}</span>
                <span className="inline-flex items-center gap-1 text-sm text-muted-foreground">
                  <Clock className="size-3.5" /> {c.open}–{c.close}
                </span>
                <span className="text-xs text-muted-foreground">{fmtDates(c.dates)}</span>
                <span className="flex flex-wrap gap-1">
                  {c.sportIds.length ? (
                    c.sportIds.map((id) => (
                      <Badge key={id} variant="outline">
                        <SportIcon sport={sportName.get(id)?.key ?? "custom"} className="size-3" /> {sportName.get(id)?.name ?? "?"}
                      </Badge>
                    ))
                  ) : (
                    <Badge variant="outline">All sports</Badge>
                  )}
                </span>
                <span className="text-xs text-muted-foreground">{c.upcoming} upcoming matches</span>
                <div className="ml-auto flex gap-1">
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => setCourtForm({ id: c.id, venueId: v.id, name: c.name, openTime: c.open, closeTime: c.close, availableDates: c.dates, sportIds: c.sportIds })}
                  >
                    <Pencil /> Edit
                  </Button>
                  <ConfirmActionButton size="icon-sm" variant="ghost" aria-label={`Delete ${c.name}`} action={() => deleteCourt(slug, c.id)} confirm={`Delete ${c.name}? Matches on it become court-less.`}>
                    <Trash2 />
                  </ConfirmActionButton>
                </div>
              </div>
            ))}
            <div>
              <Button
                size="sm"
                variant="outline"
                onClick={() => setCourtForm({ id: null, venueId: v.id, name: `Court ${v.courts.length + 1}`, openTime: "08:00", closeTime: "22:00", availableDates: [], sportIds: [] })}
              >
                <Plus /> Add court
              </Button>
            </div>
          </CardContent>
        </Card>
      ))}
      <VenueDialog slug={slug} form={venueForm} onClose={() => setVenueForm(null)} />
      <CourtDialog key={courtForm?.id ?? courtForm?.venueId ?? "none"} slug={slug} form={courtForm} sports={sports} onClose={() => setCourtForm(null)} />
    </div>
  );
}

function VenueDialog({ slug, form, onClose }: { slug: string; form: VenueForm | null; onClose: () => void }) {
  const [v, setV] = React.useState<VenueForm | null>(form);
  const [prev, setPrev] = React.useState(form);
  if (prev !== form) {
    setPrev(form);
    setV(form);
  }
  const { run, pending } = useActionRunner();
  return (
    <Dialog open={!!form} onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{form?.id ? "Edit venue" : "Add venue"}</DialogTitle>
        </DialogHeader>
        {v ? (
          <div className="grid gap-3">
            <Field label="Name" htmlFor="v-name">
              <Input id="v-name" value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} />
            </Field>
            <Field label="Address" htmlFor="v-addr">
              <Input id="v-addr" value={v.address} onChange={(e) => setV({ ...v, address: e.target.value })} />
            </Field>
            <Field label="Notes" htmlFor="v-notes" hint="Parking, entrance, contact person…">
              <Textarea id="v-notes" rows={3} value={v.notes} onChange={(e) => setV({ ...v, notes: e.target.value })} />
            </Field>
          </div>
        ) : null}
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button disabled={pending || !v} onClick={() => v && run(() => saveVenue(slug, v.id, { name: v.name, address: v.address, notes: v.notes }), { onOk: onClose })}>
            {pending ? <Loader2 className="animate-spin" /> : null} Save
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function CourtDialog({ slug, form, sports, onClose }: { slug: string; form: CourtForm | null; sports: { id: string; name: string; key: string }[]; onClose: () => void }) {
  const [c, setC] = React.useState<CourtForm | null>(form);
  const [rangeFrom, setRangeFrom] = React.useState("");
  const [rangeTo, setRangeTo] = React.useState("");
  const [weekdays, setWeekdays] = React.useState<number[]>([0, 1, 2, 3, 4, 5, 6]);
  const { run, pending } = useActionRunner();
  if (!c) return null;

  function addRange() {
    if (!c || !rangeFrom) return;
    const end = rangeTo && rangeTo >= rangeFrom ? rangeTo : rangeFrom;
    const out = new Set(c.availableDates);
    for (let d = rangeFrom, i = 0; d <= end && i < 366; d = addDays(d, 1), i++) {
      if (weekdays.includes(new Date(d + "T00:00:00Z").getUTCDay())) out.add(d);
    }
    setC({ ...c, availableDates: [...out].sort() });
  }

  return (
    <Dialog open={!!form} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-xl">
        <DialogHeader>
          <DialogTitle>{c.id ? "Edit court" : "Add court"}</DialogTitle>
          <DialogDescription>Operating hours and dates are used by the auto-scheduler and the “outside hours” conflict check.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Name" htmlFor="c-name" className="sm:col-span-3">
            <Input id="c-name" value={c.name} onChange={(e) => setC({ ...c, name: e.target.value })} />
          </Field>
          <Field label="Opens" htmlFor="c-open">
            <Input id="c-open" type="time" value={c.openTime} onChange={(e) => setC({ ...c, openTime: e.target.value })} />
          </Field>
          <Field label="Closes" htmlFor="c-close">
            <Input id="c-close" type="time" value={c.closeTime} onChange={(e) => setC({ ...c, closeTime: e.target.value })} />
          </Field>
        </div>
        <fieldset className="grid gap-1.5">
          <legend className="mb-1 text-sm font-medium">Sports this court can host</legend>
          <div className="flex flex-wrap gap-3">
            {sports.map((s) => (
              <label key={s.id} className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  className="size-4 accent-[var(--primary)]"
                  checked={c.sportIds.includes(s.id)}
                  onChange={(e) => setC({ ...c, sportIds: e.target.checked ? [...c.sportIds, s.id] : c.sportIds.filter((x) => x !== s.id) })}
                />
                {s.name}
              </label>
            ))}
          </div>
          <p className="text-xs text-muted-foreground">None selected = any sport.</p>
        </fieldset>
        <fieldset className="grid gap-2">
          <legend className="mb-1 text-sm font-medium">Available dates</legend>
          <p className="text-xs text-muted-foreground">Leave empty if the court is available every day of the competition window.</p>
          <div className="flex flex-wrap items-end gap-2">
            <Field label="From">
              <Input type="date" className="h-9" value={rangeFrom} onChange={(e) => setRangeFrom(e.target.value)} />
            </Field>
            <Field label="To (optional)">
              <Input type="date" className="h-9" value={rangeTo} onChange={(e) => setRangeTo(e.target.value)} />
            </Field>
            <Button type="button" size="sm" variant="outline" onClick={addRange} disabled={!rangeFrom}>
              <Plus /> Add dates
            </Button>
          </div>
          <div className="flex flex-wrap gap-2 text-xs">
            {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((d, i) => (
              <label key={d} className="flex items-center gap-1">
                <input type="checkbox" className="accent-[var(--primary)]" checked={weekdays.includes(i)} onChange={(e) => setWeekdays((w) => (e.target.checked ? [...w, i] : w.filter((x) => x !== i)))} />
                {d}
              </label>
            ))}
          </div>
          {c.availableDates.length ? (
            <div className="flex max-h-32 flex-wrap gap-1 overflow-y-auto">
              {c.availableDates.map((d) => (
                <Badge key={d} variant="outline" className="gap-1">
                  {d}
                  <button type="button" aria-label={`Remove ${d}`} onClick={() => setC({ ...c, availableDates: c.availableDates.filter((x) => x !== d) })}>
                    <X className="size-3" />
                  </button>
                </Badge>
              ))}
              <Button type="button" size="sm" variant="ghost" className="h-6 text-xs" onClick={() => setC({ ...c, availableDates: [] })}>
                Clear all
              </Button>
            </div>
          ) : null}
        </fieldset>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button
            disabled={pending}
            onClick={() =>
              run(() => saveCourt(slug, c.id, { venueId: c.venueId, name: c.name, openTime: c.openTime, closeTime: c.closeTime, availableDates: c.availableDates, sportIds: c.sportIds }), { onOk: onClose })
            }
          >
            {pending ? <Loader2 className="animate-spin" /> : null} Save court
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
