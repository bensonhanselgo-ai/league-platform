"use client";
import * as React from "react";
import Link from "next/link";
import { Ban, CalendarClock, Flag, Loader2, MoreHorizontal, PlayCircle, RotateCcw, Sparkles, Trophy, Undo2 } from "lucide-react";
import type { SportKey } from "@/lib/sports";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Field } from "@/components/ui/label";
import { forfeitMatch, generateFixturesAction, generatePlayoffsAction, resetStage, setMatchStatus } from "@/app/manage/[slug]/competitions/[id]/actions";
import { saveScoringOverrides } from "@/app/manage/[slug]/competitions/actions";
import { ConfirmActionButton, useActionRunner } from "./competition-dialogs";
import { SportConfigForm } from "./sport-config-form";

export function GenerateFixturesButton({ slug, competitionId, approved }: { slug: string; competitionId: string; approved: number }) {
  const { run, pending } = useActionRunner();
  return (
    <Button variant="brand" disabled={pending || approved < 2} onClick={() => run(() => generateFixturesAction(slug, competitionId))}>
      {pending ? <Loader2 className="animate-spin" /> : <Sparkles />} Generate fixtures
    </Button>
  );
}

export function ResetStageButton({ slug, competitionId, stageId, name }: { slug: string; competitionId: string; stageId: string; name: string }) {
  return (
    <ConfirmActionButton size="sm" variant="ghost" action={() => resetStage(slug, competitionId, stageId)} confirm={`Reset “${name}”? All of its fixtures (and their schedule) are deleted. Stages with played matches can't be reset.`}>
      <RotateCcw /> Reset
    </ConfirmActionButton>
  );
}

export function GeneratePlayoffsButton({ slug, competitionId, divisionId, label }: { slug: string; competitionId: string; divisionId: string | null; label: string }) {
  const { run, pending } = useActionRunner();
  return (
    <Button size="sm" variant="outline" disabled={pending} onClick={() => run(() => generatePlayoffsAction(slug, competitionId, divisionId))}>
      {pending ? <Loader2 className="animate-spin" /> : <Trophy />} {label}
    </Button>
  );
}

type MatchLite = { id: string; status: string; e1: string | null; e2: string | null; label: string };

/** Per-match status menu: postpone / cancel / restore / forfeit / score. */
export function MatchControls({ slug, match }: { slug: string; match: MatchLite }) {
  const { run, pending } = useActionRunner();
  const [forfeitOpen, setForfeitOpen] = React.useState(false);
  const [side, setSide] = React.useState<1 | 2>(1);
  const [reason, setReason] = React.useState("");
  const s = match.status;
  const canPostpone = s === "scheduled";
  const canCancel = s === "scheduled" || s === "postponed";
  const canRestore = s === "postponed" || s === "cancelled";
  const canForfeit = ["scheduled", "postponed", "in_progress", "completed"].includes(s) && !!match.e1 && !!match.e2;
  const canScore = ["scheduled", "in_progress", "completed"].includes(s) && !!match.e1 && !!match.e2;
  if (s === "bye") return null;
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button size="icon-sm" variant="ghost" aria-label={`Actions for ${match.label}`} disabled={pending}>
            {pending ? <Loader2 className="animate-spin" /> : <MoreHorizontal />}
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuLabel>{match.label}</DropdownMenuLabel>
          {canScore ? (
            <DropdownMenuItem asChild>
              <Link href={`/score/${match.id}`}>
                <PlayCircle /> {s === "completed" ? "Review & confirm" : "Open scoring"}
              </Link>
            </DropdownMenuItem>
          ) : null}
          <DropdownMenuItem asChild>
            <Link href={`/manage/${slug}/schedule?match=${match.id}`}>
              <CalendarClock /> Reschedule
            </Link>
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          {canPostpone ? (
            <DropdownMenuItem onSelect={() => run(() => setMatchStatus(slug, match.id, "postponed"))}>
              <CalendarClock /> Postpone
            </DropdownMenuItem>
          ) : null}
          {canCancel ? (
            <DropdownMenuItem
              onSelect={() => {
                if (window.confirm("Cancel this match? It will no longer count toward standings.")) void run(() => setMatchStatus(slug, match.id, "cancelled"));
              }}
            >
              <Ban /> Cancel match
            </DropdownMenuItem>
          ) : null}
          {canRestore ? (
            <DropdownMenuItem onSelect={() => run(() => setMatchStatus(slug, match.id, "scheduled"))}>
              <Undo2 /> Restore to scheduled
            </DropdownMenuItem>
          ) : null}
          {canForfeit ? (
            <DropdownMenuItem onSelect={() => setForfeitOpen(true)}>
              <Flag /> Record forfeit…
            </DropdownMenuItem>
          ) : null}
        </DropdownMenuContent>
      </DropdownMenu>
      <Dialog open={forfeitOpen} onOpenChange={setForfeitOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Record a forfeit</DialogTitle>
            <DialogDescription>The other side is awarded the sport&apos;s default forfeit score. This becomes an official result.</DialogDescription>
          </DialogHeader>
          <fieldset className="grid gap-2">
            <legend className="mb-1 text-sm font-medium">Who forfeited?</legend>
            {([1, 2] as const).map((n) => (
              <label key={n} className="flex items-center gap-2 rounded-lg border p-3 text-sm">
                <input type="radio" name="ff-side" checked={side === n} onChange={() => setSide(n)} className="accent-[var(--primary)]" />
                {(n === 1 ? match.e1 : match.e2) ?? "TBD"}
              </label>
            ))}
          </fieldset>
          <Field label="Reason" htmlFor="ff-reason">
            <Input id="ff-reason" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Did not show up within the grace period" />
          </Field>
          <DialogFooter>
            <Button variant="outline" onClick={() => setForfeitOpen(false)}>
              Cancel
            </Button>
            <Button variant="destructive" disabled={pending} onClick={() => run(() => forfeitMatch(slug, match.id, side, reason), { onOk: () => setForfeitOpen(false) })}>
              {pending ? <Loader2 className="animate-spin" /> : <Flag />} Record forfeit
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

/** Per-competition scoring overrides: edits the merged config, stores only values that differ from the sport. */
export function ScoringOverridesForm({ slug, competitionId, sportKey, sportConfig, overrides }: { slug: string; competitionId: string; sportKey: SportKey; sportConfig: Record<string, unknown>; overrides: Record<string, unknown> }) {
  const [value, setValue] = React.useState<Record<string, unknown>>({ ...sportConfig, ...overrides });
  const { run, pending } = useActionRunner();
  const diff = () => {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) if (JSON.stringify(v) !== JSON.stringify(sportConfig[k])) out[k] = v;
    return out;
  };
  const n = Object.keys(diff()).length;
  return (
    <div className="grid gap-4">
      <SportConfigForm sportKey={sportKey} value={value} onChange={setValue} idPrefix={`ov-${competitionId}`} />
      <div className="flex flex-wrap items-center gap-2">
        <Button onClick={() => run(() => saveScoringOverrides(slug, competitionId, diff()))} disabled={pending}>
          {pending ? <Loader2 className="animate-spin" /> : null} Save overrides
        </Button>
        <Button
          variant="ghost"
          onClick={() => {
            setValue({ ...sportConfig });
            void run(() => saveScoringOverrides(slug, competitionId, {}));
          }}
          disabled={pending}
        >
          Use sport defaults
        </Button>
        <span className="text-xs text-muted-foreground">{n ? `${n} setting${n === 1 ? "" : "s"} differ from the sport's rules` : "Same as the sport's rules"}</span>
      </div>
    </div>
  );
}
