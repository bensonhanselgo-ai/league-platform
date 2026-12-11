import Link from "next/link";
import { MapPin } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { SportIcon } from "@/components/league/sport-icon";
import { STATUS_LABELS, type MatchListItem } from "@/lib/data/competition";
import { cn, formatDateTime } from "@/lib/utils";

/**
 * Compact match line for personal views: highlights the viewer's side and,
 * for official results, whether they won or lost.
 */
export function MatchRow({ match, tz, mine, leagueName, href }: { match: MatchListItem; tz: string; mine: Set<string>; leagueName?: string; href?: string }) {
  const side1 = !!match.entrant1_id && mine.has(match.entrant1_id);
  const side2 = !!match.entrant2_id && mine.has(match.entrant2_id);
  const official = match.status === "finalized" || match.status === "forfeit";
  const myWin = official && match.winner_entrant_id && mine.has(match.winner_entrant_id);
  const myLoss = official && !match.is_draw && match.winner_entrant_id && (side1 || side2) && !myWin;
  const live = match.status === "in_progress";
  const venue = match.court ? `${match.court.name}${match.court.venue ? ` · ${match.court.venue.name}` : ""}` : null;
  const showScore = official || live;
  const s1 = live ? (match.live_state as { score?: number[] } | null)?.score?.[0] ?? match.score1 : match.score1;
  const s2 = live ? (match.live_state as { score?: number[] } | null)?.score?.[1] ?? match.score2 : match.score2;
  return (
    <Link
      href={href ?? `/matches/${match.id}`}
      className="group block rounded-lg border bg-card p-3 transition-colors hover:border-foreground/20 hover:bg-muted/30"
    >
      <div className="mb-2 flex items-center gap-2 text-xs text-muted-foreground">
        {match.sport && <SportIcon sport={match.sport.sport_key} className="size-3.5" />}
        <span className="truncate">{[leagueName, match.competition?.name, match.label || null].filter(Boolean).join(" · ")}</span>
        <span className="ml-auto shrink-0">
          {live ? <Badge variant="live">Live</Badge>
            : myWin ? <Badge variant="success">W</Badge>
            : myLoss ? <Badge variant="destructive">L</Badge>
            : official && match.is_draw ? <Badge>D</Badge>
            : match.status !== "scheduled" ? <Badge variant="outline">{STATUS_LABELS[match.status]}</Badge> : null}
        </span>
      </div>
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1">
        <Side name={match.e1?.name ?? "TBD"} mine={side1} winner={official && match.winner_entrant_id === match.entrant1_id} />
        <span className={cn("font-score text-lg font-semibold", !showScore && "text-muted-foreground")}>{showScore ? (s1 ?? "–") : ""}</span>
        <Side name={match.e2?.name ?? "TBD"} mine={side2} winner={official && match.winner_entrant_id === match.entrant2_id} />
        <span className={cn("font-score text-lg font-semibold", !showScore && "text-muted-foreground")}>{showScore ? (s2 ?? "–") : ""}</span>
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
        <span>{formatDateTime(match.scheduled_at, tz)}</span>
        {venue && <span className="inline-flex items-center gap-1"><MapPin className="size-3" />{venue}</span>}
      </div>
    </Link>
  );
}

function Side({ name, mine, winner }: { name: string; mine: boolean; winner: boolean }) {
  return (
    <span className={cn("flex min-w-0 items-center gap-2 text-sm", winner && "font-semibold", mine && "text-foreground")}>
      <span className={cn("size-1.5 shrink-0 rounded-full", mine ? "bg-accent" : "bg-transparent")} aria-hidden />
      <span className={cn("truncate", mine && "font-semibold underline decoration-accent decoration-2 underline-offset-4")}>{name}</span>
      {mine && <span className="sr-only">(you)</span>}
    </span>
  );
}
