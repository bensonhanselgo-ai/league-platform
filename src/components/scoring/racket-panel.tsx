"use client";
import * as React from "react";
import { CircleDot, ListChecks } from "lucide-react";
import { pickleballExtra, type PickleballConfig, type BadmintonConfig, type Side } from "@/lib/sports";
import { cn } from "@/lib/utils";
import { findPlayer, kindLabel, playerLabel, ralliesInCurrentSegment, shortName } from "./helpers";
import { PlayerChips, ScoreboardFrame } from "./scoreboard";
import { Segmented, Sheet, TapButton } from "./sheet";
import type { PanelProps } from "./types";

const KINDS: Record<"badminton" | "pickleball", string[]> = {
  badminton: ["smash", "drop", "clear", "net", "serve", "opponent_error", "other"],
  pickleball: ["winner", "ace", "opponent_error", "other"],
};

/** Doubles side-out pickleball uses server numbers. */
function usesServerNumbers(sportKey: string, config: unknown): boolean {
  if (sportKey !== "pickleball") return false;
  const c = config as PickleballConfig;
  return c.format !== "singles" && c.scoring === "side_out";
}

export function RacketScoreboard({ match, state }: PanelProps) {
  const seg = state.segments[state.currentSegment];
  const isPickleball = match.sportKey === "pickleball";
  const callout = isPickleball ? pickleballExtra(state).callout : null;
  const server = state.status === "complete" ? null : state.server;
  return (
    <ScoreboardFrame
      label="Scoreboard"
      sides={match.sides}
      serving={server?.side ?? null}
      scores={[seg?.score[0] ?? 0, seg?.score[1] ?? 0]}
      below={
        ([0, 1] as const).map((i) => (
          <span key={i} className="rounded bg-white/15 px-1.5 font-score text-sm font-bold" aria-label={`${state.score[i]} games won`}>
            GAMES {state.score[i]}
          </span>
        )) as [React.ReactNode, React.ReactNode]
      }
      center={
        <>
          <div className="text-xs font-semibold uppercase tracking-wider opacity-90">{seg?.label}</div>
          {callout && state.status !== "complete" ? (
            <div className="font-score text-4xl font-bold leading-none tracking-wide text-accent" aria-label={`Score call ${callout}`}>
              {callout}
            </div>
          ) : null}
        </>
      }
    />
  );
}

export function RacketControls({ match, state, snapshot, disabled, onEvent, rejected }: PanelProps) {
  const sport = match.sportKey === "pickleball" ? "pickleball" : "badminton";
  const config = match.config as PickleballConfig | BadmintonConfig;
  const numbered = usesServerNumbers(match.sportKey, match.config);
  const [details, setDetails] = React.useState(false);
  const [detailSide, setDetailSide] = React.useState<Side | null>(null);
  const [detailPlayer, setDetailPlayer] = React.useState<string | null>(null);
  const [serverOpen, setServerOpen] = React.useState(false);
  const server = state.status === "complete" ? null : state.server;
  const rallies = ralliesInCurrentSegment(snapshot.events, state);
  const gameNotStarted = rallies === 0 && state.status !== "complete";
  const seg = state.segments[state.currentSegment];

  const hintFor = (s: Side): string => {
    if (!server) return "Rally won";
    if (server.side === s) return "Point";
    if (sport === "pickleball" && (config as PickleballConfig).scoring === "side_out") {
      return numbered && server.serverNumber === 1 ? "2nd server" : "Side out";
    }
    return "Point · serve over";
  };

  const tap = (s: Side) => {
    if (details) {
      setDetailPlayer(null);
      setDetailSide(s);
      return;
    }
    onEvent({ type: "rally", side: s, playerId: null });
  };

  return (
    <div className="grid gap-3">
      {gameNotStarted ? (
        <TapButton tone="ghost" disabled={disabled} onClick={() => setServerOpen(true)} className="border-accent">
          <CircleDot /> {server ? `Serving first: ${match.sides[server.side - 1].shortName} — change` : "Set first server"}
        </TapButton>
      ) : null}

      <div className="grid gap-3 sm:grid-cols-2">
        {([1, 2] as const).map((s) => {
          const side = match.sides[s - 1];
          const isServing = server?.side === s;
          const serverPlayer = isServing ? findPlayer(match.sides, server?.playerId) : null;
          return (
            <button
              key={s}
              type="button"
              disabled={disabled || state.status === "complete"}
              onClick={() => tap(s)}
              aria-label={`Rally won by ${side.name}. ${hintFor(s)}`}
              className={cn(
                "relative flex min-h-[28dvh] select-none flex-col items-center justify-center gap-1 rounded-3xl border-2 p-4 text-center transition-transform touch-manipulation active:scale-[0.99] disabled:opacity-40 sm:min-h-[40dvh]",
                isServing ? "border-accent bg-accent/15" : "border-input bg-card",
              )}
            >
              <span className="max-w-full truncate text-base font-semibold">{side.name}</span>
              <span className="font-score text-8xl font-bold leading-none tabular-nums">{seg?.score[s - 1] ?? 0}</span>
              <span className="text-sm font-semibold text-muted-foreground">{hintFor(s)}</span>
              <span className="mt-1 flex min-h-7 flex-wrap items-center justify-center gap-1.5 text-xs">
                {isServing ? (
                  <>
                    <span className="rounded-full bg-accent px-2 py-1 font-bold uppercase text-accent-foreground">Serving</span>
                    {server?.position ? <span className="rounded-full border px-2 py-1 font-semibold">{server.position === "right" ? "Right court" : "Left court"}</span> : null}
                    {numbered && server?.serverNumber ? <span className="rounded-full border px-2 py-1 font-semibold">Server {server.serverNumber}</span> : null}
                    {serverPlayer ? <span className="rounded-full border px-2 py-1">{shortName(serverPlayer)}</span> : null}
                  </>
                ) : server ? (
                  <span className="rounded-full border px-2 py-1 font-semibold text-muted-foreground">Receiving</span>
                ) : null}
              </span>
            </button>
          );
        })}
      </div>

      <div className="flex items-center justify-between gap-2">
        <label className="flex min-h-12 cursor-pointer items-center gap-2 text-sm font-medium">
          <input type="checkbox" className="size-5 accent-[var(--primary)]" checked={details} onChange={(e) => setDetails(e.target.checked)} />
          <ListChecks className="size-4" /> Rally details (shot / player)
        </label>
        {!gameNotStarted ? (
          <TapButton tone="ghost" className="min-h-12 text-xs" disabled={disabled || state.status === "complete"} onClick={() => setServerOpen(true)}>
            Correct server
          </TapButton>
        ) : null}
      </div>

      {state.segments.length > 1 || state.segments[0]?.complete ? (
        <section aria-label="Game history" className="rounded-xl border bg-card">
          <ul className="divide-y text-sm">
            {state.segments.map((g, i) => (
              <li key={i} className="flex items-center justify-between px-3 py-2">
                <span className="font-medium">{g.label}</span>
                <span className="font-score text-lg tabular-nums">
                  <span className={cn(g.winner === 1 && "font-bold")}>{g.score[0]}</span> – <span className={cn(g.winner === 2 && "font-bold")}>{g.score[1]}</span>
                </span>
                <span className="w-16 truncate text-right text-xs text-muted-foreground">
                  {g.complete && g.winner ? match.sides[g.winner - 1].shortName : i === state.currentSegment ? "Live" : ""}
                </span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <Sheet
        open={detailSide !== null}
        onOpenChange={(o) => !o && setDetailSide(null)}
        title={detailSide ? `Rally won by ${match.sides[detailSide - 1].shortName}` : ""}
        description="Optionally credit a player, then pick how the rally was won."
      >
        {detailSide ? (
          <div className="grid gap-3">
            <PlayerChips
              label="Player"
              players={match.sides[detailSide - 1].players}
              selected={detailPlayer}
              onSelect={setDetailPlayer}
              rejected={rejected}
            />
            <div className="grid grid-cols-2 gap-2">
              {KINDS[sport].map((k) => {
                const serveOnly = k === "ace" || k === "serve";
                return (
                  <TapButton
                    key={k}
                    disabled={serveOnly && !!server && server.side !== detailSide}
                    onClick={() => {
                      onEvent({ type: "rally", side: detailSide, playerId: detailPlayer, payload: { kind: k } });
                      setDetailSide(null);
                    }}
                  >
                    {kindLabel(k)}
                  </TapButton>
                );
              })}
            </div>
            <TapButton
              tone="score"
              onClick={() => {
                onEvent({ type: "rally", side: detailSide, playerId: detailPlayer });
                setDetailSide(null);
              }}
            >
              Just the point
            </TapButton>
          </div>
        ) : null}
      </Sheet>

      <ServerSheet
        open={serverOpen}
        onOpenChange={setServerOpen}
        match={match}
        numbered={numbered}
        rejected={rejected}
        onSave={(side, playerId, serverNumber) => {
          onEvent({ type: "set_server", side, playerId, payload: serverNumber ? { serverNumber } : {} });
          setServerOpen(false);
        }}
      />
    </div>
  );
}

function ServerSheet({
  open,
  onOpenChange,
  match,
  numbered,
  rejected,
  onSave,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  match: PanelProps["match"];
  numbered: boolean;
  rejected: ReadonlySet<string>;
  onSave: (side: Side, playerId: string | null, serverNumber: 1 | 2 | null) => void;
}) {
  const [side, setSide] = React.useState<Side>(1);
  const [player, setPlayer] = React.useState<string | null>(null);
  const [num, setNum] = React.useState<0 | 1 | 2>(0);
  const p = findPlayer(match.sides, player);
  return (
    <Sheet open={open} onOpenChange={onOpenChange} title="Server" description="Who serves? Player and server number are optional.">
      <div className="grid gap-3">
        <Segmented
          label="Serving side"
          value={side}
          onChange={(v) => {
            setSide(v);
            setPlayer(null);
          }}
          options={match.sides.map((s) => ({ value: s.side, label: s.shortName }))}
        />
        <PlayerChips label="Server" players={match.sides[side - 1].players} selected={player} onSelect={setPlayer} rejected={rejected} />
        {numbered ? (
          <Segmented
            label="Server number"
            value={num}
            onChange={setNum}
            options={[
              { value: 0, label: "Auto" },
              { value: 1, label: "Server 1" },
              { value: 2, label: "Server 2" },
            ]}
          />
        ) : null}
        <TapButton tone="brand" size="lg" onClick={() => onSave(side, player, num === 0 ? null : num)}>
          {match.sides[side - 1].shortName} serves{p ? ` · ${playerLabel(p)}` : ""}
        </TapButton>
      </div>
    </Sheet>
  );
}
