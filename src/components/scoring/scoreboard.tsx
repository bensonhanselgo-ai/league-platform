"use client";
import * as React from "react";
import { AlertTriangle } from "lucide-react";
import type { Segment, Side } from "@/lib/sports";
import { cn } from "@/lib/utils";
import type { ConsoleSide, RosterPlayer } from "./types";
import { shortName } from "./helpers";

/** Fixed-height two-sided scoreboard. Children of `center` sit between the scores. */
export function ScoreboardFrame({
  sides,
  scores,
  center,
  below,
  serving,
  label,
}: {
  sides: [ConsoleSide, ConsoleSide];
  scores: [React.ReactNode, React.ReactNode];
  center?: React.ReactNode;
  below?: [React.ReactNode, React.ReactNode];
  serving?: Side | null;
  label: string;
}) {
  return (
    <section aria-label={label} className="bg-primary text-primary-foreground">
      <div className="mx-auto grid max-w-5xl grid-cols-[1fr_auto_1fr] items-center gap-2 px-3 py-2">
        {[0, 1].map((i) => (
          <div key={i} className={cn("min-w-0", i === 1 ? "order-3 text-right" : "order-1")}>
            <div className={cn("flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide opacity-90", i === 1 && "justify-end")}>
              {sides[i].color ? <span aria-hidden className="size-2.5 shrink-0 rounded-full ring-1 ring-white/40" style={{ background: sides[i].color! }} /> : null}
              <span className="truncate">{sides[i].shortName}</span>
              {serving === i + 1 ? (
                <span className="inline-flex size-2.5 shrink-0 animate-pulse rounded-full bg-accent" role="img" aria-label="Serving" />
              ) : null}
            </div>
            <div className="font-score text-5xl font-bold leading-none tabular-nums sm:text-6xl" aria-live="polite">
              {scores[i]}
            </div>
            <div className={cn("mt-1 flex min-h-5 flex-wrap items-center gap-1.5 text-xs opacity-90", i === 1 && "justify-end")}>{below?.[i]}</div>
          </div>
        ))}
        <div className="order-2 flex min-w-20 flex-col items-center justify-center text-center">{center}</div>
      </div>
    </section>
  );
}

export function SegmentStrip({ segments, current, className }: { segments: Segment[]; current: number; className?: string }) {
  if (segments.length <= 1 && !segments[0]?.complete) return null;
  return (
    <div className={cn("flex gap-1.5 overflow-x-auto px-3 pb-2 pt-1 text-xs", className)} aria-label="Segment scores">
      {segments.map((s, i) => (
        <div
          key={`${s.label}-${i}`}
          className={cn(
            "flex shrink-0 items-center gap-1.5 rounded-md border px-2 py-1 font-score tabular-nums",
            i === current && !s.complete ? "border-accent bg-accent/15" : "bg-card",
          )}
        >
          <span className="font-sans font-semibold text-muted-foreground">{s.label}</span>
          <span className={cn(s.winner === 1 && "font-bold")}>{s.score[0]}</span>
          <span className="text-muted-foreground">–</span>
          <span className={cn(s.winner === 2 && "font-bold")}>{s.score[1]}</span>
        </div>
      ))}
    </div>
  );
}

export function PlayerTile({
  player,
  onClick,
  disabled,
  active,
  rejected,
  badge,
  sub,
  className,
}: {
  player: RosterPlayer;
  onClick: () => void;
  disabled?: boolean;
  active?: boolean;
  rejected?: boolean;
  badge?: React.ReactNode;
  sub?: React.ReactNode;
  className?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={`${player.jersey ? `Number ${player.jersey}, ` : ""}${player.name}${rejected ? " (not cleared)" : ""}`}
      className={cn(
        "relative flex min-h-16 flex-col items-start justify-center rounded-xl border px-2.5 py-1.5 text-left transition-colors touch-manipulation disabled:opacity-40",
        active ? "border-primary bg-card shadow-sm" : "border-dashed bg-muted/40 text-muted-foreground",
        rejected && "border-destructive/60 bg-destructive/5",
        className,
      )}
    >
      <span className="flex w-full items-center gap-1.5">
        <span className="font-score text-2xl font-bold leading-none tabular-nums text-foreground">{player.jersey ?? "—"}</span>
        {badge ? <span className="ml-auto">{badge}</span> : null}
      </span>
      <span className="w-full truncate text-xs font-medium text-foreground">{shortName(player)}</span>
      {rejected ? (
        <span className="flex items-center gap-1 text-[11px] font-semibold text-destructive">
          <AlertTriangle className="size-3" /> Not cleared
        </span>
      ) : sub ? (
        <span className="text-[11px] tabular-nums text-muted-foreground">{sub}</span>
      ) : null}
    </button>
  );
}

/** Horizontal scrolling player chips for optional attribution. */
export function PlayerChips({
  players,
  selected,
  onSelect,
  rejected,
  disabled,
  label,
}: {
  players: RosterPlayer[];
  selected: string | null;
  onSelect: (id: string | null) => void;
  rejected: ReadonlySet<string>;
  disabled?: boolean;
  label: string;
}) {
  if (players.length === 0) return null;
  return (
    <div role="radiogroup" aria-label={label} className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1">
      <button
        type="button"
        role="radio"
        aria-checked={selected === null}
        disabled={disabled}
        onClick={() => onSelect(null)}
        className={cn(
          "min-h-12 shrink-0 rounded-full border px-3 text-xs font-semibold touch-manipulation",
          selected === null ? "border-primary bg-primary text-primary-foreground" : "bg-card",
        )}
      >
        Team
      </button>
      {players.map((p) => (
        <button
          key={p.id}
          type="button"
          role="radio"
          aria-checked={selected === p.id}
          aria-label={p.name}
          disabled={disabled}
          onClick={() => onSelect(selected === p.id ? null : p.id)}
          className={cn(
            "min-h-12 shrink-0 rounded-full border px-3 text-xs font-semibold touch-manipulation",
            selected === p.id ? "border-primary bg-primary text-primary-foreground" : "bg-card",
            rejected.has(p.id) && "border-destructive text-destructive",
          )}
        >
          {p.jersey ? <span className="font-score text-sm">#{p.jersey} </span> : null}
          {shortName(p)}
        </button>
      ))}
    </div>
  );
}
