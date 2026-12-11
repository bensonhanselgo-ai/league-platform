import Link from "next/link";
import { Trophy } from "lucide-react";
import type { MatchRow } from "@/lib/data/competition";
import { cn } from "@/lib/utils";
import { displayScore } from "./format";

type BracketMatch = Pick<
  MatchRow,
  "id" | "bracket" | "round" | "match_number" | "key" | "label" | "status" | "entrant1_id" | "entrant2_id" | "winner_entrant_id" | "score1" | "score2" | "winner_to_match_id" | "if_necessary"
> & { live_state?: MatchRow["live_state"]; forfeit_entrant_id?: string | null };

export type BracketEntrant = { id: string; name: string; seed: number | null };

export type BracketProps = {
  matches: BracketMatch[];
  entrants: BracketEntrant[];
  kind: "single_elimination" | "double_elimination";
  /** Link for a match card. Defaults to the public match center. Return undefined for no link. */
  hrefFor?: (matchId: string) => string | undefined;
  /** Entrants to emphasise along their path (e.g. "my team"). */
  highlightEntrantIds?: string[];
  className?: string;
};

const W = 212; // card width
const ROW = 28;
const H = ROW * 2 + 2; // card height (2 rows + border)
const SLOT = H + 22; // vertical space per first-round match
const GAP = 44; // horizontal gap between rounds
const HEAD = 30; // round label row

type Placed = { m: BracketMatch; x: number; y: number };

function Card({ m, names, seeds, href, highlight }: { m: BracketMatch; names: Map<string, string>; seeds: Map<string, number | null>; href?: string; highlight?: string[] }) {
  const isBye = m.status === "bye";
  const cancelled = m.status === "cancelled";
  const live = m.status === "in_progress";
  const score = displayScore({ status: m.status, score1: m.score1, score2: m.score2, live_state: m.live_state });
  const decided = !!m.winner_entrant_id;

  const row = (slot: 1 | 2) => {
    const id = slot === 1 ? m.entrant1_id : m.entrant2_id;
    const won = decided && m.winner_entrant_id === id;
    const lost = decided && !won;
    const seed = id ? seeds.get(id) : null;
    const name = id ? (names.get(id) ?? "—") : isBye ? "Bye" : "TBD";
    const hl = !!id && highlight?.includes(id);
    return (
      <div className={cn("flex h-7 items-center gap-2 px-2", slot === 1 && "border-b", won && "bg-brand/8")}>
        <span className={cn("h-4 w-0.5 rounded-full", won ? "bg-brand" : "bg-transparent")} aria-hidden />
        <span className="w-4 shrink-0 text-right font-score text-[11px] text-muted-foreground">{seed ?? ""}</span>
        <span className={cn("min-w-0 flex-1 truncate text-[13px]", won ? "font-semibold" : "font-medium", lost && "text-muted-foreground", !id && "italic text-muted-foreground", hl && "text-brand")}>
          {name}
        </span>
        <span className={cn("font-score text-base font-bold tabular-nums", lost && "font-medium text-muted-foreground")}>
          {score && !isBye ? score[slot - 1] : ""}
        </span>
      </div>
    );
  };

  const inner = (
    <div
      className={cn(
        "relative h-full overflow-hidden rounded-lg border bg-card shadow-[0_1px_2px_rgba(15,23,42,0.05)]",
        isBye && "border-dashed bg-muted/30 shadow-none",
        cancelled && "opacity-50",
        live && "border-live/50 ring-1 ring-live/25",
        href && "transition-shadow group-hover:shadow-md group-hover:border-foreground/25",
      )}
    >
      {row(1)}
      {row(2)}
      {live && <span className="absolute right-1 top-1 size-1.5 animate-pulse rounded-full bg-live" aria-label="Live" />}
    </div>
  );
  return href && !isBye ? (
    <Link href={href} className="group block h-full" aria-label={`${m.label || "Match"}: ${m.entrant1_id ? names.get(m.entrant1_id) : "TBD"} vs ${m.entrant2_id ? names.get(m.entrant2_id) : "TBD"}`}>
      {inner}
    </Link>
  ) : (
    inner
  );
}

function Section({
  title,
  matches,
  extra,
  names,
  seeds,
  hrefFor,
  highlight,
}: {
  title?: string;
  matches: BracketMatch[];
  extra?: { m: BracketMatch; label: string } | null;
  names: Map<string, string>;
  seeds: Map<string, number | null>;
  hrefFor: (id: string) => string | undefined;
  highlight?: string[];
}) {
  if (!matches.length) return null;
  const rounds = [...new Set(matches.map((m) => m.round))].sort((a, b) => a - b);
  const counts = new Map(rounds.map((r) => [r, Math.max(...matches.filter((m) => m.round === r).map((m) => m.match_number))]));
  const maxCount = Math.max(...counts.values());
  const bodyHeight = maxCount * SLOT;
  const placed = new Map<string, Placed>();
  for (const m of matches) {
    const col = rounds.indexOf(m.round);
    const cnt = counts.get(m.round)!;
    placed.set(m.id, { m, x: col * (W + GAP), y: HEAD + (bodyHeight * (m.match_number - 0.5)) / cnt });
  }
  const extraY = extra ? HEAD + bodyHeight + 34 + H / 2 : 0;
  if (extra) placed.set(extra.m.id, { m: extra.m, x: (rounds.length - 1) * (W + GAP), y: extraY });
  const width = rounds.length * W + (rounds.length - 1) * GAP;
  const height = (extra ? extraY + H / 2 : HEAD + bodyHeight) + 4;

  const roundLabel = (r: number) => {
    const first = matches.find((m) => m.round === r && m.label);
    return (first?.label ?? `Round ${r}`).replace(/\s+—\s+.*$/, "");
  };

  const paths: { d: string; done: boolean; dashed: boolean }[] = [];
  for (const p of placed.values()) {
    const to = p.m.winner_to_match_id ? placed.get(p.m.winner_to_match_id) : undefined;
    if (!to || p.m.id === extra?.m.id || to.m.id === extra?.m.id) continue;
    const x1 = p.x + W;
    const x2 = to.x;
    const xm = x1 + (x2 - x1) / 2;
    paths.push({ d: `M${x1} ${p.y} H${xm} V${to.y} H${x2}`, done: !!p.m.winner_entrant_id, dashed: p.m.status === "bye" || to.m.status === "cancelled" });
  }

  return (
    <section className="min-w-0">
      {title && <h3 className="mb-2 text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">{title}</h3>}
      <div className="overflow-x-auto pb-3 [scrollbar-width:thin]">
        <div className="relative" style={{ width, height }}>
          {rounds.map((r, i) => (
            <div key={r} className="absolute top-0 truncate text-center text-[11px] font-semibold uppercase tracking-wider text-muted-foreground" style={{ left: i * (W + GAP), width: W, height: HEAD }}>
              {roundLabel(r)}
            </div>
          ))}
          <svg className="pointer-events-none absolute inset-0" width={width} height={height} aria-hidden>
            {paths.map((p, i) => (
              <path
                key={i}
                d={p.d}
                fill="none"
                strokeWidth={p.done ? 2 : 1.5}
                strokeDasharray={p.dashed ? "4 4" : undefined}
                className={p.done ? "stroke-brand/70" : "stroke-border"}
                style={p.done ? undefined : { stroke: "oklch(0.84 0.006 85)" }}
              />
            ))}
          </svg>
          {extra && (
            <div className="absolute text-[11px] font-semibold uppercase tracking-wider text-muted-foreground" style={{ left: (rounds.length - 1) * (W + GAP), top: extraY - H / 2 - 22, width: W }}>
              {extra.label}
            </div>
          )}
          {[...placed.values()].map((p) => (
            <div key={p.m.id} className="absolute" style={{ left: p.x, top: p.y - H / 2, width: W, height: H }}>
              <Card m={p.m} names={names} seeds={seeds} href={hrefFor(p.m.id)} highlight={highlight} />
              {p.m.if_necessary && (
                <span className="absolute -bottom-4 left-0 text-[10px] text-muted-foreground">{p.m.status === "cancelled" ? "Not needed" : "If necessary"}</span>
              )}
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

/**
 * Visual elimination bracket (pure CSS/SVG). Single elimination renders the main bracket plus the
 * third-place match; double elimination renders Winners, Losers and Grand Final sections.
 */
export function Bracket({ matches, entrants, kind, hrefFor, highlightEntrantIds, className }: BracketProps) {
  const names = new Map(entrants.map((e) => [e.id, e.name]));
  const seeds = new Map(entrants.map((e) => [e.id, e.seed]));
  const link = hrefFor ?? ((id: string) => `/matches/${id}`);
  const elim = matches.filter((m) => ["main", "winners", "losers", "final"].includes(m.bracket));
  if (!elim.length) {
    return <p className={cn("rounded-xl border border-dashed px-4 py-8 text-center text-sm text-muted-foreground", className)}>The bracket will appear once fixtures are generated.</p>;
  }

  let champion: string | null = null;
  if (kind === "single_elimination") {
    const main = elim.filter((m) => m.bracket === "main");
    const third = main.find((m) => m.key === "3P") ?? null;
    const rest = main.filter((m) => m.key !== "3P");
    const lastRound = Math.max(...rest.map((m) => m.round));
    champion = rest.find((m) => m.round === lastRound)?.winner_entrant_id ?? null;
    return (
      <div className={cn("grid gap-4", className)}>
        {champion && <ChampionBanner name={names.get(champion) ?? "—"} />}
        <Section matches={rest} extra={third ? { m: third, label: "Third place" } : null} names={names} seeds={seeds} hrefFor={link} highlight={highlightEntrantIds} />
      </div>
    );
  }

  const winners = elim.filter((m) => m.bracket === "winners");
  const losers = elim.filter((m) => m.bracket === "losers");
  const finals = elim.filter((m) => m.bracket === "final");
  const gf1 = finals.find((m) => m.key === "GF-1") ?? finals.find((m) => m.round === 1);
  const gf2 = finals.find((m) => m.key === "GF-2");
  if (gf2 && gf2.status !== "cancelled" && gf2.winner_entrant_id) champion = gf2.winner_entrant_id;
  else if (gf1?.winner_entrant_id && (!gf2 || gf2.status === "cancelled")) champion = gf1.winner_entrant_id;

  return (
    <div className={cn("grid gap-6", className)}>
      {champion && <ChampionBanner name={names.get(champion) ?? "—"} />}
      <Section title="Winners bracket" matches={winners} names={names} seeds={seeds} hrefFor={link} highlight={highlightEntrantIds} />
      <Section title="Losers bracket" matches={losers} names={names} seeds={seeds} hrefFor={link} highlight={highlightEntrantIds} />
      <Section title="Grand final" matches={finals} names={names} seeds={seeds} hrefFor={link} highlight={highlightEntrantIds} />
    </div>
  );
}

function ChampionBanner({ name }: { name: string }) {
  return (
    <div className="flex items-center gap-3 rounded-xl border border-brand/30 bg-brand/8 px-4 py-3">
      <span className="flex size-9 items-center justify-center rounded-full bg-brand text-brand-fg">
        <Trophy className="size-4" />
      </span>
      <div>
        <div className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">Champion</div>
        <div className="font-display text-lg font-semibold leading-tight">{name}</div>
      </div>
    </div>
  );
}
