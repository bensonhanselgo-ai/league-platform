import type { StandingsTable as StandingsTableData } from "@/lib/data/competition";
import { StandingsTable } from "@/components/competition/standings-table";

/** Compact standings for personal views (shared portal table), highlighting the viewer's entrants. */
export function StandingsSnapshot({ table, sportKey, highlightEntrantIds }: { table: StandingsTableData; sportKey: string; highlightEntrantIds?: string[] }) {
  return <StandingsTable table={table} sportKey={sportKey} highlightEntrantIds={highlightEntrantIds} compact />;
}
