import Link from "next/link";
import { getSportModule } from "@/lib/sports";
import type { StatLine } from "@/lib/sports/types";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { cn } from "@/lib/utils";
import { formatStat } from "./format";

export type BoxScorePlayer = { id: string; name: string; jersey: string | null };

export type BoxScoreProps = {
  sportKey: string;
  /** Raw or parsed sport config (it is parsed again, which is idempotent). */
  config: unknown;
  playerStats: StatLine[];
  players: BoxScorePlayer[];
  entrantNames: [string, string];
  /** Link player names (e.g. to the public profile). Return undefined for no link. */
  playerHref?: (playerId: string) => string | undefined;
  /** Hide stat columns that are zero for everybody (useful when a league tracks only a few stats). */
  hideEmptyColumns?: boolean;
  /** "split" (default): sides side-by-side on large screens. "stack": always one above the other. */
  layout?: "split" | "stack";
  className?: string;
};

/** Per-side box score using the sport module's tracked stat columns, with a totals row. */
export function BoxScore({ sportKey, config, playerStats, players, entrantNames, playerHref, hideEmptyColumns, layout = "split", className }: BoxScoreProps) {
  const sport = getSportModule(sportKey);
  const parsed = sport.parseConfig(config);
  let columns = sport.statColumns(parsed);
  if (hideEmptyColumns) columns = columns.filter((c) => playerStats.some((l) => (l.stats[c.key] ?? 0) !== 0));
  const byId = new Map(players.map((p) => [p.id, p]));
  const sortKey = columns[0]?.key;

  if (!playerStats.length) {
    return <p className={cn("rounded-xl border border-dashed px-4 py-8 text-center text-sm text-muted-foreground", className)}>No player statistics recorded for this match.</p>;
  }

  return (
    <div className={cn("grid gap-5", layout === "split" && "lg:grid-cols-2", className)}>
      {([1, 2] as const).map((side) => {
        const lines = playerStats
          .filter((l) => l.side === side)
          .sort((a, b) => (sortKey ? (b.stats[sortKey] ?? 0) - (a.stats[sortKey] ?? 0) : 0));
        const totals = Object.fromEntries(columns.map((c) => [c.key, lines.reduce((s, l) => s + (l.stats[c.key] ?? 0), 0)]));
        return (
          <div key={side} className="overflow-hidden rounded-xl border bg-card">
            <div className="flex items-center gap-2 border-b px-4 py-2.5">
              <span className={cn("size-2.5 rounded-full", side === 1 ? "bg-brand" : "bg-brand-2")} aria-hidden />
              <h3 className="font-display font-semibold">{entrantNames[side - 1]}</h3>
            </div>
            {lines.length === 0 ? (
              <p className="px-4 py-6 text-center text-sm text-muted-foreground">No player stats.</p>
            ) : (
              <Table className="text-[13px]">
                <THead>
                  <TR className="hover:bg-transparent">
                    <TH className="sticky left-0 z-10 bg-muted">Player</TH>
                    {columns.map((c) => (
                      <TH key={c.key} className="text-right" title={c.label}>
                        {c.abbr}
                      </TH>
                    ))}
                  </TR>
                </THead>
                <TBody>
                  {lines.map((l) => {
                    const p = byId.get(l.playerId);
                    const href = p ? playerHref?.(l.playerId) : undefined;
                    return (
                      <TR key={l.playerId}>
                        <TD className="sticky left-0 z-10 max-w-[11rem] truncate bg-card font-medium">
                          {p?.jersey && <span className="mr-1.5 inline-block w-6 font-score text-muted-foreground">#{p.jersey}</span>}
                          {href ? (
                            <Link href={href} className="hover:underline">
                              {p?.name}
                            </Link>
                          ) : (
                            (p?.name ?? "Player")
                          )}
                        </TD>
                        {columns.map((c) => (
                          <TD key={c.key} className={cn("text-right font-score text-sm", c.key === sortKey && "font-semibold")}>
                            {formatStat(l.stats[c.key] ?? 0)}
                          </TD>
                        ))}
                      </TR>
                    );
                  })}
                  <TR className="bg-muted/50 font-semibold hover:bg-muted/50">
                    <TD className="sticky left-0 z-10 bg-muted/90 text-xs uppercase tracking-wide">Totals</TD>
                    {columns.map((c) => (
                      <TD key={c.key} className="text-right font-score text-sm">
                        {formatStat(totals[c.key])}
                      </TD>
                    ))}
                  </TR>
                </TBody>
              </Table>
            )}
          </div>
        );
      })}
    </div>
  );
}
