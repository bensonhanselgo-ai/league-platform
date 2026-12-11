"use client";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input, Textarea } from "@/components/ui/input";
import { Field } from "@/components/ui/label";
import { Segmented } from "./sheet";
import type { ConfirmOptions, ConsoleSide, OfficialResult } from "./types";

export function ConfirmDialog({ options, onClose }: { options: ConfirmOptions | null; onClose: () => void }) {
  return (
    <Dialog open={!!options} onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{options?.title}</DialogTitle>
          <DialogDescription>{options?.description ?? "Please confirm."}</DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" size="lg" onClick={onClose}>
            Cancel
          </Button>
          <Button
            size="lg"
            variant={options?.destructive ? "destructive" : "default"}
            onClick={() => {
              options?.onConfirm();
              onClose();
            }}
          >
            {options?.confirmLabel}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Asks for a reason (voiding an event). */
export function ReasonDialog({
  open,
  title,
  description,
  confirmLabel,
  onClose,
  onSubmit,
}: {
  open: boolean;
  title: string;
  description?: string;
  confirmLabel: string;
  onClose: () => void;
  onSubmit: (reason: string) => void;
}) {
  const [reason, setReason] = React.useState("");
  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (!o) {
          setReason("");
          onClose();
        }
      }}
    >
      <DialogContent>
        <form
          className="grid gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            onSubmit(reason.trim());
            setReason("");
          }}
        >
          <DialogHeader>
            <DialogTitle>{title}</DialogTitle>
            {description ? <DialogDescription>{description}</DialogDescription> : null}
          </DialogHeader>
          <Field label="Reason" htmlFor="void-reason" hint="At least 3 characters. Recorded in the audit log.">
            <Input id="void-reason" value={reason} onChange={(e) => setReason(e.target.value)} className="h-12" autoFocus maxLength={500} />
          </Field>
          <DialogFooter>
            <Button type="button" variant="outline" size="lg" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" size="lg" variant="destructive" disabled={reason.trim().length < 3}>
              {confirmLabel}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function ForfeitDialog({
  open,
  sides,
  onClose,
  onSubmit,
}: {
  open: boolean;
  sides: [ConsoleSide, ConsoleSide];
  onClose: () => void;
  onSubmit: (side: 1 | 2, reason: string) => void;
}) {
  const [side, setSide] = React.useState<1 | 2>(1);
  const [reason, setReason] = React.useState("");
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <form
          className="grid gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            onSubmit(side, reason.trim());
          }}
        >
          <DialogHeader>
            <DialogTitle>Record forfeit</DialogTitle>
            <DialogDescription>
              The forfeiting side loses with the sport&apos;s configured forfeit score. This is an official result and updates standings and brackets immediately.
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-1.5">
            <span className="text-sm font-medium">Who forfeited?</span>
            <Segmented label="Forfeiting side" value={side} onChange={setSide} options={sides.map((s) => ({ value: s.side, label: s.shortName }))} />
          </div>
          <Field label="Reason" htmlFor="forfeit-reason">
            <Textarea id="forfeit-reason" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={500} placeholder="e.g. Did not show up 15 minutes after start time" />
          </Field>
          <DialogFooter>
            <Button type="button" variant="outline" size="lg" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" size="lg" variant="destructive" disabled={reason.trim().length < 3}>
              {sides[side - 1].shortName} forfeits
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export type CorrectionInput = { score1: number; score2: number; points1: number | null; points2: number | null; reason: string };

export function CorrectionDialog({
  open,
  sides,
  result,
  hasSecondary,
  scoreLabel,
  onClose,
  onSubmit,
}: {
  open: boolean;
  sides: [ConsoleSide, ConsoleSide];
  result: OfficialResult;
  hasSecondary: boolean;
  scoreLabel: string;
  onClose: () => void;
  onSubmit: (input: CorrectionInput) => void;
}) {
  const [s1, setS1] = React.useState(String(result.score1 ?? 0));
  const [s2, setS2] = React.useState(String(result.score2 ?? 0));
  const [p1, setP1] = React.useState(result.points1 == null ? "" : String(result.points1));
  const [p2, setP2] = React.useState(result.points2 == null ? "" : String(result.points2));
  const [reason, setReason] = React.useState("");
  const num = (v: string) => (/^\d+$/.test(v.trim()) ? Number(v) : null);
  const valid = num(s1) !== null && num(s2) !== null && reason.trim().length >= 3 && (!hasSecondary || (p1 === "" && p2 === "") || (num(p1) !== null && num(p2) !== null));
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <form
          className="grid gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (!valid) return;
            onSubmit({ score1: num(s1)!, score2: num(s2)!, points1: hasSecondary ? num(p1) : null, points2: hasSecondary ? num(p2) : null, reason: reason.trim() });
          }}
        >
          <DialogHeader>
            <DialogTitle>Correct official result</DialogTitle>
            <DialogDescription>
              Enter the corrected final score. Standings and dependent bracket slots are recomputed; the change is audited with your reason.
            </DialogDescription>
          </DialogHeader>
          <div className="grid grid-cols-2 gap-3">
            <Field label={`${sides[0].shortName} ${scoreLabel}`} htmlFor="c-s1">
              <Input id="c-s1" inputMode="numeric" value={s1} onChange={(e) => setS1(e.target.value)} className="h-12 font-score text-xl" />
            </Field>
            <Field label={`${sides[1].shortName} ${scoreLabel}`} htmlFor="c-s2">
              <Input id="c-s2" inputMode="numeric" value={s2} onChange={(e) => setS2(e.target.value)} className="h-12 font-score text-xl" />
            </Field>
            {hasSecondary ? (
              <>
                <Field label={`${sides[0].shortName} total points`} htmlFor="c-p1">
                  <Input id="c-p1" inputMode="numeric" value={p1} onChange={(e) => setP1(e.target.value)} className="h-12 font-score text-xl" />
                </Field>
                <Field label={`${sides[1].shortName} total points`} htmlFor="c-p2">
                  <Input id="c-p2" inputMode="numeric" value={p2} onChange={(e) => setP2(e.target.value)} className="h-12 font-score text-xl" />
                </Field>
              </>
            ) : null}
          </div>
          <Field label="Reason" htmlFor="c-reason">
            <Textarea id="c-reason" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={500} />
          </Field>
          <DialogFooter>
            <Button type="button" variant="outline" size="lg" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" size="lg" disabled={!valid}>
              Save correction
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
