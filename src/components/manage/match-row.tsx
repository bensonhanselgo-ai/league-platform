import Link from "next/link";
import { MapPin } from "lucide-react";
import { cn, formatDateTime } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { SportIcon } from "@/components/league/sport-icon";
import { STATUS_TEXT, type MatchStatus } from "./labels";

export type ConsoleMatch = {
  id: string;
  status: MatchStatus;
  scheduled_at: string | null;
  label: string;
  key: string;
  score1: number | null;
  score2: number | null;
  live_state?: unknown;
  e1: { name: string } | null;
  e2: { name: string } | null;
  court: { name: string; venue: { name: string } | null } | null;
  competition: { id: string; name: string } | null;
  sport: { sport_key: string; name: string } | null;
};

export function statusVariant(s: MatchStatus) {
  return s === "in_progress" ? "live" : s === "completed" ? "warning" : s === "finalized" || s === "forfeit" ? "success" : s === "cancelled" || s === "postponed" ? "destructive" : "secondary";
}

/** Compact match line for console lists. */
export function MatchRow({ m, tz, href, action, className }: { m: ConsoleMatch; tz: string; href?: string; action?: React.ReactNode; className?: string }) {
  const live = (m.live_state ?? {}) as { score?: [number, number] };
  const s1 = m.score1 ?? live.score?.[0];
  const s2 = m.score2 ?? live.score?.[1];
  const showScore = ["in_progress", "completed", "finalized", "forfeit"].includes(m.status) && s1 != null;
  const body = (
    <>
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          {m.sport ? <SportIcon sport={m.sport.sport_key} className="size-3.5" /> : null}
          <span className="truncate">
            {m.competition?.name} · {m.label || m.key}
          </span>
        </div>
        <div className="truncate text-sm font-medium">
          {m.e1?.name ?? "TBD"} <span className="text-muted-foreground">vs</span> {m.e2?.name ?? "TBD"}
        </div>
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          <span>{formatDateTime(m.scheduled_at, tz)}</span>
          {m.court ? (
            <span className="inline-flex items-center gap-0.5 truncate">
              <MapPin className="size-3" /> {m.court.venue?.name ? `${m.court.venue.name} · ` : ""}
              {m.court.name}
            </span>
          ) : null}
        </div>
      </div>
      <div className="flex shrink-0 flex-col items-end gap-1">
        {showScore ? (
          <span className="font-score text-lg font-semibold tabular-nums">
            {s1}–{s2}
          </span>
        ) : null}
        <Badge variant={statusVariant(m.status)}>{STATUS_TEXT[m.status]}</Badge>
      </div>
    </>
  );
  return (
    <div className={cn("flex items-center gap-3 rounded-lg border bg-card px-3 py-2.5", className)}>
      {href ? (
        <Link href={href} className="flex min-w-0 flex-1 items-center gap-3 hover:opacity-80">
          {body}
        </Link>
      ) : (
        <div className="flex min-w-0 flex-1 items-center gap-3">{body}</div>
      )}
      {action}
    </div>
  );
}
