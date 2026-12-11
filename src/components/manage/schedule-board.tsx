"use client";
import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertTriangle, CalendarDays, CheckCircle2, ChevronLeft, ChevronRight, GripVertical, List, Loader2, Pencil, Wand2 } from "lucide-react";
import { toast } from "sonner";
import { cn, isoToLocalInput, localInputToIso } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input, Select } from "@/components/ui/input";
import { Field } from "@/components/ui/label";
import { EmptyState } from "@/components/ui/misc";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { SportIcon } from "@/components/league/sport-icon";
import { autoScheduleAction, rescheduleMatch, type ConflictLite } from "@/app/manage/[slug]/schedule/actions";
import { MatchControls } from "./fixture-controls";
import { STATUS_TEXT } from "./labels";
import { statusVariant, type ConsoleMatch } from "./match-row";

export type BoardMatch = ConsoleMatch & {
  competition_id: string;
  court_id: string | null;
  duration_minutes: number;
  sport_id: string;
  round: number;
  entrant1_id: string | null;
  entrant2_id: string | null;
};
type Court = { id: string; name: string; venueName: string; open: string; close: string; sportIds: string[] };
type Comp = { id: string; name: string; sportId: string; startsOn: string | null; endsOn: string | null };
type Sport = { id: string; name: string; key: string };

const CONFLICT_LABEL: Record<string, string> = {
  entrant_double_booked: "Team double-booked",
  player_double_booked: "Player in two matches at once",
  court_double_booked: "Court double-booked",
  official_double_booked: "Official double-booked",
  insufficient_rest: "Not enough rest",
  outside_hours: "Outside court hours",
};

const MOVABLE = new Set(["scheduled", "postponed", "cancelled"]);
const NO_COURT = "__none__";

/* ---------------- date helpers (league-local date keys "YYYY-MM-DD") ---------------- */
function addDays(key: string, n: number) {
  const d = new Date(key + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
function mondayOf(key: string) {
  const dow = new Date(key + "T00:00:00Z").getUTCDay(); // 0 = Sunday
  return addDays(key, -((dow + 6) % 7));
}
function dayLabel(key: string, opts: Intl.DateTimeFormatOptions = { weekday: "short", month: "short", day: "numeric" }) {
  return new Intl.DateTimeFormat("en-PH", { ...opts, timeZone: "UTC" }).format(new Date(key + "T00:00:00Z"));
}
function toMin(t: string) {
  const [h, m] = t.split(":").map(Number);
  return h * 60 + (m || 0);
}
function fromMin(n: number) {
  const c = Math.max(0, Math.min(23 * 60 + 59, n));
  return `${String(Math.floor(c / 60)).padStart(2, "0")}:${String(c % 60).padStart(2, "0")}`;
}

export function ScheduleBoard({
  slug,
  tz,
  tzOffset,
  matches: serverMatches,
  courts,
  competitions,
  sports,
  conflicts,
  focusMatchId,
}: {
  slug: string;
  tz: string;
  tzOffset: number;
  matches: BoardMatch[];
  courts: Court[];
  competitions: Comp[];
  sports: Sport[];
  conflicts: ConflictLite[];
  focusMatchId?: string;
}) {
  const router = useRouter();
  const keyOf = React.useCallback((iso: string) => isoToLocalInput(iso, tzOffset).slice(0, 10), [tzOffset]);
  const timeOf = React.useCallback((iso: string) => isoToLocalInput(iso, tzOffset).slice(11, 16), [tzOffset]);

  // optimistic overrides, dropped whenever fresh server data arrives
  const [overrides, setOverrides] = React.useState<Record<string, { scheduled_at: string | null; court_id: string | null }>>({});
  const [prevServer, setPrevServer] = React.useState(serverMatches);
  if (prevServer !== serverMatches) {
    setPrevServer(serverMatches);
    setOverrides({});
  }
  const matches = React.useMemo(() => serverMatches.map((m) => (overrides[m.id] ? { ...m, ...overrides[m.id] } : m)), [serverMatches, overrides]);

  const [today] = React.useState(() => isoToLocalInput(new Date().toISOString(), tzOffset).slice(0, 10));
  const focus = serverMatches.find((m) => m.id === focusMatchId);
  const [weekStart, setWeekStart] = React.useState(() => {
    if (focus?.scheduled_at) return mondayOf(keyOf(focus.scheduled_at));
    const upcoming = serverMatches.filter((m) => m.scheduled_at && keyOf(m.scheduled_at) >= today).map((m) => keyOf(m.scheduled_at!)).sort()[0];
    return mondayOf(upcoming ?? today);
  });
  const [day, setDay] = React.useState(() => (focus?.scheduled_at ? keyOf(focus.scheduled_at) : today));
  const [view, setView] = React.useState<"calendar" | "list">("calendar");
  const [sportId, setSportId] = React.useState("");
  const [compId, setCompId] = React.useState("");
  const [courtFilter, setCourtFilter] = React.useState("");
  const [fromDate, setFromDate] = React.useState("");
  const [toDate, setToDate] = React.useState("");
  const [editing, setEditing] = React.useState<string | null>(focus ? focus.id : null);
  const [autoOpen, setAutoOpen] = React.useState(false);
  const [dragId, setDragId] = React.useState<string | null>(null);
  const [dropKey, setDropKey] = React.useState<string | null>(null);
  const [showAllConflicts, setShowAllConflicts] = React.useState(false);
  const [busy, setBusy] = React.useState(0);

  const conflictIds = React.useMemo(() => new Set(conflicts.flatMap((c) => c.matchIds)), [conflicts]);
  const venues = [...new Set(courts.map((c) => c.venueName))];
  // The engine's messages name courts by id; show the court's name instead.
  const describe = (message: string) =>
    courts.reduce((msg, c) => msg.replaceAll(c.id, `${c.venueName ? c.venueName + " · " : ""}${c.name}`), message);

  const filtered = matches.filter(
    (m) =>
      (!sportId || m.sport_id === sportId) &&
      (!compId || m.competition_id === compId) &&
      (!courtFilter || (courtFilter.startsWith("venue:") ? courts.find((c) => c.id === m.court_id)?.venueName === courtFilter.slice(6) : m.court_id === courtFilter)),
  );
  const visibleCourts = courts.filter(
    (c) =>
      (!sportId || !c.sportIds.length || c.sportIds.includes(sportId)) &&
      (!courtFilter || (courtFilter.startsWith("venue:") ? c.venueName === courtFilter.slice(6) : c.id === courtFilter)),
  );
  const unscheduled = filtered.filter((m) => !m.scheduled_at && MOVABLE.has(m.status));
  const days = Array.from({ length: 7 }, (_, i) => addDays(weekStart, i));
  const inWeek = filtered.filter((m) => m.scheduled_at && days.includes(keyOf(m.scheduled_at)));
  const needNoCourt = inWeek.some((m) => !m.court_id) && !courtFilter;
  const columns = [...visibleCourts.map((c) => ({ id: c.id, label: c.name, sub: c.venueName })), ...(needNoCourt ? [{ id: NO_COURT, label: "No court", sub: "" }] : [])];

  const cellMatches = (dateKey: string, courtId: string) =>
    filtered
      .filter((m) => m.scheduled_at && keyOf(m.scheduled_at) === dateKey && (courtId === NO_COURT ? !m.court_id : m.court_id === courtId))
      .sort((a, b) => a.scheduled_at!.localeCompare(b.scheduled_at!));

  async function move(m: BoardMatch, scheduledAt: string | null, courtId: string | null, durationMinutes?: number) {
    setOverrides((o) => ({ ...o, [m.id]: { scheduled_at: scheduledAt, court_id: courtId } }));
    setBusy((b) => b + 1);
    try {
      const r = await rescheduleMatch(slug, m.id, { scheduledAt, courtId, durationMinutes });
      if (!r.ok) {
        toast.error(r.error);
        setOverrides((o) => {
          const n = { ...o };
          delete n[m.id];
          return n;
        });
        return false;
      }
      const cs = r.data?.conflicts ?? [];
      if (cs.length) {
        toast.warning(`Moved, but this creates ${cs.length} conflict${cs.length === 1 ? "" : "s"}`, { description: cs.slice(0, 3).map((c) => describe(c.message)).join("\n"), duration: 8000 });
      } else toast.success(r.message ?? "Saved");
      router.refresh();
      return true;
    } finally {
      setBusy((b) => b - 1);
    }
  }

  function dropOnCell(dateKey: string, courtId: string, ev: React.DragEvent) {
    ev.preventDefault();
    setDropKey(null);
    const id = ev.dataTransfer.getData("text/x-match") || dragId;
    setDragId(null);
    const m = matches.find((x) => x.id === id);
    if (!m) return;
    if (!MOVABLE.has(m.status)) return void toast.error("Only matches that haven't started can be moved.");
    let time = m.scheduled_at ? timeOf(m.scheduled_at) : null;
    if (!time) {
      // first free time after the last match in this cell (or the court's opening time)
      const court = courts.find((c) => c.id === courtId);
      const others = cellMatches(dateKey, courtId).filter((x) => x.id !== m.id);
      const last = others[others.length - 1];
      time = last ? fromMin(toMin(timeOf(last.scheduled_at!)) + last.duration_minutes + 10) : (court?.open ?? "08:00");
    }
    const iso = localInputToIso(`${dateKey}T${time}`, tzOffset);
    const target = courtId === NO_COURT ? null : courtId;
    if (iso === m.scheduled_at && target === m.court_id) return;
    void move(m, iso, target);
  }

  const dragProps = (m: BoardMatch) =>
    MOVABLE.has(m.status)
      ? {
          draggable: true,
          onDragStart: (e: React.DragEvent) => {
            e.dataTransfer.setData("text/x-match", m.id);
            e.dataTransfer.effectAllowed = "move";
            setDragId(m.id);
          },
          onDragEnd: () => {
            setDragId(null);
            setDropKey(null);
          },
        }
      : {};

  const dropProps = (key: string, onDrop: (e: React.DragEvent) => void) => ({
    onDragOver: (e: React.DragEvent) => {
      if (!dragId) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = "move";
      if (dropKey !== key) setDropKey(key);
    },
    onDragLeave: () => setDropKey((k) => (k === key ? null : k)),
    onDrop,
  });

  const renderCard = (m: BoardMatch, compact?: boolean) => {
    const conflict = conflictIds.has(m.id);
    return (
      <div
        key={m.id}
        {...dragProps(m)}
        className={cn(
          "group relative rounded-md border bg-card p-1.5 text-xs shadow-xs",
          MOVABLE.has(m.status) && "cursor-grab active:cursor-grabbing",
          conflict && "border-destructive ring-1 ring-destructive/40",
          dragId === m.id && "opacity-40",
          m.status === "cancelled" && "opacity-60 line-through",
          overrides[m.id] && "animate-pulse",
        )}
      >
        <div className="flex items-center gap-1 text-[11px] text-muted-foreground">
          {m.sport ? <SportIcon sport={m.sport.sport_key} className="size-3" /> : null}
          <span className="font-score text-[13px] font-semibold text-foreground">{m.scheduled_at ? timeOf(m.scheduled_at) : "—"}</span>
          <span className="truncate">{m.competition?.name}</span>
          {conflict ? <AlertTriangle className="ml-auto size-3 shrink-0 text-destructive" aria-label="Has conflicts" /> : null}
        </div>
        <div className={cn("truncate font-medium", compact ? "" : "mt-0.5")}>
          {m.e1?.name ?? "TBD"} – {m.e2?.name ?? "TBD"}
        </div>
        <div className="mt-0.5 flex items-center gap-1">
          {m.status !== "scheduled" ? (
            <Badge variant={statusVariant(m.status)} className="px-1.5 py-0 text-[10px]">
              {STATUS_TEXT[m.status]}
            </Badge>
          ) : (
            <span className="truncate text-[11px] text-muted-foreground">{m.label || m.key}</span>
          )}
          <button
            type="button"
            onClick={() => setEditing(m.id)}
            className="ml-auto rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            aria-label={`Edit time or court: ${m.e1?.name ?? "TBD"} vs ${m.e2?.name ?? "TBD"}`}
          >
            <Pencil className="size-3" />
          </button>
        </div>
      </div>
    );
  };

  const editingMatch = matches.find((m) => m.id === editing) ?? null;
  const shownConflicts = showAllConflicts ? conflicts : conflicts.slice(0, 6);

  return (
    <div className="grid gap-5">
      {/* conflicts */}
      <section aria-labelledby="conflicts-title" className={cn("rounded-xl border p-4", conflicts.length ? "border-destructive/40 bg-destructive/5" : "border-success/30 bg-success/5")}>
        <div className="flex flex-wrap items-center gap-2">
          {conflicts.length ? <AlertTriangle className="size-5 text-destructive" /> : <CheckCircle2 className="size-5 text-success" />}
          <h2 id="conflicts-title" className="font-semibold">
            {conflicts.length ? `${conflicts.length} scheduling conflict${conflicts.length === 1 ? "" : "s"}` : "No scheduling conflicts"}
          </h2>
          {busy ? <Loader2 className="size-4 animate-spin text-muted-foreground" aria-label="Saving" /> : null}
          <span className="text-xs text-muted-foreground">Teams, players across sports, courts, officials and rest time — re-checked after every change.</span>
        </div>
        {conflicts.length ? (
          <ul className="mt-3 grid gap-2">
            {shownConflicts.map((c, i) => (
              <li key={i} className="rounded-lg border bg-card p-2.5 text-sm">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant="destructive">{CONFLICT_LABEL[c.type] ?? c.type}</Badge>
                  <span>{describe(c.message)}</span>
                </div>
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {c.matchIds.map((id, j) => {
                    const m = matches.find((x) => x.id === id);
                    return (
                      <span key={id} className="inline-flex items-center gap-1">
                        <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => setEditing(id)}>
                          <Pencil className="size-3" /> {c.labels[j] ?? "Match"}
                        </Button>
                        {m ? (
                          <Link href={`/manage/${slug}/competitions/${m.competition_id}?tab=fixtures`} className="text-xs text-muted-foreground underline-offset-2 hover:underline">
                            view
                          </Link>
                        ) : null}
                      </span>
                    );
                  })}
                </div>
              </li>
            ))}
            {conflicts.length > 6 ? (
              <li>
                <Button size="sm" variant="ghost" onClick={() => setShowAllConflicts((v) => !v)}>
                  {showAllConflicts ? "Show fewer" : `Show all ${conflicts.length}`}
                </Button>
              </li>
            ) : null}
          </ul>
        ) : null}
      </section>

      {/* toolbar */}
      <div className="flex flex-wrap items-end gap-2">
        <div className="inline-flex rounded-lg bg-muted p-1" role="tablist" aria-label="View">
          <Button role="tab" aria-selected={view === "calendar"} size="sm" variant={view === "calendar" ? "outline" : "ghost"} onClick={() => setView("calendar")}>
            <CalendarDays /> Calendar
          </Button>
          <Button role="tab" aria-selected={view === "list"} size="sm" variant={view === "list" ? "outline" : "ghost"} onClick={() => setView("list")}>
            <List /> List
          </Button>
        </div>
        <Select aria-label="Filter by sport" className="h-9 w-auto" value={sportId} onChange={(e) => { setSportId(e.target.value); setCompId(""); }}>
          <option value="">All sports</option>
          {sports.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </Select>
        <Select aria-label="Filter by competition" className="h-9 w-auto max-w-56" value={compId} onChange={(e) => setCompId(e.target.value)}>
          <option value="">All competitions</option>
          {competitions.filter((c) => !sportId || c.sportId === sportId).map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </Select>
        <Select aria-label="Filter by venue or court" className="h-9 w-auto max-w-56" value={courtFilter} onChange={(e) => setCourtFilter(e.target.value)}>
          <option value="">All venues & courts</option>
          {venues.map((v) => (
            <optgroup key={v} label={v || "Venue"}>
              <option value={`venue:${v}`}>All of {v || "venue"}</option>
              {courts.filter((c) => c.venueName === v).map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </optgroup>
          ))}
        </Select>
        <Button size="sm" variant="brand" className="ml-auto" onClick={() => setAutoOpen(true)} disabled={!competitions.length}>
          <Wand2 /> Auto-schedule
        </Button>
      </div>

      {/* unscheduled tray */}
      <section
        aria-label="Unscheduled matches"
        {...dropProps("tray", (e) => {
          e.preventDefault();
          setDropKey(null);
          const id = e.dataTransfer.getData("text/x-match") || dragId;
          setDragId(null);
          const m = matches.find((x) => x.id === id);
          if (m?.scheduled_at) void move(m, null, null);
        })}
        className={cn("rounded-xl border border-dashed p-3", dropKey === "tray" && "border-primary bg-primary/5")}
      >
        <div className="mb-2 flex items-center gap-2 text-sm">
          <GripVertical className="size-4 text-muted-foreground" />
          <span className="font-medium">Unscheduled ({unscheduled.length})</span>
          <span className="text-xs text-muted-foreground">Drag onto a day/court — or drop a scheduled match here to unschedule it.</span>
        </div>
        {unscheduled.length ? (
          <div className="flex max-h-44 flex-wrap gap-2 overflow-y-auto">
            {unscheduled.slice(0, 80).map((m) => (
              <div key={m.id} className="w-48">
                {renderCard(m, true)}
              </div>
            ))}
            {unscheduled.length > 80 ? <span className="self-center text-xs text-muted-foreground">+{unscheduled.length - 80} more — use auto-schedule</span> : null}
          </div>
        ) : (
          <p className="text-xs text-muted-foreground">Every match has a time.</p>
        )}
      </section>

      {view === "calendar" ? (
        <>
          {/* week navigation */}
          <div className="hidden items-center gap-2 md:flex">
            <Button size="icon-sm" variant="outline" aria-label="Previous week" onClick={() => setWeekStart((w) => addDays(w, -7))}>
              <ChevronLeft />
            </Button>
            <Button size="sm" variant="outline" onClick={() => setWeekStart(mondayOf(today))}>
              This week
            </Button>
            <Button size="icon-sm" variant="outline" aria-label="Next week" onClick={() => setWeekStart((w) => addDays(w, 7))}>
              <ChevronRight />
            </Button>
            <span className="ml-2 font-medium">
              {dayLabel(weekStart, { month: "long", day: "numeric" })} – {dayLabel(addDays(weekStart, 6), { month: "long", day: "numeric", year: "numeric" })}
            </span>
            <span className="text-xs text-muted-foreground">({tz})</span>
          </div>

          {/* desktop week grid: days × courts */}
          <div className="hidden overflow-x-auto rounded-xl border bg-card md:block">
            {columns.length ? (
              <div className="grid min-w-max" style={{ gridTemplateColumns: `7.5rem repeat(${columns.length}, minmax(11rem, 1fr))` }}>
                <div className="sticky left-0 z-10 border-b border-r bg-muted/60 p-2 text-xs font-semibold text-muted-foreground">Day</div>
                {columns.map((c) => (
                  <div key={c.id} className="border-b border-r bg-muted/60 p-2 text-xs last:border-r-0">
                    <div className="font-semibold">{c.label}</div>
                    {c.sub ? <div className="truncate text-muted-foreground">{c.sub}</div> : null}
                  </div>
                ))}
                {days.map((d) => (
                  <React.Fragment key={d}>
                    <div className={cn("sticky left-0 z-10 border-b border-r bg-card p-2 text-sm", d === today && "bg-brand/10 font-semibold")}>
                      {dayLabel(d)}
                    </div>
                    {columns.map((c) => {
                      const key = `${d}|${c.id}`;
                      const ms = cellMatches(d, c.id);
                      return (
                        <div
                          key={key}
                          {...dropProps(key, (e) => dropOnCell(d, c.id, e))}
                          aria-label={`${dayLabel(d)}, ${c.label}`}
                          className={cn("grid min-h-20 content-start gap-1 border-b border-r p-1 last:border-r-0", dropKey === key && "bg-primary/10 ring-2 ring-inset ring-primary")}
                        >
                          {ms.map((m) => renderCard(m))}
                        </div>
                      );
                    })}
                  </React.Fragment>
                ))}
              </div>
            ) : (
              <EmptyState title="No courts" description="Add venues and courts to use the calendar." action={<Button asChild size="sm"><Link href={`/manage/${slug}/venues`}>Add venues</Link></Button>} className="m-4" />
            )}
          </div>

          {/* mobile day view */}
          <div className="grid gap-3 md:hidden">
            <div className="flex items-center gap-2">
              <Button size="icon-sm" variant="outline" aria-label="Previous day" onClick={() => setDay((d) => addDays(d, -1))}>
                <ChevronLeft />
              </Button>
              <Input type="date" aria-label="Day" className="h-9 flex-1" value={day} onChange={(e) => e.target.value && setDay(e.target.value)} />
              <Button size="icon-sm" variant="outline" aria-label="Next day" onClick={() => setDay((d) => addDays(d, 1))}>
                <ChevronRight />
              </Button>
            </div>
            <div className="text-sm font-medium">{dayLabel(day, { weekday: "long", month: "long", day: "numeric" })}</div>
            {[...visibleCourts.map((c) => ({ id: c.id, label: `${c.venueName ? c.venueName + " · " : ""}${c.name}` })), { id: NO_COURT, label: "No court assigned" }].map((c) => {
              const ms = cellMatches(day, c.id);
              if (c.id === NO_COURT && !ms.length) return null;
              const key = `${day}|${c.id}`;
              return (
                <section key={c.id} {...dropProps(key, (e) => dropOnCell(day, c.id, e))} className={cn("rounded-xl border bg-card p-2", dropKey === key && "ring-2 ring-primary")}>
                  <h3 className="mb-1.5 px-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">{c.label}</h3>
                  {ms.length ? (
                    <div className="grid gap-1.5">
                      {ms.map((m) => renderCard(m))}
                    </div>
                  ) : (
                    <p className="px-1 py-2 text-xs text-muted-foreground">No matches</p>
                  )}
                </section>
              );
            })}
          </div>
        </>
      ) : (
        <ListView
          matches={filtered.filter((m) => {
            const k = m.scheduled_at ? keyOf(m.scheduled_at) : "";
            return (!fromDate || (k && k >= fromDate)) && (!toDate || (k && k <= toDate));
          })}
          slug={slug}
          tz={tz}
          conflictIds={conflictIds}
          onEdit={setEditing}
          fromDate={fromDate}
          toDate={toDate}
          setFromDate={setFromDate}
          setToDate={setToDate}
          courts={courts}
        />
      )}

      <EditMatchDialog
        key={editingMatch?.id ?? "none"}
        match={editingMatch}
        courts={courts}
        tzOffset={tzOffset}
        onClose={() => setEditing(null)}
        onSave={async (iso, courtId, duration) => {
          if (!editingMatch) return;
          if (await move(editingMatch, iso, courtId, duration)) setEditing(null);
        }}
      />
      <AutoScheduleDialog open={autoOpen} onOpenChange={setAutoOpen} slug={slug} competitions={competitions.filter((c) => !sportId || c.sportId === sportId)} courts={courts} today={today} defaultCompId={compId} />
    </div>
  );
}

function ListView({
  matches,
  slug,
  tz,
  conflictIds,
  onEdit,
  fromDate,
  toDate,
  setFromDate,
  setToDate,
  courts,
}: {
  matches: BoardMatch[];
  slug: string;
  tz: string;
  conflictIds: Set<string>;
  onEdit: (id: string) => void;
  fromDate: string;
  toDate: string;
  setFromDate: (v: string) => void;
  setToDate: (v: string) => void;
  courts: Court[];
}) {
  const fmt = new Intl.DateTimeFormat("en-PH", { timeZone: tz, weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
  const courtLabel = new Map(courts.map((c) => [c.id, `${c.venueName ? c.venueName + " · " : ""}${c.name}`]));
  const sorted = [...matches].sort((a, b) => (a.scheduled_at ?? "9999").localeCompare(b.scheduled_at ?? "9999") || a.round - b.round);
  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap items-end gap-2">
        <Field label="From">
          <Input type="date" className="h-9" value={fromDate} onChange={(e) => setFromDate(e.target.value)} />
        </Field>
        <Field label="To">
          <Input type="date" className="h-9" value={toDate} onChange={(e) => setToDate(e.target.value)} />
        </Field>
        {fromDate || toDate ? (
          <Button size="sm" variant="ghost" onClick={() => { setFromDate(""); setToDate(""); }}>
            Clear dates
          </Button>
        ) : null}
        <span className="ml-auto text-sm text-muted-foreground">{sorted.length} matches</span>
      </div>
      <div className="rounded-xl border bg-card">
        <Table>
          <THead>
            <TR>
              <TH>When</TH>
              <TH>Match</TH>
              <TH>Competition</TH>
              <TH>Court</TH>
              <TH>Status</TH>
              <TH className="text-right">Actions</TH>
            </TR>
          </THead>
          <TBody>
            {sorted.slice(0, 500).map((m) => (
              <TR key={m.id} className={conflictIds.has(m.id) ? "bg-destructive/5" : undefined}>
                <TD className="font-score text-sm">
                  {conflictIds.has(m.id) ? <AlertTriangle className="mr-1 inline size-3.5 text-destructive" aria-label="Conflict" /> : null}
                  {m.scheduled_at ? fmt.format(new Date(m.scheduled_at)) : <span className="text-muted-foreground">Unscheduled</span>}
                </TD>
                <TD className="max-w-64 truncate font-medium">
                  {m.e1?.name ?? "TBD"} vs {m.e2?.name ?? "TBD"}
                  <div className="text-xs font-normal text-muted-foreground">{m.label || m.key}</div>
                </TD>
                <TD className="text-sm">{m.competition?.name}</TD>
                <TD className="text-sm">{m.court_id ? courtLabel.get(m.court_id) : "—"}</TD>
                <TD>
                  <Badge variant={statusVariant(m.status)}>{STATUS_TEXT[m.status]}</Badge>
                </TD>
                <TD className="text-right">
                  <div className="inline-flex items-center gap-1">
                    {MOVABLE.has(m.status) ? (
                      <Button size="sm" variant="ghost" onClick={() => onEdit(m.id)}>
                        <Pencil /> Edit
                      </Button>
                    ) : null}
                    <MatchControls slug={slug} match={{ id: m.id, status: m.status, e1: m.e1?.name ?? null, e2: m.e2?.name ?? null, label: m.label || m.key }} />
                  </div>
                </TD>
              </TR>
            ))}
          </TBody>
        </Table>
        {!sorted.length ? <EmptyState title="No matches" description="Generate fixtures in a competition first." className="m-4" /> : null}
      </div>
    </div>
  );
}

function EditMatchDialog({
  match,
  courts,
  tzOffset,
  onClose,
  onSave,
}: {
  match: BoardMatch | null;
  courts: Court[];
  tzOffset: number;
  onClose: () => void;
  onSave: (iso: string | null, courtId: string | null, duration: number) => Promise<void>;
}) {
  const [when, setWhen] = React.useState(match?.scheduled_at ? isoToLocalInput(match.scheduled_at, tzOffset) : "");
  const [courtId, setCourtId] = React.useState(match?.court_id ?? "");
  const [duration, setDuration] = React.useState(match?.duration_minutes ?? 60);
  const [saving, setSaving] = React.useState(false);
  const movable = !!match && MOVABLE.has(match.status);
  const fitting = courts.filter((c) => !match || !c.sportIds.length || c.sportIds.includes(match.sport_id));

  async function save(clear = false) {
    setSaving(true);
    try {
      await onSave(clear || !when ? null : localInputToIso(when, tzOffset), clear ? null : courtId || null, duration);
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open={!!match} onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Edit time & court</DialogTitle>
          <DialogDescription>
            {match ? `${match.e1?.name ?? "TBD"} vs ${match.e2?.name ?? "TBD"} · ${match.competition?.name ?? ""} · ${match.label || match.key}` : null}
          </DialogDescription>
        </DialogHeader>
        {!movable ? <p className="text-sm text-muted-foreground">This match has already started or finished and can&apos;t be moved.</p> : null}
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Date & time" htmlFor="em-when" className="sm:col-span-2">
            <Input id="em-when" type="datetime-local" value={when} disabled={!movable} onChange={(e) => setWhen(e.target.value)} />
          </Field>
          <Field label="Court" htmlFor="em-court">
            <Select id="em-court" value={courtId} disabled={!movable} onChange={(e) => setCourtId(e.target.value)}>
              <option value="">No court</option>
              {fitting.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.venueName ? `${c.venueName} · ` : ""}
                  {c.name} ({c.open}–{c.close})
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Duration (minutes)" htmlFor="em-dur">
            <Input id="em-dur" type="number" min={5} max={600} value={duration} disabled={!movable} onChange={(e) => setDuration(Number(e.target.value) || 60)} />
          </Field>
        </div>
        <p className="text-xs text-muted-foreground">Conflicts don&apos;t block a change — you&apos;ll get a warning and they appear in the conflict panel.</p>
        <DialogFooter>
          {match?.scheduled_at && movable ? (
            <Button variant="ghost" className="sm:mr-auto" disabled={saving} onClick={() => save(true)}>
              Unschedule
            </Button>
          ) : null}
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button disabled={!movable || saving} onClick={() => save(false)}>
            {saving ? <Loader2 className="animate-spin" /> : null} Save
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function AutoScheduleDialog({
  open,
  onOpenChange,
  slug,
  competitions,
  courts,
  today,
  defaultCompId,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  slug: string;
  competitions: Comp[];
  courts: Court[];
  today: string;
  defaultCompId: string;
}) {
  const router = useRouter();
  const [compId, setCompId] = React.useState("");
  const [start, setStart] = React.useState("");
  const [end, setEnd] = React.useState("");
  const [courtIds, setCourtIds] = React.useState<string[]>([]);
  const [onlyUnscheduled, setOnlyUnscheduled] = React.useState(true);
  const [weekdays, setWeekdays] = React.useState<number[]>([0, 1, 2, 3, 4, 5, 6]);
  const [roundPerDate, setRoundPerDate] = React.useState(false);
  const [pending, startTransition] = React.useTransition();
  const comp = competitions.find((c) => c.id === compId);
  const fitting = courts.filter((c) => !comp || !c.sportIds.length || c.sportIds.includes(comp.sportId));

  function pick(id: string) {
    const c = competitions.find((x) => x.id === id);
    setCompId(id);
    const s = c?.startsOn && c.startsOn >= today ? c.startsOn : today;
    setStart(s);
    setEnd(c?.endsOn && c.endsOn >= s ? c.endsOn : addDays(s, 13));
    setCourtIds(courts.filter((x) => !c || !x.sportIds.length || x.sportIds.includes(c.sportId)).map((x) => x.id));
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (o) pick(defaultCompId || competitions[0]?.id || "");
        onOpenChange(o);
      }}
    >
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Auto-schedule a competition</DialogTitle>
          <DialogDescription>Places matches into free court slots within each court&apos;s hours, avoiding team, player (across sports), court and official clashes and respecting rest time.</DialogDescription>
        </DialogHeader>
        <Field label="Competition" htmlFor="as-comp">
          <Select id="as-comp" value={compId} onChange={(e) => pick(e.target.value)}>
            {competitions.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </Select>
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="From" htmlFor="as-start">
            <Input id="as-start" type="date" value={start} onChange={(e) => setStart(e.target.value)} />
          </Field>
          <Field label="To" htmlFor="as-end">
            <Input id="as-end" type="date" value={end} onChange={(e) => setEnd(e.target.value)} />
          </Field>
        </div>
        <fieldset className="grid gap-1.5">
          <legend className="mb-1 text-sm font-medium">Courts</legend>
          {fitting.length ? (
            fitting.map((c) => (
              <label key={c.id} className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  className="size-4 accent-[var(--primary)]"
                  checked={courtIds.includes(c.id)}
                  onChange={(e) => setCourtIds((s) => (e.target.checked ? [...s, c.id] : s.filter((x) => x !== c.id)))}
                />
                {c.venueName ? `${c.venueName} · ` : ""}
                {c.name} <span className="text-xs text-muted-foreground">({c.open}–{c.close})</span>
              </label>
            ))
          ) : (
            <p className="text-sm text-muted-foreground">No courts can host this sport. Add courts under Venues.</p>
          )}
        </fieldset>
        <fieldset className="grid gap-1.5">
          <legend className="mb-1 text-sm font-medium">Play days</legend>
          <div className="flex flex-wrap gap-1.5">
            {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((d, i) => (
              <label key={d} className={cn("flex cursor-pointer items-center gap-1 rounded-md border px-2 py-1 text-xs", weekdays.includes(i) && "border-primary bg-primary/5")}>
                <input
                  type="checkbox"
                  className="size-3.5 accent-[var(--primary)]"
                  checked={weekdays.includes(i)}
                  onChange={(e) => setWeekdays((w) => (e.target.checked ? [...w, i].sort() : w.filter((x) => x !== i)))}
                />
                {d}
              </label>
            ))}
          </div>
        </fieldset>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" className="size-4 accent-[var(--primary)]" checked={roundPerDate} onChange={(e) => setRoundPerDate(e.target.checked)} />
          One round per play date (e.g. weekly leagues)
        </label>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" className="size-4 accent-[var(--primary)]" checked={onlyUnscheduled} onChange={(e) => setOnlyUnscheduled(e.target.checked)} />
          Only schedule matches without a time (keep existing times)
        </label>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button
            disabled={pending || !compId || !start || !end || !courtIds.length || !weekdays.length}
            onClick={() =>
              startTransition(async () => {
                const r = await autoScheduleAction(slug, compId, { startDate: start, endDate: end, courtIds, onlyUnscheduled, weekdays, roundPerDate });
                if (!r.ok) return void toast.error(r.error);
                if (r.data?.unscheduled) toast.warning(r.message ?? "Some matches didn't fit");
                else toast.success(r.message ?? "Scheduled");
                onOpenChange(false);
                router.refresh();
              })
            }
          >
            {pending ? <Loader2 className="animate-spin" /> : <Wand2 />} Schedule
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
