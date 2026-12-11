"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import type { MatchRow } from "@/lib/data/competition";
import type { BasketballExtra, PickleballExtra, VolleyballExtra } from "@/lib/sports";
import { cn, formatDateTime } from "@/lib/utils";
import { isOfficialStatus, parseLiveState, SERVE_SPORTS, SET_UNIT, type LiveState } from "./format";
import { MatchStatusBadge } from "./match-status-badge";

/** The subset of a `matches` row the scoreboard needs (a full row works too). */
export type LiveMatch = Pick<MatchRow, "id" | "status" | "live_state" | "score1" | "score2"> &
  Partial<Pick<MatchRow, "points1" | "points2" | "winner_entrant_id" | "entrant1_id" | "entrant2_id" | "is_draw" | "version" | "scheduled_at" | "forfeit_entrant_id">>;

export type LiveScoreProps = {
  matchId: string;
  initial: LiveMatch;
  entrantNames: [string, string];
  sportKey: string;
  /** Show the per-segment (quarters / sets / games) table under the scoreboard. Default true. */
  showSegments?: boolean;
  /** Player names, used for the server indicator. */
  players?: { id: string; name: string }[];
  entrantHrefs?: [string | undefined, string | undefined];
  tz?: string;
  className?: string;
};

function useNow(active: boolean) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [active]);
  return now;
}

const fmtClock = (s: number) => {
  const v = Math.max(0, Math.round(s));
  return `${Math.floor(v / 60)}:${String(v % 60).padStart(2, "0")}`;
};

/** Realtime scoreboard: subscribes to UPDATEs of this match row and renders `live_state`. */
export function LiveScore({ matchId, initial, entrantNames, sportKey, showSegments = true, players, entrantHrefs, tz, className }: LiveScoreProps) {
  const [pushed, setPushed] = useState<LiveMatch | null>(null);
  const [connected, setConnected] = useState(false);

  useEffect(() => {
    const supabase = createClient();
    const channel = supabase
      .channel(`live-score-${matchId}`)
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "matches", filter: `id=eq.${matchId}` }, (payload) => {
        setPushed((prev) => ({ ...(prev ?? {}), ...(payload.new as LiveMatch) }));
      })
      .subscribe((status) => setConnected(status === "SUBSCRIBED"));
    return () => {
      void supabase.removeChannel(channel);
    };
  }, [matchId]);

  // Newer of the server-rendered row and the last realtime push.
  const row: LiveMatch = pushed && (pushed.version ?? 0) >= (initial.version ?? 0) ? { ...initial, ...pushed } : initial;
  const state: LiveState | null = parseLiveState(row.live_state);
  const official = isOfficialStatus(row.status);
  const live = row.status === "in_progress";

  const extra = (state?.extra ?? {}) as Record<string, unknown>;
  const clock = sportKey === "basketball" ? (extra as Partial<BasketballExtra>).clock : undefined;
  const now = useNow(!!clock?.running && live);
  const clockSeconds = clock ? (clock.running && clock.at ? clock.seconds - (now - new Date(clock.at).getTime()) / 1000 : clock.seconds) : null;

  const score: [number, number] | null =
    official || row.status === "completed"
      ? row.score1 != null && row.score2 != null
        ? [row.score1, row.score2]
        : state?.score
          ? [state.score[0], state.score[1]]
          : null
      : state?.score
        ? [state.score[0], state.score[1]]
        : null;
  const winnerSide: 1 | 2 | null = row.winner_entrant_id
    ? row.winner_entrant_id === row.entrant1_id
      ? 1
      : row.winner_entrant_id === row.entrant2_id
        ? 2
        : null
    : (state?.winner ?? null);
  const segments = state?.segments ?? [];
  const current = live && segments.length ? segments[state?.currentSegment ?? segments.length - 1] : null;
  const server = live && SERVE_SPORTS.has(sportKey) ? state?.server : null;
  const playerName = (id: string | null | undefined) => (id ? players?.find((p) => p.id === id)?.name : undefined);
  const setUnit = SET_UNIT[sportKey];

  const side = (n: 1 | 2) => {
    const name = entrantNames[n - 1];
    const href = entrantHrefs?.[n - 1];
    const lost = official && winnerSide != null && winnerSide !== n;
    const forfeited = row.forfeit_entrant_id && row.forfeit_entrant_id === (n === 1 ? row.entrant1_id : row.entrant2_id);
    return (
      <div className={cn("flex min-w-0 flex-1 flex-col gap-1", n === 1 ? "items-start text-left" : "items-end text-right")}>
        <div className={cn("flex max-w-full items-start gap-2", n === 2 && "flex-row-reverse")}>
          <span className={cn("mt-1.5 size-2.5 shrink-0 rounded-full sm:mt-2.5 sm:size-3", n === 1 ? "bg-brand" : "bg-brand-2")} aria-hidden />
          {href ? (
            <Link href={href} className={cn("line-clamp-2 font-display text-base leading-tight font-semibold break-words hyphens-auto hover:underline sm:text-2xl", lost && "opacity-60")}>
              {name}
            </Link>
          ) : (
            <span className={cn("line-clamp-2 font-display text-base leading-tight font-semibold break-words hyphens-auto sm:text-2xl", lost && "opacity-60")}>{name}</span>
          )}
        </div>
        <div className={cn("flex min-h-5 items-center gap-2 text-xs", n === 2 && "flex-row-reverse")}>
          {server?.side === n && (
            <span className="inline-flex items-center gap-1 rounded-full bg-accent/20 px-2 py-0.5 font-medium text-foreground">
              <span className="size-1.5 rounded-full bg-accent" /> Serving{playerName(server.playerId) ? ` · ${playerName(server.playerId)}` : ""}
              {server.serverNumber ? ` (${server.serverNumber})` : ""}
            </span>
          )}
          {winnerSide === n && (official || row.status === "completed") && <span className="rounded-full bg-brand px-2 py-0.5 font-semibold text-brand-fg">Winner</span>}
          {forfeited && <span className="rounded-full bg-warning/25 px-2 py-0.5 font-semibold">Forfeit</span>}
        </div>
      </div>
    );
  };

  return (
    <div className={cn("overflow-hidden rounded-2xl border bg-card", className)}>
      <div className="flex items-center justify-between gap-2 border-b bg-muted/40 px-4 py-2 text-xs text-muted-foreground">
        <div className="flex items-center gap-2">
          <MatchStatusBadge status={row.status} />
          {current && <span className="font-score text-sm font-semibold text-foreground">{current.label}</span>}
          {clockSeconds != null && live && (
            <span className={cn("font-score text-base font-bold tabular-nums", clock?.running ? "text-live" : "text-foreground")}>{fmtClock(clockSeconds)}</span>
          )}
        </div>
        <span className="flex items-center gap-1.5" title={connected ? "Receiving live updates" : "Connecting…"}>
          <span className={cn("size-1.5 rounded-full", connected ? "bg-success" : "bg-muted-foreground/40")} />
          {connected ? "Live updates" : "Connecting"}
        </span>
      </div>

      <div className="flex items-center gap-3 px-4 py-6 sm:gap-6 sm:px-8 sm:py-8">
        {side(1)}
        <div className="flex shrink-0 flex-col items-center">
          {score ? (
            <div className="flex items-center gap-2 font-score text-5xl leading-none font-bold tabular-nums sm:gap-4 sm:text-7xl">
              <span className={cn(winnerSide === 2 && official && "text-muted-foreground")}>{score[0]}</span>
              <span className="text-3xl text-muted-foreground/60 sm:text-5xl">–</span>
              <span className={cn(winnerSide === 1 && official && "text-muted-foreground")}>{score[1]}</span>
            </div>
          ) : (
            <div className="text-center">
              <div className="font-score text-3xl font-bold text-muted-foreground sm:text-4xl">VS</div>
              {row.scheduled_at && <div className="mt-1 text-xs text-muted-foreground">{formatDateTime(row.scheduled_at, tz)}</div>}
            </div>
          )}
          {score && setUnit && <div className="mt-1 text-[11px] font-semibold uppercase tracking-widest text-muted-foreground">{setUnit}</div>}
          {official && setUnit && row.points1 != null && row.points2 != null && (
            <div className="mt-0.5 font-score text-sm text-muted-foreground">
              Points {row.points1}–{row.points2}
            </div>
          )}
          {live && sportKey === "pickleball" && (extra as Partial<PickleballExtra>).callout && (
            <div className="mt-2 rounded-md bg-muted px-2 py-0.5 font-score text-lg font-semibold">{(extra as Partial<PickleballExtra>).callout}</div>
          )}
        </div>
        {side(2)}
      </div>

      {live && sportKey === "basketball" && Array.isArray((extra as Partial<BasketballExtra>).teamFouls) && (
        <div className="grid grid-cols-2 gap-px border-t bg-border text-xs">
          {([0, 1] as const).map((i) => {
            const bx = extra as Partial<BasketballExtra>;
            return (
              <div key={i} className={cn("flex gap-4 bg-card px-4 py-2 text-muted-foreground", i === 1 && "justify-end")}>
                <span>
                  Fouls <b className="font-score text-sm text-foreground">{bx.teamFouls?.[i] ?? 0}</b>
                </span>
                <span>
                  Timeouts used <b className="font-score text-sm text-foreground">{bx.timeoutsUsed?.[i] ?? 0}</b>
                </span>
              </div>
            );
          })}
        </div>
      )}
      {live && sportKey === "volleyball" && Array.isArray((extra as Partial<VolleyballExtra>).timeoutsUsed) && (
        <div className="flex justify-between border-t px-4 py-2 text-xs text-muted-foreground">
          {([0, 1] as const).map((i) => (
            <span key={i}>
              Timeouts this set <b className="font-score text-sm text-foreground">{(extra as Partial<VolleyballExtra>).timeoutsUsed?.[i] ?? 0}</b>
            </span>
          ))}
        </div>
      )}

      {showSegments && segments.length > 0 && (
        <div className="overflow-x-auto border-t">
          <table className="w-full text-sm tabular">
            <thead>
              <tr className="bg-muted/40 text-[11px] uppercase tracking-wider text-muted-foreground">
                <th className="px-4 py-2 text-left font-semibold">&nbsp;</th>
                {segments.map((s, i) => (
                  <th key={i} className={cn("px-3 py-2 text-center font-semibold", current === s && "text-live")}>
                    {s.label}
                  </th>
                ))}
                <th className="px-4 py-2 text-center font-semibold text-foreground">{setUnit ? "Pts" : "T"}</th>
              </tr>
            </thead>
            <tbody>
              {([0, 1] as const).map((i) => (
                <tr key={i} className="border-t">
                  <td className="max-w-[9rem] truncate px-4 py-2 font-medium">{entrantNames[i]}</td>
                  {segments.map((s, j) => (
                    <td key={j} className={cn("px-3 py-2 text-center font-score text-base", s.winner === i + 1 && "font-bold", !s.complete && current !== s && "text-muted-foreground")}>
                      {s.score[i]}
                    </td>
                  ))}
                  <td className="px-4 py-2 text-center font-score text-base font-bold">{state?.totals?.[i] ?? segments.reduce((a, s) => a + s.score[i], 0)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
