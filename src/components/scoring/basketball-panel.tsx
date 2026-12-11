"use client";
import * as React from "react";
import { Pause, Play, Timer, Users, ArrowLeftRight, Flag } from "lucide-react";
import { basketballExtra, type BasketballConfig, type Side } from "@/lib/sports";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox, Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { bonusSides, clockRemaining, formatClock, parseClockInput, playerLabel, splitLineup } from "./helpers";
import { PlayerTile, ScoreboardFrame, SegmentStrip } from "./scoreboard";
import { Segmented, Sheet, TapButton } from "./sheet";
import type { PanelProps, RosterPlayer } from "./types";

function useNow(active: boolean, interval = 200) {
  const [now, setNow] = React.useState(() => Date.now());
  React.useEffect(() => {
    if (!active) return;
    const t = setInterval(() => setNow(Date.now()), interval);
    return () => clearInterval(t);
  }, [active, interval]);
  return now;
}

/** Current game clock reading (seconds, whole). */
function readClock(props: PanelProps): number {
  const extra = basketballExtra(props.state);
  return Math.round(clockRemaining(extra.clock, Date.now(), props.skewMs));
}

export function BasketballScoreboard(props: PanelProps) {
  const { match, state, disabled, onEvent } = props;
  const config = match.config as BasketballConfig;
  const extra = basketballExtra(state);
  const now = useNow(extra.clock.running);
  const remaining = clockRemaining(extra.clock, now, props.skewMs);
  const bonus = bonusSides(extra.teamFouls, config.teamFoulBonus);
  const segment = state.segments[state.currentSegment];
  const [editing, setEditing] = React.useState(false);
  const [clockText, setClockText] = React.useState("");

  const toggleClock = () => {
    onEvent({ type: "clock", side: null, playerId: null, clockSeconds: Math.round(remaining), payload: { running: !extra.clock.running } });
  };

  const below = ([0, 1] as const).map((i) => (
    <React.Fragment key={i}>
      <span className="font-score tabular-nums" title="Team fouls this period">
        F {extra.teamFouls[i]}
      </span>
      {bonus[i] ? <Badge className="h-5 border-transparent bg-accent px-1.5 text-[10px] font-bold text-accent-foreground">BONUS</Badge> : null}
      <span className="font-score tabular-nums" title="Timeouts left">
        TO {Math.max(0, config.timeoutsPerGame - extra.timeoutsUsed[i])}
      </span>
    </React.Fragment>
  )) as [React.ReactNode, React.ReactNode];

  return (
    <>
      <ScoreboardFrame
        label="Scoreboard"
        sides={match.sides}
        scores={[state.score[0], state.score[1]]}
        below={below}
        center={
          <>
            <div className="text-xs font-semibold uppercase tracking-wider opacity-90">{segment?.label ?? ""}{segment?.complete ? " · end" : ""}</div>
            <button
              type="button"
              disabled={disabled || extra.clock.running || state.status === "complete"}
              onClick={() => {
                setClockText(formatClock(remaining));
                setEditing(true);
              }}
              className="font-score text-3xl font-bold leading-tight tabular-nums disabled:opacity-100"
              aria-label={`Game clock ${formatClock(remaining)}${extra.clock.running ? ", running" : ", stopped. Tap to edit"}`}
            >
              {formatClock(remaining, true)}
            </button>
            <button
              type="button"
              onClick={toggleClock}
              disabled={disabled || state.status === "complete" || segment?.complete}
              className={cn(
                "mt-0.5 inline-flex h-12 min-w-24 items-center justify-center gap-1 rounded-full px-4 text-sm font-bold touch-manipulation disabled:opacity-40",
                extra.clock.running ? "bg-live text-white" : "bg-success text-white",
              )}
              aria-label={extra.clock.running ? "Stop clock" : "Start clock"}
            >
              {extra.clock.running ? <Pause className="size-4" /> : <Play className="size-4" />}
              {extra.clock.running ? "Stop" : "Start"}
            </button>
          </>
        }
      />
      <div className="bg-muted/60">
        <SegmentStrip segments={state.segments} current={state.currentSegment} className="mx-auto max-w-5xl" />
      </div>
      <Sheet open={editing} onOpenChange={setEditing} title="Set game clock" description="Enter minutes:seconds remaining in the period.">
        <form
          className="grid gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            const s = parseClockInput(clockText);
            if (s === null) return;
            onEvent({ type: "clock", side: null, playerId: null, clockSeconds: s, payload: { running: false } });
            setEditing(false);
          }}
        >
          <Input
            inputMode="numeric"
            aria-label="Clock (mm:ss)"
            value={clockText}
            onChange={(e) => setClockText(e.target.value)}
            className="h-14 text-center font-score text-3xl"
            autoFocus
          />
          <Button type="submit" size="lg" disabled={parseClockInput(clockText) === null}>
            Set clock
          </Button>
        </form>
      </Sheet>
    </>
  );
}

type SheetTarget = { side: Side; player: RosterPlayer | null };

const SCORE_ACTIONS = [
  { type: "fg2_made", label: "+2", hint: "2PT made", tone: "score" },
  { type: "fg3_made", label: "+3", hint: "3PT made", tone: "score" },
  { type: "ft_made", label: "+1", hint: "FT made", tone: "score" },
  { type: "fg2_miss", label: "2PT", hint: "miss", tone: "miss" },
  { type: "fg3_miss", label: "3PT", hint: "miss", tone: "miss" },
  { type: "ft_miss", label: "FT", hint: "miss", tone: "miss" },
] as const;
const STAT_ACTIONS = [
  { type: "reb_off", label: "OREB" },
  { type: "reb_def", label: "DREB" },
  { type: "assist", label: "AST" },
  { type: "steal", label: "STL" },
  { type: "block", label: "BLK" },
  { type: "turnover", label: "TO" },
] as const;

export function BasketballControls(props: PanelProps) {
  const { match, state, disabled, onEvent, snapshot, rejected, confirm } = props;
  const config = match.config as BasketballConfig;
  const extra = basketballExtra(state);
  const [side, setSide] = React.useState<Side>(1);
  const [target, setTarget] = React.useState<SheetTarget | null>(null);
  const [subFor, setSubFor] = React.useState<SheetTarget | null>(null);
  const [lineupSide, setLineupSide] = React.useState<Side | null>(null);
  const segment = state.segments[state.currentSegment];
  const isLast = state.currentSegment === state.segments.length - 1;
  const tied = state.score[0] === state.score[1];

  const stats = React.useMemo(() => new Map(snapshot.playerStats.map((l) => [l.playerId, l.stats])), [snapshot.playerStats]);

  const send = (type: string, t: SheetTarget, payload?: Record<string, unknown>) => {
    onEvent({ type, side: t.side, playerId: t.player?.id ?? null, clockSeconds: readClock(props), payload });
    setTarget(null);
  };

  const fouledOut = (id: string) => (extra.playerFouls[id] ?? 0) >= config.foulLimit;

  const sideColumn = (s: Side) => {
    const roster = match.sides[s - 1].players;
    const { onCourt, bench } = splitLineup(roster, extra.onCourt[s - 1]);
    const tracked = onCourt.length > 0;
    const tile = (p: RosterPlayer, active: boolean) => {
      const pf = extra.playerFouls[p.id] ?? 0;
      const pts = stats.get(p.id)?.pts ?? 0;
      return (
        <PlayerTile
          key={p.id}
          player={p}
          active={active}
          disabled={disabled}
          rejected={rejected.has(p.id)}
          onClick={() => setTarget({ side: s, player: p })}
          badge={
            pf > 0 ? (
              <span
                className={cn(
                  "rounded px-1 font-score text-xs font-bold",
                  fouledOut(p.id) ? "bg-destructive text-white" : pf >= config.foulLimit - 1 ? "bg-warning/40" : "bg-muted",
                )}
                aria-label={`${pf} personal fouls`}
              >
                {fouledOut(p.id) ? "OUT" : `${pf}F`}
              </span>
            ) : null
          }
          sub={`${pts} pts`}
        />
      );
    };
    return (
      <div className="grid gap-2">
        <div className="grid grid-cols-3 gap-2 sm:grid-cols-4 md:grid-cols-3 xl:grid-cols-4">
          <TapButton
            tone="ghost"
            className="min-h-16 flex-col gap-0 text-xs"
            disabled={disabled}
            onClick={() => setTarget({ side: s, player: null })}
            aria-label={`Team actions for ${match.sides[s - 1].name}`}
          >
            <Users />
            Team
          </TapButton>
          {(tracked ? onCourt : roster).map((p) => tile(p, true))}
        </div>
        {tracked && bench.length > 0 ? (
          <>
            <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Bench</div>
            <div className="grid grid-cols-3 gap-2 sm:grid-cols-4 md:grid-cols-3 xl:grid-cols-4">{bench.map((p) => tile(p, false))}</div>
          </>
        ) : null}
        {roster.length > 0 ? (
          <Button variant="outline" className="h-12" disabled={disabled} onClick={() => setLineupSide(s)}>
            <Users /> {tracked ? "Edit lineup" : "Set starting lineup"}
          </Button>
        ) : (
          <p className="text-sm text-muted-foreground">No rostered players — use team buttons.</p>
        )}
      </div>
    );
  };

  const t = target;
  const onCourtIds = t ? extra.onCourt[t.side - 1] : [];
  const targetOnCourt = !!t?.player && onCourtIds.includes(t.player.id);

  return (
    <div className="grid gap-4">
      {/* Side switcher on phones, both columns on tablets */}
      <Segmented
        className="md:hidden"
        label="Team"
        value={side}
        onChange={setSide}
        options={match.sides.map((s) => ({ value: s.side, label: s.shortName }))}
      />
      <div className="grid gap-4 md:grid-cols-2">
        {([1, 2] as const).map((s) => (
          <section key={s} aria-label={match.sides[s - 1].name} className={cn(s !== side && "hidden md:block")}>
            <h2 className="mb-2 hidden truncate text-sm font-semibold md:block">{match.sides[s - 1].name}</h2>
            {sideColumn(s)}
          </section>
        ))}
      </div>

      {/* Flow controls */}
      <div className="grid grid-cols-2 gap-2">
        {([1, 2] as const).map((s) => (
          <TapButton
            key={s}
            disabled={disabled || extra.timeoutsUsed[s - 1] >= config.timeoutsPerGame}
            onClick={() => onEvent({ type: "timeout", side: s, playerId: null, clockSeconds: readClock(props) })}
          >
            <Timer /> Timeout {match.sides[s - 1].shortName}
          </TapButton>
        ))}
        {!segment?.complete ? (
          <TapButton
            tone="brand"
            className="col-span-2"
            disabled={disabled}
            onClick={() =>
              confirm({
                title: `End ${segment?.label}?`,
                description:
                  isLast && tied && !config.allowDraw
                    ? "The score is tied — overtime will be added."
                    : isLast
                      ? "This is the final period. You'll then confirm the end of the game."
                      : "The clock resets for the next period.",
                confirmLabel: `End ${segment?.label}`,
                onConfirm: () => onEvent({ type: "period_end", side: null, playerId: null, clockSeconds: 0 }),
              })
            }
          >
            <Flag /> End {segment?.label}
          </TapButton>
        ) : null}
        {segment?.complete && isLast && (!tied || config.allowDraw) ? (
          <TapButton
            tone="brand"
            className="col-span-2"
            disabled={disabled}
            onClick={() =>
              confirm({
                title: "End game?",
                description: "The game will be marked complete and await official confirmation.",
                confirmLabel: "End game",
                onConfirm: () => onEvent({ type: "game_end", side: null, playerId: null }),
              })
            }
          >
            <Flag /> End game
          </TapButton>
        ) : null}
      </div>

      {/* Player / team action sheet */}
      <Sheet
        open={!!t}
        onOpenChange={(o) => !o && setTarget(null)}
        title={t ? `${t.player ? playerLabel(t.player) : "Team"} · ${match.sides[t.side - 1].shortName}` : ""}
        description={
          t?.player && fouledOut(t.player.id) ? "This player has fouled out." : t?.player ? undefined : "Team-level events (no player attribution)."
        }
      >
        {t ? (
          <div className="grid gap-3">
            <div className="grid grid-cols-3 gap-2">
              {SCORE_ACTIONS.map((a) => (
                <TapButton key={a.type} tone={a.tone} size="lg" className="flex-col gap-0" onClick={() => send(a.type, t)}>
                  <span className="font-score text-2xl leading-none">{a.label}</span>
                  <span className="text-[11px] font-medium opacity-90">{a.hint}</span>
                </TapButton>
              ))}
            </div>
            <div className="grid grid-cols-3 gap-2">
              {STAT_ACTIONS.map((a) => (
                <TapButton key={a.type} onClick={() => send(a.type, t)}>
                  {a.label}
                </TapButton>
              ))}
            </div>
            <div className="grid grid-cols-2 gap-2">
              <TapButton tone="foul" onClick={() => send("foul", t, { kind: "personal" })}>
                {t.player ? "Personal foul" : "Team foul"}
              </TapButton>
              <TapButton tone="foul" onClick={() => send("foul", t, { kind: "technical" })}>
                Technical foul
              </TapButton>
            </div>
            {t.player && onCourtIds.length > 0 ? (
              <TapButton
                onClick={() => {
                  setSubFor(t);
                  setTarget(null);
                }}
              >
                <ArrowLeftRight /> {targetOnCourt ? "Substitute out…" : "Substitute in…"}
              </TapButton>
            ) : null}
          </div>
        ) : null}
      </Sheet>

      {/* Substitution picker */}
      <Sheet
        open={!!subFor}
        onOpenChange={(o) => !o && setSubFor(null)}
        title={subFor?.player ? (extra.onCourt[subFor.side - 1].includes(subFor.player.id) ? `Who comes in for ${playerLabel(subFor.player)}?` : `${playerLabel(subFor.player)} comes in for…`) : ""}
      >
        {subFor?.player ? (
          <SubPicker
            target={subFor}
            players={match.sides[subFor.side - 1].players}
            onCourt={extra.onCourt[subFor.side - 1]}
            fouledOut={fouledOut}
            rejected={rejected}
            onPick={(other) => {
              const player = subFor.player!;
              const goingOut = extra.onCourt[subFor.side - 1].includes(player.id);
              onEvent({
                type: "sub",
                side: subFor.side,
                playerId: null,
                clockSeconds: readClock(props),
                payload: goingOut ? { inPlayerId: other.id, outPlayerId: player.id } : { inPlayerId: player.id, outPlayerId: other.id },
              });
              setSubFor(null);
            }}
          />
        ) : null}
      </Sheet>

      {/* Lineup */}
      <Sheet open={lineupSide !== null} onOpenChange={(o) => !o && setLineupSide(null)} title={lineupSide ? `Lineup · ${match.sides[lineupSide - 1].name}` : ""} description="Choose the players on the court.">
        {lineupSide ? (
          <LineupPicker
            players={match.sides[lineupSide - 1].players}
            initial={extra.onCourt[lineupSide - 1]}
            fouledOut={fouledOut}
            onSave={(ids) => {
              onEvent({ type: "lineup", side: lineupSide, playerId: null, payload: { playerIds: ids } });
              setLineupSide(null);
            }}
          />
        ) : null}
      </Sheet>
    </div>
  );
}

function SubPicker({
  target,
  players,
  onCourt,
  fouledOut,
  rejected,
  onPick,
}: {
  target: SheetTarget;
  players: RosterPlayer[];
  onCourt: string[];
  fouledOut: (id: string) => boolean;
  rejected: ReadonlySet<string>;
  onPick: (p: RosterPlayer) => void;
}) {
  const goingOut = onCourt.includes(target.player!.id);
  const { onCourt: court, bench } = splitLineup(players, onCourt);
  const options = goingOut ? bench.filter((p) => !fouledOut(p.id)) : court;
  if (options.length === 0) return <p className="text-sm text-muted-foreground">No eligible players.</p>;
  return (
    <div className="grid grid-cols-3 gap-2">
      {options.map((p) => (
        <PlayerTile key={p.id} player={p} active rejected={rejected.has(p.id)} onClick={() => onPick(p)} />
      ))}
    </div>
  );
}

function LineupPicker({
  players,
  initial,
  fouledOut,
  onSave,
}: {
  players: RosterPlayer[];
  initial: string[];
  fouledOut: (id: string) => boolean;
  onSave: (ids: string[]) => void;
}) {
  const [ids, setIds] = React.useState<string[]>(initial);
  const toggle = (id: string) => setIds((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]));
  return (
    <div className="grid gap-3">
      <ul className="grid max-h-[50dvh] gap-1 overflow-y-auto">
        {players.map((p) => (
          <li key={p.id}>
            <label className="flex min-h-12 cursor-pointer items-center gap-3 rounded-lg border px-3">
              <Checkbox checked={ids.includes(p.id)} onChange={() => toggle(p.id)} disabled={fouledOut(p.id)} className="size-5" />
              <span className="w-8 font-score text-lg font-bold">{p.jersey ?? "—"}</span>
              <span className="truncate text-sm">{p.name}</span>
              {fouledOut(p.id) ? <Badge variant="destructive" className="ml-auto">Fouled out</Badge> : null}
            </label>
          </li>
        ))}
      </ul>
      <Button size="lg" disabled={ids.length === 0} onClick={() => onSave(ids)}>
        Save lineup ({ids.length} on court)
      </Button>
    </div>
  );
}
