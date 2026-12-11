"use client";
import * as React from "react";
import { Timer, CircleDot } from "lucide-react";
import { volleyballExtra, type Side } from "@/lib/sports";
import { cn } from "@/lib/utils";
import { PlayerChips, ScoreboardFrame, SegmentStrip } from "./scoreboard";
import { Sheet, TapButton } from "./sheet";
import type { PanelProps } from "./types";

export function VolleyballScoreboard({ match, state }: PanelProps) {
  const extra = volleyballExtra(state);
  const seg = state.segments[state.currentSegment];
  const serving = state.server?.side ?? null;
  return (
    <>
      <ScoreboardFrame
        label="Scoreboard"
        sides={match.sides}
        serving={state.status === "complete" ? null : serving}
        scores={[seg?.score[0] ?? 0, seg?.score[1] ?? 0]}
        below={
          ([0, 1] as const).map((i) => (
            <React.Fragment key={i}>
              <span className="rounded bg-white/15 px-1.5 font-score text-sm font-bold" aria-label={`${state.score[i]} sets won`}>
                SETS {state.score[i]}
              </span>
              <span className="font-score">T/O {extra.timeoutsUsed[i]}</span>
            </React.Fragment>
          )) as [React.ReactNode, React.ReactNode]
        }
        center={
          <>
            <div className="text-xs font-semibold uppercase tracking-wider opacity-90">{seg?.label}</div>
            <div className="font-score text-sm opacity-80">to {extra.targetPoints}</div>
          </>
        }
      />
      <div className="bg-muted/60">
        <SegmentStrip segments={state.segments} current={state.currentSegment} className="mx-auto max-w-5xl" />
      </div>
    </>
  );
}

const POINT_KINDS = [
  { kind: "kill", label: "Kill" },
  { kind: "ace", label: "Ace" },
  { kind: "block", label: "Block" },
  { kind: "opponent_error", label: "Opp. error" },
] as const;

export function VolleyballControls({ match, state, disabled, onEvent, rejected }: PanelProps) {
  const extra = volleyballExtra(state);
  const [selected, setSelected] = React.useState<[string | null, string | null]>([null, null]);
  const [serverOpen, setServerOpen] = React.useState(false);
  const serving = state.server?.side ?? null;
  const noServer = state.server === null;

  const select = (s: Side, id: string | null) => setSelected((cur) => (s === 1 ? [id, cur[1]] : [cur[0], id]));
  const send = (type: string, s: Side, payload?: Record<string, unknown>) => {
    onEvent({ type, side: s, playerId: selected[s - 1], payload });
    select(s, null);
  };

  return (
    <div className="grid gap-4">
      {noServer ? (
        <div className="rounded-xl border border-accent bg-accent/10 p-3">
          <p className="mb-2 text-sm font-semibold">Who serves first?</p>
          <div className="grid grid-cols-2 gap-2">
            {match.sides.map((s) => (
              <TapButton key={s.side} disabled={disabled} onClick={() => onEvent({ type: "set_server", side: s.side, playerId: null })}>
                <CircleDot /> {s.shortName}
              </TapButton>
            ))}
          </div>
        </div>
      ) : null}

      <div className="grid grid-cols-2 gap-3">
        {([1, 2] as const).map((s) => {
          const side = match.sides[s - 1];
          const isServing = serving === s;
          return (
            <section key={s} aria-label={side.name} className={cn("grid content-start gap-2 rounded-2xl border p-2", isServing && "border-accent ring-1 ring-accent")}>
              <div className="flex items-center justify-between gap-1 px-1">
                <h2 className="truncate text-sm font-semibold">{side.shortName}</h2>
                {isServing ? <span className="text-[11px] font-bold uppercase text-accent-foreground bg-accent rounded px-1.5">Serve</span> : null}
              </div>
              <TapButton tone="score" size="xl" disabled={disabled} onClick={() => send("point", s)} aria-label={`Point ${side.name}`}>
                +1
              </TapButton>
              <div className="grid grid-cols-2 gap-1.5">
                {POINT_KINDS.map((k) => (
                  <TapButton
                    key={k.kind}
                    disabled={disabled || (k.kind === "ace" && serving !== null && serving !== s)}
                    onClick={() => send("point", s, { kind: k.kind })}
                    className="px-1 text-xs"
                  >
                    {k.label}
                  </TapButton>
                ))}
              </div>
              <div className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Errors (point to opponent)</div>
              <div className="grid grid-cols-2 gap-1.5">
                <TapButton tone="foul" className="px-1 text-xs" disabled={disabled} onClick={() => send("attack_error", s)}>
                  Attack err
                </TapButton>
                <TapButton
                  tone="foul"
                  className="px-1 text-xs"
                  disabled={disabled || (serving !== null && serving !== s)}
                  onClick={() => send("service_error", s)}
                >
                  Serve err
                </TapButton>
              </div>
              <div className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Player</div>
              <PlayerChips
                label={`Attribute next action for ${side.name}`}
                players={side.players}
                selected={selected[s - 1]}
                onSelect={(id) => select(s, id)}
                rejected={rejected}
                disabled={disabled}
              />
              <div className="grid grid-cols-3 gap-1.5">
                <TapButton className="px-1 text-xs" disabled={disabled} onClick={() => send("dig", s)}>
                  Dig
                </TapButton>
                <TapButton className="px-1 text-xs" disabled={disabled} onClick={() => send("assist", s)}>
                  Assist
                </TapButton>
                <TapButton className="px-1 text-xs" disabled={disabled} onClick={() => send("reception_error", s)}>
                  Rec. err
                </TapButton>
              </div>
              <TapButton disabled={disabled} onClick={() => onEvent({ type: "timeout", side: s, playerId: null })}>
                <Timer /> Timeout ({extra.timeoutsUsed[s - 1]})
              </TapButton>
            </section>
          );
        })}
      </div>
      {!noServer ? (
        <TapButton tone="ghost" disabled={disabled} onClick={() => setServerOpen(true)}>
          <CircleDot /> Change server
        </TapButton>
      ) : null}
      <Sheet open={serverOpen} onOpenChange={setServerOpen} title="Who is serving?" description="Use for the first serve of a set or to correct the server.">
        <div className="grid grid-cols-2 gap-2">
          {match.sides.map((s) => (
            <TapButton
              key={s.side}
              size="lg"
              onClick={() => {
                onEvent({ type: "set_server", side: s.side, playerId: null });
                setServerOpen(false);
              }}
            >
              {s.shortName}
            </TapButton>
          ))}
        </div>
      </Sheet>
    </div>
  );
}
