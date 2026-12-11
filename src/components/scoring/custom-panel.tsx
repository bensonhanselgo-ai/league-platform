"use client";
import * as React from "react";
import { Flag, Users } from "lucide-react";
import type { CustomConfig, Side } from "@/lib/sports";
import { cn } from "@/lib/utils";
import { playerLabel } from "./helpers";
import { PlayerTile, ScoreboardFrame, SegmentStrip } from "./scoreboard";
import { Segmented, Sheet, TapButton } from "./sheet";
import type { PanelProps, RosterPlayer } from "./types";

const fmt = (v: number) => (v > 0 ? `+${v}` : `${v}`);

export function CustomScoreboard({ match, state }: PanelProps) {
  const config = match.config as CustomConfig;
  const sets = config.structure === "sets";
  const seg = state.segments[state.currentSegment];
  return (
    <>
      <ScoreboardFrame
        label="Scoreboard"
        sides={match.sides}
        scores={sets ? [seg?.score[0] ?? 0, seg?.score[1] ?? 0] : [state.score[0], state.score[1]]}
        below={
          sets
            ? (([0, 1] as const).map((i) => (
                <span key={i} className="rounded bg-white/15 px-1.5 font-score text-sm font-bold">
                  {config.segmentLabel.toUpperCase()}S {state.score[i]}
                </span>
              )) as [React.ReactNode, React.ReactNode])
            : undefined
        }
        center={
          <>
            <div className="text-xs font-semibold uppercase tracking-wider opacity-90">{config.structure === "single" ? config.sportName : seg?.label}</div>
            {config.targetScore ? <div className="font-score text-sm opacity-80">to {config.targetScore}</div> : null}
          </>
        }
      />
      {config.structure !== "single" ? (
        <div className="bg-muted/60">
          <SegmentStrip segments={state.segments} current={state.currentSegment} className="mx-auto max-w-5xl" />
        </div>
      ) : null}
    </>
  );
}

export function CustomControls({ match, state, snapshot, disabled, onEvent, rejected, confirm }: PanelProps) {
  const config = match.config as CustomConfig;
  const [side, setSide] = React.useState<Side>(1);
  const [target, setTarget] = React.useState<{ side: Side; player: RosterPlayer | null } | null>(null);
  const seg = state.segments[state.currentSegment];
  const positives = config.scoreValues.filter((v) => v > 0);
  const negatives = config.scoreValues.filter((v) => v < 0);
  const stats = React.useMemo(() => new Map(snapshot.playerStats.map((l) => [l.playerId, l.stats])), [snapshot.playerStats]);
  const tied = state.totals[0] === state.totals[1];
  const unit = config.scoringUnit;

  const sideBlock = (s: Side) => {
    const sd = match.sides[s - 1];
    return (
      <section key={s} aria-label={sd.name} className={cn("grid content-start gap-2", s !== side && "hidden md:grid")}>
        <h2 className="hidden truncate text-sm font-semibold md:block">{sd.name}</h2>
        <div className="grid grid-cols-3 gap-2">
          {positives.map((v) => (
            <TapButton key={v} tone="score" size="lg" disabled={disabled || seg?.complete} onClick={() => onEvent({ type: "score", side: s, playerId: null, value: v })} aria-label={`${fmt(v)} ${unit} for ${sd.name}`}>
              <span className="font-score text-2xl">{fmt(v)}</span>
            </TapButton>
          ))}
          {negatives.map((v) => (
            <TapButton key={v} tone="miss" disabled={disabled || seg?.complete} onClick={() => onEvent({ type: "score", side: s, playerId: null, value: v })} aria-label={`Correction ${v} for ${sd.name}`}>
              <span className="font-score text-xl">{fmt(v)}</span>
            </TapButton>
          ))}
        </div>
        {sd.players.length > 0 ? (
          <div className="grid grid-cols-3 gap-2 sm:grid-cols-4 md:grid-cols-3">
            <TapButton tone="ghost" className="min-h-16 flex-col gap-0 text-xs" disabled={disabled} onClick={() => setTarget({ side: s, player: null })}>
              <Users /> Team
            </TapButton>
            {sd.players.map((p) => (
              <PlayerTile
                key={p.id}
                player={p}
                active
                disabled={disabled}
                rejected={rejected.has(p.id)}
                onClick={() => setTarget({ side: s, player: p })}
                sub={`${stats.get(p.id)?.pts ?? 0} ${unit}s`}
              />
            ))}
          </div>
        ) : null}
      </section>
    );
  };

  return (
    <div className="grid gap-4">
      <Segmented className="md:hidden" label="Side" value={side} onChange={setSide} options={match.sides.map((s) => ({ value: s.side, label: s.shortName }))} />
      <div className="grid gap-4 md:grid-cols-2">{([1, 2] as const).map(sideBlock)}</div>

      <div className="grid gap-2">
        {config.structure === "periods" && !seg?.complete ? (
          <TapButton
            tone="brand"
            disabled={disabled}
            onClick={() =>
              confirm({
                title: `End ${seg?.label}?`,
                confirmLabel: `End ${seg?.label}`,
                onConfirm: () => onEvent({ type: "segment_end", side: null, playerId: null }),
              })
            }
          >
            <Flag /> End {seg?.label}
          </TapButton>
        ) : null}
        {config.structure !== "sets" && (config.structure === "single" || seg?.complete) ? (
          <TapButton
            tone="brand"
            disabled={disabled || (tied && !config.allowDraw)}
            onClick={() =>
              confirm({
                title: "End match?",
                description: "The match will be marked complete and await official confirmation.",
                confirmLabel: "End match",
                onConfirm: () => onEvent({ type: "match_end", side: null, playerId: null }),
              })
            }
          >
            <Flag /> End match{tied && !config.allowDraw ? " (tied — draws not allowed)" : ""}
          </TapButton>
        ) : null}
      </div>

      <Sheet
        open={!!target}
        onOpenChange={(o) => !o && setTarget(null)}
        title={target ? `${target.player ? playerLabel(target.player) : "Team"} · ${match.sides[target.side - 1].shortName}` : ""}
      >
        {target ? (
          <div className="grid gap-3">
            <div className="grid grid-cols-3 gap-2">
              {config.scoreValues.map((v) => (
                <TapButton
                  key={v}
                  tone={v > 0 ? "score" : "miss"}
                  size="lg"
                  disabled={seg?.complete}
                  onClick={() => {
                    onEvent({ type: "score", side: target.side, playerId: target.player?.id ?? null, value: v });
                    setTarget(null);
                  }}
                >
                  <span className="font-score text-2xl">{fmt(v)}</span>
                </TapButton>
              ))}
            </div>
            {config.statCategories.length > 0 ? (
              <div className="grid grid-cols-2 gap-2">
                {config.statCategories.map((c) => (
                  <TapButton
                    key={c.key}
                    onClick={() => {
                      onEvent({ type: "stat", side: target.side, playerId: target.player?.id ?? null, value: 1, payload: { key: c.key } });
                      setTarget(null);
                    }}
                  >
                    {c.label}
                  </TapButton>
                ))}
              </div>
            ) : null}
          </div>
        ) : null}
      </Sheet>
    </div>
  );
}
