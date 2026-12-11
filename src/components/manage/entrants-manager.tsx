"use client";
import * as React from "react";
import { Check, GripVertical, Loader2, Plus, Save, Undo2, UserMinus, X } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input, Select } from "@/components/ui/input";
import { Field } from "@/components/ui/label";
import { EmptyState } from "@/components/ui/misc";
import { addEntrant, setEntrantStatus, updateEntrants } from "@/app/manage/[slug]/competitions/[id]/actions";
import { useActionRunner } from "./competition-dialogs";

export type ManagedEntrant = {
  id: string;
  name: string;
  status: "pending" | "approved" | "rejected" | "withdrawn";
  seed: number | null;
  division_id: string | null;
  group_label: string | null;
  team_id: string | null;
  roster: string[];
};

type Edit = { seed: number | null; division_id: string | null; group_label: string | null };

const STATUS_VARIANT = { pending: "warning", approved: "success", rejected: "destructive", withdrawn: "secondary" } as const;

export function EntrantsManager({
  slug,
  competitionId,
  entrantType,
  entrants,
  divisions,
  teams,
  players,
  showGroups,
}: {
  slug: string;
  competitionId: string;
  entrantType: "team" | "singles" | "doubles" | "mixed_doubles";
  entrants: ManagedEntrant[];
  divisions: { id: string; name: string }[];
  teams: { id: string; name: string }[];
  players: { id: string; name: string; gender: string | null }[];
  showGroups: boolean;
}) {
  const [filter, setFilter] = React.useState<"all" | ManagedEntrant["status"]>("all");
  const [edits, setEdits] = React.useState<Record<string, Edit>>({});
  const [order, setOrder] = React.useState<string[] | null>(null);
  const [dragId, setDragId] = React.useState<string | null>(null);
  const { run, pending } = useActionRunner();

  const base = (e: ManagedEntrant): Edit => ({ seed: e.seed, division_id: e.division_id, group_label: e.group_label });
  const current = (e: ManagedEntrant): Edit => edits[e.id] ?? base(e);
  const dirty = Object.keys(edits).length > 0 || order !== null;

  const approved = entrants.filter((e) => e.status === "approved");
  const approvedSorted = order
    ? order.map((id) => approved.find((e) => e.id === id)!).filter(Boolean)
    : [...approved].sort((a, b) => (current(a).seed ?? 1e9) - (current(b).seed ?? 1e9) || a.name.localeCompare(b.name));
  const others = entrants.filter((e) => e.status !== "approved" && (filter === "all" || e.status === filter));
  const counts = { pending: 0, approved: 0, rejected: 0, withdrawn: 0 } as Record<ManagedEntrant["status"], number>;
  for (const e of entrants) counts[e.status]++;

  function patch(id: string, p: Partial<Edit>) {
    const e = entrants.find((x) => x.id === id)!;
    setEdits((s) => ({ ...s, [id]: { ...current(e), ...p } }));
  }

  /** Drag reorder → seeds 1..n follow the list order. */
  function moveTo(dragged: string, target: string) {
    const ids = approvedSorted.map((e) => e.id);
    const from = ids.indexOf(dragged);
    const to = ids.indexOf(target);
    if (from < 0 || to < 0 || from === to) return;
    ids.splice(to, 0, ids.splice(from, 1)[0]);
    setOrder(ids);
    setEdits((s) => {
      const next = { ...s };
      ids.forEach((id, i) => {
        const e = entrants.find((x) => x.id === id)!;
        next[id] = { ...(s[id] ?? base(e)), seed: i + 1 };
      });
      return next;
    });
  }

  function save() {
    const updates = Object.entries(edits).map(([id, e]) => ({ id, seed: e.seed, division_id: e.division_id, group_label: e.group_label || null }));
    void run(() => updateEntrants(slug, competitionId, updates), {
      onOk: () => {
        setEdits({});
        setOrder(null);
      },
    });
  }

  const statusButtons = (e: ManagedEntrant) => (
    <div className="flex flex-wrap justify-end gap-1">
      {e.status !== "approved" && e.status !== "withdrawn" ? (
        <Button size="sm" variant="outline" disabled={pending} onClick={() => run(() => setEntrantStatus(slug, competitionId, e.id, "approved"))}>
          <Check /> Approve
        </Button>
      ) : null}
      {e.status === "pending" ? (
        <Button size="sm" variant="ghost" disabled={pending} onClick={() => run(() => setEntrantStatus(slug, competitionId, e.id, "rejected"))}>
          <X /> Reject
        </Button>
      ) : null}
      {e.status === "approved" ? (
        <Button
          size="sm"
          variant="ghost"
          disabled={pending}
          onClick={() => {
            if (window.confirm(`Withdraw ${e.name}? Existing fixtures keep their slot until you reset them.`)) void run(() => setEntrantStatus(slug, competitionId, e.id, "withdrawn"));
          }}
        >
          <UserMinus /> Withdraw
        </Button>
      ) : null}
      {e.status === "rejected" || e.status === "withdrawn" ? (
        <Button size="sm" variant="ghost" disabled={pending} onClick={() => run(() => setEntrantStatus(slug, competitionId, e.id, "pending"))}>
          <Undo2 /> Reopen
        </Button>
      ) : null}
    </div>
  );

  return (
    <div className="grid gap-6">
      <div className="flex flex-wrap items-center gap-2">
        <AddEntrantDialog slug={slug} competitionId={competitionId} entrantType={entrantType} divisions={divisions} teams={teams} players={players} />
        {dirty ? (
          <>
            <Button size="sm" variant="brand" onClick={save} disabled={pending}>
              {pending ? <Loader2 className="animate-spin" /> : <Save />} Save seeding & assignments
            </Button>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => {
                setEdits({});
                setOrder(null);
              }}
            >
              Discard
            </Button>
          </>
        ) : null}
      </div>

      <section>
        <h3 className="mb-1 font-semibold">Approved ({approved.length})</h3>
        <p className="mb-3 text-xs text-muted-foreground">Drag rows (or edit the seed numbers) to set seeding — seed 1 is the top seed. Seeds, divisions and groups are used when fixtures are generated.</p>
        {approvedSorted.length ? (
          <ol className="grid gap-1.5">
            {approvedSorted.map((e) => {
              const c = current(e);
              return (
                <li
                  key={e.id}
                  draggable
                  onDragStart={(ev) => {
                    setDragId(e.id);
                    ev.dataTransfer.effectAllowed = "move";
                  }}
                  onDragOver={(ev) => {
                    ev.preventDefault();
                    if (dragId && dragId !== e.id) moveTo(dragId, e.id);
                  }}
                  onDragEnd={() => setDragId(null)}
                  className={cn("grid grid-cols-[auto_4.5rem_1fr] items-center gap-2 rounded-lg border bg-card p-2 sm:grid-cols-[auto_4.5rem_1fr_10rem_5rem_auto]", dragId === e.id && "opacity-50", edits[e.id] && "border-brand/50")}
                >
                  <GripVertical className="size-4 cursor-grab text-muted-foreground" aria-hidden />
                  <Input
                    type="number"
                    min={1}
                    aria-label={`Seed for ${e.name}`}
                    className="h-9"
                    value={c.seed ?? ""}
                    onChange={(ev) => {
                      setOrder(null);
                      patch(e.id, { seed: ev.target.value ? Number(ev.target.value) : null });
                    }}
                  />
                  <div className="min-w-0">
                    <div className="truncate font-medium">{e.name}</div>
                    {e.roster.length ? <div className="truncate text-xs text-muted-foreground">{e.roster.join(", ")}</div> : null}
                  </div>
                  {divisions.length ? (
                    <Select aria-label={`Division for ${e.name}`} className="col-span-2 h-9 sm:col-span-1" value={c.division_id ?? ""} onChange={(ev) => patch(e.id, { division_id: ev.target.value || null })}>
                      <option value="">No division</option>
                      {divisions.map((d) => (
                        <option key={d.id} value={d.id}>
                          {d.name}
                        </option>
                      ))}
                    </Select>
                  ) : (
                    <span className="hidden sm:block" />
                  )}
                  {showGroups ? (
                    <Input aria-label={`Group for ${e.name}`} placeholder="Group" maxLength={3} className="h-9 uppercase" value={c.group_label ?? ""} onChange={(ev) => patch(e.id, { group_label: ev.target.value || null })} />
                  ) : (
                    <span className="hidden sm:block" />
                  )}
                  <div className="col-span-3 sm:col-span-1">{statusButtons(e)}</div>
                </li>
              );
            })}
          </ol>
        ) : (
          <EmptyState title="No approved entries yet" description="Approve registrations below or add an entry directly." className="py-6" />
        )}
      </section>

      <section>
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <h3 className="font-semibold">Other entries</h3>
          <div className="ml-auto flex flex-wrap gap-1">
            {(["all", "pending", "rejected", "withdrawn"] as const).map((f) => (
              <Button key={f} size="sm" variant={filter === f ? "secondary" : "ghost"} onClick={() => setFilter(f)}>
                {f === "all" ? "All" : f[0].toUpperCase() + f.slice(1)}
                {f !== "all" ? ` (${counts[f]})` : ""}
              </Button>
            ))}
          </div>
        </div>
        {others.length ? (
          <ul className="grid gap-1.5">
            {others.map((e) => (
              <li key={e.id} className="flex flex-wrap items-center gap-2 rounded-lg border bg-card p-2.5">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="truncate font-medium">{e.name}</span>
                    <Badge variant={STATUS_VARIANT[e.status]}>{e.status}</Badge>
                  </div>
                  {e.roster.length ? <div className="truncate text-xs text-muted-foreground">{e.roster.join(", ")}</div> : <div className="text-xs text-muted-foreground">No players on the roster yet</div>}
                </div>
                {statusButtons(e)}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted-foreground">Nothing here.</p>
        )}
      </section>
    </div>
  );
}

function AddEntrantDialog({
  slug,
  competitionId,
  entrantType,
  divisions,
  teams,
  players,
}: {
  slug: string;
  competitionId: string;
  entrantType: "team" | "singles" | "doubles" | "mixed_doubles";
  divisions: { id: string; name: string }[];
  teams: { id: string; name: string }[];
  players: { id: string; name: string; gender: string | null }[];
}) {
  const isTeam = entrantType === "team";
  const need = entrantType === "singles" ? 1 : 2;
  const [open, setOpen] = React.useState(false);
  const [teamId, setTeamId] = React.useState("");
  const [picked, setPicked] = React.useState<string[]>([]);
  const [name, setName] = React.useState("");
  const [q, setQ] = React.useState("");
  const [divisionId, setDivisionId] = React.useState("");
  const { run, pending } = useActionRunner();
  const shown = players.filter((p) => p.name.toLowerCase().includes(q.toLowerCase())).slice(0, 60);

  function submit() {
    if (isTeam && !teamId) return toast.error("Choose a team");
    if (!isTeam && picked.length !== need) return toast.error(`Choose ${need} player${need === 1 ? "" : "s"}`);
    void run(
      () =>
        addEntrant(slug, competitionId, isTeam ? { mode: "team", teamId, playerIds: picked, divisionId: divisionId || null } : { mode: "players", playerIds: picked, name, divisionId: divisionId || null }),
      {
        onOk: () => {
          setOpen(false);
          setTeamId("");
          setPicked([]);
          setName("");
        },
      },
    );
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm" variant="outline">
          <Plus /> Add entry
        </Button>
      </DialogTrigger>
      <DialogContent className="max-w-xl">
        <DialogHeader>
          <DialogTitle>Add an entry</DialogTitle>
          <DialogDescription>{isTeam ? "Register an existing team and optionally its roster. The entry is approved immediately." : `Pick ${need === 1 ? "the player" : "both players"}. The entry is approved immediately.`}</DialogDescription>
        </DialogHeader>
        {isTeam ? (
          <Field label="Team" htmlFor="ae-team" hint={teams.length ? undefined : "No teams yet — create teams under Teams first."}>
            <Select id="ae-team" value={teamId} onChange={(e) => setTeamId(e.target.value)}>
              <option value="">Choose a team…</option>
              {teams.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </Select>
          </Field>
        ) : (
          <Field label="Entry name (optional)" htmlFor="ae-name" hint="Defaults to the player name(s).">
            <Input id="ae-name" value={name} onChange={(e) => setName(e.target.value)} />
          </Field>
        )}
        {divisions.length ? (
          <Field label="Division" htmlFor="ae-div">
            <Select id="ae-div" value={divisionId} onChange={(e) => setDivisionId(e.target.value)}>
              <option value="">No division</option>
              {divisions.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </Select>
          </Field>
        ) : null}
        <div className="grid gap-2">
          <span className="text-sm font-medium">
            {isTeam ? "Roster (optional)" : "Players"} · {picked.length} selected
          </span>
          <Input placeholder="Search players" aria-label="Search players" value={q} onChange={(e) => setQ(e.target.value)} />
          <ul className="max-h-60 overflow-y-auto rounded-lg border">
            {shown.map((p) => {
              const on = picked.includes(p.id);
              return (
                <li key={p.id}>
                  <label className="flex cursor-pointer items-center gap-2 px-3 py-2 text-sm hover:bg-muted">
                    <input
                      type="checkbox"
                      className="size-4 accent-[var(--primary)]"
                      checked={on}
                      disabled={!on && !isTeam && picked.length >= need}
                      onChange={(e) => setPicked((s) => (e.target.checked ? [...s, p.id] : s.filter((x) => x !== p.id)))}
                    />
                    {p.name}
                    {p.gender ? <span className="text-xs text-muted-foreground">({p.gender})</span> : null}
                  </label>
                </li>
              );
            })}
            {!shown.length ? <li className="px-3 py-4 text-center text-sm text-muted-foreground">No players found. Add players under Players.</li> : null}
          </ul>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button onClick={submit} disabled={pending}>
            {pending ? <Loader2 className="animate-spin" /> : null} Add entry
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
