"use client";
import * as React from "react";
import { CheckCircle2, Pencil, RotateCcw, ShieldCheck, Undo2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Alert } from "@/components/ui/misc";
import { cn, formatDateTime } from "@/lib/utils";
import { findPlayer, playerLabel, topPerformers } from "./helpers";
import type { ConsoleMatch, ConsolePermissions, ConsoleSnapshot } from "./types";
import type { MatchState } from "@/lib/sports";

export function MatchSummary({ match, snapshot, state, official }: { match: ConsoleMatch; snapshot: ConsoleSnapshot; state: MatchState; official: boolean }) {
  const r = snapshot.result;
  const forfeit = snapshot.status === "forfeit";
  const score: [number, number] = official && r.score1 != null && r.score2 != null ? [r.score1, r.score2] : [state.score[0], state.score[1]];
  const winner: 1 | 2 | null = official
    ? r.winnerEntrantId === match.sides[0].entrantId
      ? 1
      : r.winnerEntrantId === match.sides[1].entrantId
        ? 2
        : null
    : state.winner;
  const performers = forfeit ? [] : topPerformers(snapshot.playerStats, match.leaderboardColumns.length ? match.leaderboardColumns : match.statColumns, 4);
  const showSegments = !forfeit && (state.segments.length > 1 || match.hasSecondaryScore);

  return (
    <section aria-label="Match summary" className="rounded-2xl border bg-card p-4">
      <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-3 text-center">
        {[0, 1].map((i) => (
          <div key={i} className={cn("min-w-0", i === 1 && "order-3")}>
            <div className={cn("truncate text-sm font-semibold", winner === i + 1 && "text-success")}>{match.sides[i].name}</div>
            <div className={cn("font-score text-6xl font-bold leading-none tabular-nums", winner !== null && winner !== i + 1 && "text-muted-foreground")}>{score[i]}</div>
            {official && match.hasSecondaryScore && r.points1 != null ? (
              <div className="font-score text-sm text-muted-foreground">{i === 0 ? r.points1 : r.points2} pts</div>
            ) : null}
          </div>
        ))}
        <div className="order-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          {forfeit ? "Forfeit" : (r.isDraw && official) || (state.isDraw && !official) ? "Draw" : "Final"}
        </div>
      </div>

      {showSegments ? (
        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-center text-sm">
            <thead>
              <tr className="text-xs text-muted-foreground">
                <th className="px-2 py-1 text-left font-medium">Team</th>
                {state.segments.map((s, i) => (
                  <th key={i} className="px-2 py-1 font-medium">
                    {s.label}
                  </th>
                ))}
                {match.hasSecondaryScore ? <th className="px-2 py-1 font-medium">Pts</th> : null}
              </tr>
            </thead>
            <tbody className="font-score tabular-nums">
              {[0, 1].map((i) => (
                <tr key={i} className="border-t">
                  <td className="truncate px-2 py-1.5 text-left font-sans font-medium">{match.sides[i].shortName}</td>
                  {state.segments.map((s, j) => (
                    <td key={j} className={cn("px-2 py-1.5", s.winner === i + 1 && "font-bold")}>
                      {s.score[i]}
                    </td>
                  ))}
                  {match.hasSecondaryScore ? <td className="px-2 py-1.5">{state.totals[i]}</td> : null}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}

      {performers.length > 0 ? (
        <div className="mt-4">
          <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Top performers</h3>
          <ul className="grid gap-2 sm:grid-cols-2">
            {performers.map((p) => {
              const pl = findPlayer(match.sides, p.playerId);
              return (
                <li key={p.column.key} className="flex items-center gap-3 rounded-lg border px-3 py-2">
                  <span className="font-score text-2xl font-bold tabular-nums">{p.value}</span>
                  <span className="min-w-0">
                    <span className="block text-xs font-semibold uppercase text-muted-foreground">{p.column.label}</span>
                    <span className="block truncate text-sm">
                      {pl ? playerLabel(pl) : "Unknown player"} · {match.sides[p.side - 1].shortName}
                    </span>
                  </span>
                </li>
              );
            })}
          </ul>
        </div>
      ) : null}
    </section>
  );
}

export function AwaitingConfirmation({
  match,
  snapshot,
  state,
  permissions,
  canEdit,
  busy,
  onFinalize,
  onReopen,
  onUndo,
}: {
  match: ConsoleMatch;
  snapshot: ConsoleSnapshot;
  state: MatchState;
  permissions: ConsolePermissions;
  canEdit: boolean;
  busy: boolean;
  onFinalize: () => void;
  onReopen: () => void;
  onUndo: () => void;
}) {
  return (
    <div className="grid gap-4">
      <MatchSummary match={match} snapshot={snapshot} state={state} official={false} />
      <Alert variant="warning" title="Awaiting confirmation">
        The game is over but the result is not official yet. Standings, brackets and player stats update only after the result is confirmed.
      </Alert>
      {permissions.canFinalize ? (
        <Button size="xl" className="w-full" disabled={busy} onClick={onFinalize}>
          <ShieldCheck /> Confirm official result
        </Button>
      ) : (
        <Alert title="A referee or organizer must confirm">
          You can&apos;t confirm official results for this match. Ask the assigned referee or a tournament organizer to open this match and confirm.
        </Alert>
      )}
      <div className="grid grid-cols-2 gap-2">
        <Button variant="outline" size="lg" disabled={!canEdit || busy} onClick={onReopen}>
          <RotateCcw /> Reopen
        </Button>
        <Button variant="outline" size="lg" disabled={!canEdit || busy} onClick={onUndo}>
          <Undo2 /> Undo last
        </Button>
      </div>
    </div>
  );
}

export function FinalResult({
  match,
  snapshot,
  state,
  permissions,
  onCorrect,
}: {
  match: ConsoleMatch;
  snapshot: ConsoleSnapshot;
  state: MatchState;
  permissions: ConsolePermissions;
  onCorrect: () => void;
}) {
  return (
    <div className="grid gap-4">
      <Alert variant="success" title={snapshot.status === "forfeit" ? "Forfeit recorded" : "Official result"}>
        <span className="inline-flex items-center gap-1.5">
          <CheckCircle2 className="size-4" />
          Confirmed {snapshot.result.finalizedAt ? formatDateTime(snapshot.result.finalizedAt, match.timezone) : ""}. Standings and brackets are updated.
        </span>
      </Alert>
      <MatchSummary match={match} snapshot={snapshot} state={state} official />
      {permissions.isStaff ? (
        <Button variant="outline" size="lg" onClick={onCorrect}>
          <Pencil /> Correct result
        </Button>
      ) : null}
    </div>
  );
}
