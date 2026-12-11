"use client";
import * as React from "react";
import { Ban, Undo2 } from "lucide-react";
import type { ScoringEvent, Segment } from "@/lib/sports";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { describeEvent, formatClock, sideName, type DescribeContext } from "./helpers";

const PAGE = 40;

export function EventTimeline({
  events,
  segments,
  ctx,
  pending,
  canEdit,
  onUndo,
  onVoid,
}: {
  events: ScoringEvent[];
  segments: Segment[];
  ctx: DescribeContext;
  pending: number;
  canEdit: boolean;
  onUndo: () => void;
  onVoid: (ev: ScoringEvent) => void;
}) {
  const [showVoided, setShowVoided] = React.useState(false);
  const [limit, setLimit] = React.useState(PAGE);
  const list = React.useMemo(() => [...events].reverse().filter((e) => showVoided || !e.voided), [events, showVoided]);
  const voidedCount = events.filter((e) => e.voided).length;
  const activeCount = events.length - voidedCount;

  return (
    <section aria-label="Event log" className="rounded-xl border bg-card">
      <div className="flex items-center gap-2 border-b px-3 py-2">
        <h2 className="whitespace-nowrap text-sm font-semibold">Event log</h2>
        <span className="whitespace-nowrap text-xs text-muted-foreground">{activeCount}</span>
        <div className="ml-auto flex items-center gap-1">
          {voidedCount > 0 ? (
            <Button variant="ghost" size="sm" className="h-10 px-2 text-xs" onClick={() => setShowVoided((v) => !v)} aria-pressed={showVoided}>
              {showVoided ? "Hide" : "Show"} voided ({voidedCount})
            </Button>
          ) : null}
          <Button variant="outline" className="h-12" onClick={onUndo} disabled={!canEdit || activeCount === 0}>
            <Undo2 /> Undo
          </Button>
        </div>
      </div>
      {pending > 0 ? (
        <div className="border-b bg-muted/50 px-3 py-2 text-xs text-muted-foreground" role="status">
          Saving {pending} action{pending > 1 ? "s" : ""}…
        </div>
      ) : null}
      {list.length === 0 ? (
        <p className="px-3 py-6 text-center text-sm text-muted-foreground">No events yet.</p>
      ) : (
        <ol className="divide-y">
          {list.slice(0, limit).map((e) => {
            const d = describeEvent(e, ctx);
            const seg = e.period ? segments[e.period - 1]?.label : null;
            const team = sideName(ctx.sides, e.side);
            return (
              <li key={e.id} className={cn("flex min-h-14 items-center gap-3 px-3 py-1.5", e.voided && "opacity-50")}>
                <div className="w-12 shrink-0 text-center font-score text-xs leading-tight text-muted-foreground tabular-nums">
                  <div>{seg ?? "—"}</div>
                  {e.clockSeconds != null && ctx.sportKey === "basketball" ? <div>{formatClock(e.clockSeconds)}</div> : null}
                </div>
                <div className="min-w-0 flex-1">
                  <div className={cn("truncate text-sm font-medium", e.voided && "line-through")}>
                    {team ? <span className="mr-1.5 rounded bg-muted px-1.5 py-0.5 text-[11px] font-bold uppercase">{team}</span> : null}
                    {d.title}
                  </div>
                  {d.detail || e.voided ? (
                    <div className="truncate text-xs text-muted-foreground">{[d.detail, e.voided ? "voided" : null].filter(Boolean).join(" · ")}</div>
                  ) : null}
                </div>
                {!e.voided && canEdit ? (
                  <Button variant="ghost" size="icon" className="size-12 shrink-0" aria-label={`Void: ${d.title}`} onClick={() => onVoid(e)}>
                    <Ban />
                  </Button>
                ) : null}
              </li>
            );
          })}
        </ol>
      )}
      {list.length > limit ? (
        <div className="border-t p-2">
          <Button variant="ghost" className="h-12 w-full" onClick={() => setLimit((l) => l + PAGE)}>
            Show more ({list.length - limit})
          </Button>
        </div>
      ) : null}
    </section>
  );
}
