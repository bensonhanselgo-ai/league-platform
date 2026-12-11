/** Test-only helpers for building event logs. Not imported by production code. */
import type { ScoringEvent, Side } from "./types";

let nextSeq = 1;

/** Build an event with an auto-incrementing seq/id. */
export function ev(type: string, side: Side | null = null, extra: Partial<ScoringEvent> = {}): ScoringEvent {
  const seq = nextSeq++;
  return {
    id: `e${seq}`,
    seq,
    side,
    playerId: null,
    type,
    value: null,
    period: null,
    clockSeconds: null,
    payload: {},
    voided: false,
    ...extra,
  };
}

/** `n` copies of the same event. */
export const times = (n: number, make: () => ScoringEvent): ScoringEvent[] => Array.from({ length: n }, make);

/** One event per character of `sides` ("1121" → sides 1,1,2,1). */
export const sequence = (type: string, sides: string): ScoringEvent[] =>
  [...sides].map((c) => ev(type, c === "1" ? 1 : 2));

/** Events taking a fresh segment to `a`-`b`, alternating while both still have points to add. */
export function raceTo(type: string, a: number, b: number): ScoringEvent[] {
  const events: ScoringEvent[] = [];
  const shared = Math.min(a, b);
  for (let i = 0; i < shared; i++) events.push(ev(type, 1), ev(type, 2));
  for (let i = shared; i < a; i++) events.push(ev(type, 1));
  for (let i = shared; i < b; i++) events.push(ev(type, 2));
  return events;
}
