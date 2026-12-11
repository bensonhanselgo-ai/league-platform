"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { getSportModule } from "@/lib/sports";
import type { ScoringEvent, Side } from "@/lib/sports/types";
import type { Database } from "@/lib/supabase/database.types";
import { cn } from "@/lib/utils";

type EventRow = Database["public"]["Tables"]["scoring_events"]["Row"];

export function rowToEvent(e: EventRow): ScoringEvent {
  return {
    id: e.id,
    seq: e.seq,
    side: (e.side as Side | null) ?? null,
    playerId: e.player_id,
    type: e.type,
    value: e.value == null ? null : Number(e.value),
    period: e.period,
    clockSeconds: e.clock_seconds,
    payload: (e.payload ?? {}) as Record<string, unknown>,
    voided: e.voided,
  };
}

export type EventFeedProps = {
  matchId: string;
  sportKey: string;
  /** Parsed or raw scoring config of the match. */
  config: unknown;
  initialEvents: ScoringEvent[];
  players: { id: string; name: string; jersey?: string | null }[];
  entrantNames: [string, string];
  /** Refresh server components (box score etc.) when new events arrive. */
  refreshOnChange?: boolean;
  /** Max items to show (newest first). Default 60. */
  limit?: number;
  className?: string;
};

const HIDDEN_TYPES = new Set(["clock", "lineup"]);
const humanize = (s: string) => s.replace(/_/g, " ").replace(/^\w/, (c) => c.toUpperCase());
const fmtClock = (s: number) => `${Math.floor(s / 60)}:${String(Math.max(0, s % 60)).padStart(2, "0")}`;

/** Play-by-play feed; re-fetches the event log on scoring_events INSERT/UPDATE (voids are updates). */
export function EventFeed({ matchId, sportKey, config, initialEvents, players, entrantNames, refreshOnChange, limit = 60, className }: EventFeedProps) {
  const [events, setEvents] = useState(initialEvents);
  const router = useRouter();
  const refreshTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const supabase = createClient();
    let cancelled = false;
    const reload = async () => {
      const { data } = await supabase.from("scoring_events").select("*").eq("match_id", matchId).order("seq");
      if (cancelled || !data) return;
      setEvents(data.map(rowToEvent));
      if (refreshOnChange) {
        if (refreshTimer.current) clearTimeout(refreshTimer.current);
        refreshTimer.current = setTimeout(() => router.refresh(), 1500);
      }
    };
    const channel = supabase
      .channel(`event-feed-${matchId}`)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "scoring_events", filter: `match_id=eq.${matchId}` }, () => void reload())
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "scoring_events", filter: `match_id=eq.${matchId}` }, () => void reload())
      .subscribe();
    return () => {
      cancelled = true;
      if (refreshTimer.current) clearTimeout(refreshTimer.current);
      void supabase.removeChannel(channel);
    };
  }, [matchId, refreshOnChange, router]);

  const items = useMemo(() => {
    const sport = getSportModule(sportKey);
    const parsed = sport.parseConfig(config);
    const defs = new Map(sport.eventTypes(parsed).map((d) => [d.type, d]));
    const active = events.filter((e) => !e.voided).sort((a, b) => a.seq - b.seq);
    const withScore = active.length <= 800;
    const out: { e: ScoringEvent; label: string; scores: boolean; flow: boolean; score: [number, number] | null; segment: string | null }[] = [];
    const segOf = (st: { segments: { label: string }[]; currentSegment: number }) => st.segments[Math.min(st.currentSegment, st.segments.length - 1)]?.label ?? null;
    // Segment an event belongs to = the current segment *before* it was applied.
    let prevSegment: string | null = withScore ? segOf(sport.initialState(parsed)) : null;
    for (let i = 0; i < active.length; i++) {
      const e = active[i];
      const def = defs.get(e.type);
      let score: [number, number] | null = null;
      const segment = prevSegment;
      if (withScore) {
        const st = sport.reduce(parsed, active.slice(0, i + 1));
        prevSegment = segOf(st);
        if (def?.scores) score = [st.totals[0], st.totals[1]];
      }
      if (HIDDEN_TYPES.has(e.type)) continue;
      const kind = typeof e.payload.kind === "string" ? humanize(e.payload.kind) : null;
      let label = def?.label ?? humanize(e.type);
      if (kind && kind.toLowerCase() !== label.toLowerCase()) label = `${label} · ${kind}`;
      if (e.type === "score") label = `${label.replace(/^\w/, (c) => c.toUpperCase())} +${e.value ?? 1}`;
      if (e.type === "stat" && typeof e.payload.key === "string") label = humanize(e.payload.key);
      out.push({ e, label, scores: !!def?.scores, flow: def?.group === "flow", score, segment });
    }
    return out.reverse().slice(0, limit);
  }, [events, sportKey, config, limit]);

  const byId = useMemo(() => new Map(players.map((p) => [p.id, p])), [players]);

  if (!items.length) {
    return <p className={cn("rounded-xl border border-dashed px-4 py-8 text-center text-sm text-muted-foreground", className)}>Play-by-play will appear here once the game starts.</p>;
  }

  return (
    <ol className={cn("divide-y overflow-hidden rounded-xl border bg-card", className)} aria-live="polite">
      {items.map(({ e, label, scores, flow, score, segment }) => {
        const p = e.playerId ? byId.get(e.playerId) : undefined;
        return (
          <li key={e.id} className={cn("flex items-center gap-3 px-4 py-2.5 text-sm", flow && "bg-muted/40 text-muted-foreground")}>
            <span className="w-14 shrink-0 font-score text-xs text-muted-foreground">
              {segment ?? ""}
              {e.clockSeconds != null && <span className="block">{fmtClock(e.clockSeconds)}</span>}
            </span>
            <span className={cn("size-2 shrink-0 rounded-full", e.side === 1 ? "bg-brand" : e.side === 2 ? "bg-brand-2" : "bg-transparent")} aria-hidden />
            <div className="min-w-0 flex-1">
              <div className={cn("truncate", scores && "font-semibold")}>{label}</div>
              <div className="truncate text-xs text-muted-foreground">
                {p ? `${p.jersey ? `#${p.jersey} ` : ""}${p.name}` : null}
                {p && e.side ? " · " : null}
                {e.side ? entrantNames[e.side - 1] : null}
              </div>
            </div>
            {score && (
              <span className="shrink-0 font-score text-base font-semibold tabular-nums">
                {score[0]}–{score[1]}
              </span>
            )}
          </li>
        );
      })}
    </ol>
  );
}
