import Link from "next/link";
import { MapPin } from "lucide-react";
import type { MatchListItem } from "@/lib/data/competition";
import { SportIcon } from "@/components/league/sport-icon";
import { cn, formatDateTime, formatTime } from "@/lib/utils";
import { displayScore, isSetSport, parseLiveState } from "./format";
import { MatchStatusBadge } from "./match-status-badge";

export type MatchCardProps = {
  match: MatchListItem;
  tz: string;
  /** Defaults to the public match center `/matches/[id]`. Pass `null` for a non-link card. */
  href?: string | null;
  showCompetition?: boolean;
  /** Show only the time (for lists already grouped by date). */
  timeOnly?: boolean;
  /** Entrants to emphasise (e.g. "my team"). */
  highlightEntrantIds?: string[];
  className?: string;
};

/** Compact match tile: entrants, score or start time, status, court and (optionally) competition. */
export function MatchCard({ match, tz, href, showCompetition, timeOnly, highlightEntrantIds, className }: MatchCardProps) {
  const score = displayScore(match);
  const live = match.status === "in_progress";
  const official = match.status === "finalized" || match.status === "forfeit";
  const sportKey = match.sport?.sport_key ?? "custom";
  const liveState = parseLiveState(match.live_state);
  const currentSegment = live && liveState?.segments?.length ? liveState.segments[liveState.currentSegment ?? liveState.segments.length - 1]?.label : null;
  const showPoints = official && isSetSport(sportKey) && match.points1 != null && match.points2 != null;

  const side = (n: 1 | 2) => {
    const e = n === 1 ? match.e1 : match.e2;
    const id = n === 1 ? match.entrant1_id : match.entrant2_id;
    const won = !!match.winner_entrant_id && match.winner_entrant_id === id;
    const lost = official && !!match.winner_entrant_id && !won;
    const forfeited = !!match.forfeit_entrant_id && match.forfeit_entrant_id === id;
    const name = e?.name ?? (match.status === "bye" ? "Bye" : "TBD");
    const s = score ? score[n - 1] : null;
    return (
      <div className={cn("flex items-center gap-3", lost && "text-muted-foreground")}>
        <span className={cn("h-5 w-1 shrink-0 rounded-full", won ? "bg-brand" : "bg-transparent")} aria-hidden />
        <span className={cn("min-w-0 flex-1 truncate text-[15px]", won ? "font-semibold" : "font-medium", !e && "italic text-muted-foreground", highlightEntrantIds?.includes(id ?? "") && "underline decoration-brand decoration-2 underline-offset-4")}>
          {name}
          {forfeited && <span className="ml-2 rounded bg-warning/20 px-1 text-[10px] font-bold uppercase text-[oklch(0.45_0.12_70)]">FF</span>}
        </span>
        {s != null && (
          <span className={cn("font-score text-2xl leading-none font-bold tabular-nums", live && "text-foreground", lost && "font-semibold")}>{s}</span>
        )}
      </div>
    );
  };

  const body = (
    <>
      <div className="mb-2.5 flex items-center justify-between gap-2 text-xs text-muted-foreground">
        <div className="flex min-w-0 items-center gap-1.5">
          {showCompetition && match.sport && <SportIcon sport={sportKey} className="size-3.5 shrink-0 text-brand" title={match.sport.name} />}
          <span className="truncate">
            {showCompetition && match.competition ? match.competition.name : null}
            {showCompetition && match.competition && (match.label || match.group_label) ? " · " : null}
            {match.label || (match.group_label ? `Group ${match.group_label}` : "")}
          </span>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          {live && currentSegment && <span className="font-score text-sm font-semibold text-live">{currentSegment}</span>}
          {match.status === "scheduled" ? (
            <span className="font-medium text-foreground">{match.scheduled_at ? (timeOnly ? formatTime(match.scheduled_at, tz) : formatDateTime(match.scheduled_at, tz)) : "Time TBD"}</span>
          ) : (
            <MatchStatusBadge status={match.status} />
          )}
        </div>
      </div>
      <div className="grid gap-1.5">
        {side(1)}
        {side(2)}
      </div>
      {(match.court || showPoints || (match.status !== "scheduled" && match.scheduled_at)) && (
        <div className="mt-2.5 flex items-center justify-between gap-2 border-t pt-2 text-xs text-muted-foreground">
          <span className="flex min-w-0 items-center gap-1 truncate">
            {match.court && (
              <>
                <MapPin className="size-3 shrink-0" />
                <span className="truncate">{match.court.venue?.name ? `${match.court.venue.name} · ` : ""}{match.court.name}</span>
              </>
            )}
          </span>
          <span className="shrink-0">
            {showPoints ? <span className="font-score text-sm">Pts {match.points1}–{match.points2}</span> : match.status !== "scheduled" && match.scheduled_at ? formatDateTime(match.scheduled_at, tz, { weekday: undefined }) : null}
          </span>
        </div>
      )}
    </>
  );

  const classes = cn(
    "block rounded-xl border bg-card p-3.5 transition-all",
    live && "border-live/40 ring-1 ring-live/20",
    href !== null && "hover:-translate-y-px hover:border-foreground/20 hover:shadow-md",
    className,
  );
  if (href === null || match.status === "bye") return <div className={classes}>{body}</div>;
  return (
    <Link href={href ?? `/matches/${match.id}`} className={classes}>
      {body}
    </Link>
  );
}
