import Link from "next/link";
import type { StandingsTable as StandingsTableData } from "@/lib/data/competition";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { cn } from "@/lib/utils";
import { SET_UNIT } from "./format";

export type StandingsTableProps = {
  table: StandingsTableData;
  sportKey: string;
  highlightEntrantIds?: string[];
  compact?: boolean;
  /** Link entrant names, e.g. to a team page. Return undefined for no link. */
  hrefFor?: (entrantId: string) => string | undefined;
  /** Render the stage / group name above the table. */
  showTitle?: boolean;
  /** Compact mode: only show the first N rows. */
  limit?: number;
  className?: string;
};

function FormPill({ r }: { r: "W" | "L" | "D" }) {
  return (
    <span
      className={cn(
        "inline-flex size-5 items-center justify-center rounded text-[10px] font-bold",
        r === "W" && "bg-success/15 text-[oklch(0.42_0.12_150)]",
        r === "L" && "bg-destructive/12 text-destructive",
        r === "D" && "bg-muted text-muted-foreground",
      )}
      title={r === "W" ? "Win" : r === "L" ? "Loss" : "Draw"}
    >
      {r}
    </span>
  );
}

const signed = (n: number) => (n > 0 ? `+${n}` : String(n));

/** Sport-aware standings table computed from official results (see buildStandings). */
export function StandingsTable({ table, sportKey, highlightEntrantIds, compact, hrefFor, showTitle, limit, className }: StandingsTableProps) {
  const setUnit = SET_UNIT[sportKey];
  const showDraws = sportKey === "basketball" || sportKey === "custom" || table.rows.some((r) => r.draws > 0);
  const hasSecondary = !!setUnit || table.rows.some((r) => r.secondaryFor > 0 || r.secondaryAgainst > 0);
  const anyForfeits = table.rows.some((r) => r.forfeits > 0);
  const rows = limit ? table.rows.slice(0, limit) : table.rows;
  const title = table.groupLabel ? (table.stageName.toLowerCase().includes("group") ? `${table.stageName} · ${table.groupLabel}` : `Group ${table.groupLabel}`) : table.stageName;

  return (
    <div className={cn("overflow-hidden rounded-xl border bg-card", className)}>
      {showTitle && (
        <div className="flex items-center justify-between border-b px-4 py-2.5">
          <h3 className="font-display text-base font-semibold">{title}</h3>
          {table.groupLabel && <span className="text-xs text-muted-foreground">{table.stageName}</span>}
        </div>
      )}
      {rows.length === 0 ? (
        <p className="px-4 py-6 text-center text-sm text-muted-foreground">No entrants yet.</p>
      ) : (
        <Table className={compact ? "text-[13px]" : undefined}>
          <THead>
            <TR className="hover:bg-transparent">
              <TH className="w-10 text-center">#</TH>
              <TH>{compact ? "Team" : "Entrant"}</TH>
              <TH className="text-center" title="Played">P</TH>
              <TH className="text-center" title="Wins">W</TH>
              <TH className="text-center" title="Losses">L</TH>
              {showDraws && !compact && <TH className="text-center" title="Draws">D</TH>}
              {!compact && setUnit && <TH className="text-center" title={`${setUnit} won–lost`}>{setUnit}</TH>}
              {!compact && !setUnit && (
                <>
                  <TH className="text-center" title="Scored">For</TH>
                  <TH className="text-center" title="Conceded">Agst</TH>
                </>
              )}
              {!compact && <TH className="text-center" title={setUnit ? `${setUnit} difference` : "Score difference"}>+/-</TH>}
              {!compact && hasSecondary && <TH className="text-center" title="Point difference">Pts +/-</TH>}
              {!compact && anyForfeits && <TH className="text-center" title="Forfeits">FF</TH>}
              <TH className="text-center text-foreground" title="League points">Pts</TH>
              {!compact && <TH className="hidden sm:table-cell">Form</TH>}
            </TR>
          </THead>
          <TBody>
            {rows.map((r) => {
              const highlighted = highlightEntrantIds?.includes(r.entrantId);
              const href = hrefFor?.(r.entrantId);
              return (
                <TR key={r.entrantId} className={cn(highlighted && "bg-brand/8 hover:bg-brand/12")}>
                  <TD className={cn("text-center font-score text-base font-semibold", compact && "py-2")}>
                    <span className={cn("inline-flex size-6 items-center justify-center rounded-full", r.rank === 1 && r.played > 0 && "bg-brand text-brand-fg")}>{r.rank}</span>
                  </TD>
                  <TD className={cn("max-w-[14rem] truncate font-medium", compact && "max-w-[10rem] py-2")}>
                    {href ? <Link href={href} className="hover:underline">{r.name}</Link> : r.name}
                    {highlighted && <span className="ml-2 inline-block size-1.5 rounded-full bg-brand align-middle" aria-label="highlighted" />}
                  </TD>
                  <TD className={cn("text-center", compact && "py-2")}>{r.played}</TD>
                  <TD className={cn("text-center", compact && "py-2")}>{r.wins}</TD>
                  <TD className={cn("text-center", compact && "py-2")}>{r.losses}</TD>
                  {showDraws && !compact && <TD className="text-center">{r.draws}</TD>}
                  {!compact && setUnit && <TD className="text-center">{r.scoreFor}–{r.scoreAgainst}</TD>}
                  {!compact && !setUnit && (
                    <>
                      <TD className="text-center">{r.scoreFor}</TD>
                      <TD className="text-center">{r.scoreAgainst}</TD>
                    </>
                  )}
                  {!compact && <TD className={cn("text-center", r.scoreDiff > 0 && "text-[oklch(0.42_0.12_150)]", r.scoreDiff < 0 && "text-destructive")}>{signed(r.scoreDiff)}</TD>}
                  {!compact && hasSecondary && <TD className="text-center text-muted-foreground">{signed(r.secondaryDiff)}</TD>}
                  {!compact && anyForfeits && <TD className="text-center">{r.forfeits}</TD>}
                  <TD className={cn("text-center font-score text-base font-bold", compact && "py-2")}>{r.leaguePoints}</TD>
                  {!compact && (
                    <TD className="hidden sm:table-cell">
                      <div className="flex gap-0.5">{r.form.length ? r.form.map((f, i) => <FormPill key={i} r={f} />) : <span className="text-muted-foreground">—</span>}</div>
                    </TD>
                  )}
                </TR>
              );
            })}
          </TBody>
        </Table>
      )}
    </div>
  );
}
