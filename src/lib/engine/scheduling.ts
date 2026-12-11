import type {
  AutoScheduleOptions,
  AutoScheduleResult,
  Conflict,
  ConflictOptions,
  ConflictType,
  CourtAvailability,
  SchedMatch,
} from "./types";

const MINUTE = 60_000;
const DEFAULT_TZ_OFFSET = 480; // Asia/Manila

/** Local wall-clock (date + minutes from midnight) → ISO UTC string. */
export function localToIso(date: string, minutes: number, tzOffsetMinutes: number): string {
  const [y, mo, d] = date.split("-").map(Number);
  return new Date(Date.UTC(y, mo - 1, d, 0, minutes - tzOffsetMinutes)).toISOString();
}

/** ISO timestamp → local date "YYYY-MM-DD" and minutes from local midnight. */
export function isoToLocal(iso: string, tzOffsetMinutes: number): { date: string; minutes: number } {
  const shifted = new Date(Date.parse(iso) + tzOffsetMinutes * MINUTE);
  return {
    date: shifted.toISOString().slice(0, 10),
    minutes: shifted.getUTCHours() * 60 + shifted.getUTCMinutes(),
  };
}

interface Timed {
  match: SchedMatch;
  start: number; // epoch ms
  end: number;
}

function toTimed(matches: SchedMatch[]): Timed[] {
  const out: Timed[] = [];
  for (const match of matches) {
    if (!match.scheduledAt) continue;
    const start = Date.parse(match.scheduledAt);
    if (Number.isNaN(start)) continue;
    out.push({ match, start, end: start + match.durationMinutes * MINUTE });
  }
  return out;
}

function shared(a: string[], b: string[]): string[] {
  const set = new Set(b);
  return [...new Set(a)].filter((x) => set.has(x));
}

function name(m: SchedMatch): string {
  return m.label ?? m.id;
}

/**
 * Finds scheduling conflicts among scheduled matches (unscheduled ones are ignored).
 *
 * Two matches overlap when [start, start+duration) intersect.
 *  - overlapping: court_double_booked (same court), entrant_double_booked, official_double_booked,
 *    player_double_booked — the player conflict is suppressed when the two matches already
 *    share an entrant (it would only repeat the entrant conflict).
 *  - not overlapping but gap < minRestMinutes: insufficient_rest per shared entrant, and per
 *    shared player when the matches do not share an entrant (same suppression).
 *  - outside_hours (only when opts.courts is given and the match's court is listed there):
 *    local date not in court.dates, start before open, or end after close.
 * Each (type, subject, match pair) is reported once.
 */
export function detectConflicts(matches: SchedMatch[], opts: ConflictOptions): Conflict[] {
  const tz = opts.tzOffsetMinutes ?? DEFAULT_TZ_OFFSET;
  const timed = toTimed(matches)
    .map((t, index) => ({ t, index }))
    .sort((a, b) => a.t.start - b.t.start || a.index - b.index)
    .map((x) => x.t);
  const conflicts: Conflict[] = [];
  const seen = new Set<string>();
  const add = (type: ConflictType, matchIds: string[], subjectId: string, message: string) => {
    const k = `${type}|${subjectId}|${[...matchIds].sort().join("|")}`;
    if (seen.has(k)) return;
    seen.add(k);
    conflicts.push({ type, matchIds, subjectId, message });
  };

  for (let i = 0; i < timed.length; i++) {
    for (let j = i + 1; j < timed.length; j++) {
      const a = timed[i];
      const b = timed[j]; // b starts at or after a
      if (a.match.id === b.match.id) continue;
      const ids = [a.match.id, b.match.id];
      const pair = `${name(a.match)} and ${name(b.match)}`;
      const entrants = shared(a.match.entrantIds, b.match.entrantIds);
      const players = entrants.length > 0 ? [] : shared(a.match.playerIds, b.match.playerIds);
      if (b.start < a.end) {
        if (a.match.courtId !== null && a.match.courtId === b.match.courtId) {
          add("court_double_booked", ids, a.match.courtId, `Court ${a.match.courtId} is double-booked: ${pair} overlap`);
        }
        for (const e of entrants) {
          add("entrant_double_booked", ids, e, `Entrant ${e} is in two overlapping matches: ${pair}`);
        }
        for (const p of players) {
          add("player_double_booked", ids, p, `Player ${p} is in two overlapping matches: ${pair}`);
        }
        for (const o of shared(a.match.officialIds, b.match.officialIds)) {
          add("official_double_booked", ids, o, `Official ${o} is assigned to two overlapping matches: ${pair}`);
        }
      } else {
        const gap = (b.start - a.end) / MINUTE;
        if (gap < opts.minRestMinutes) {
          for (const e of entrants) {
            add("insufficient_rest", ids, e, `Entrant ${e} has only ${gap} min rest between ${pair} (minimum ${opts.minRestMinutes})`);
          }
          for (const p of players) {
            add("insufficient_rest", ids, p, `Player ${p} has only ${gap} min rest between ${pair} (minimum ${opts.minRestMinutes})`);
          }
        }
      }
    }
  }

  if (opts.courts) {
    const courts = new Map(opts.courts.map((c) => [c.id, c]));
    for (const t of timed) {
      if (t.match.courtId === null) continue;
      const court = courts.get(t.match.courtId);
      if (!court) continue;
      const local = isoToLocal(new Date(t.start).toISOString(), tz);
      const endMinutes = local.minutes + t.match.durationMinutes;
      let reason: string | null = null;
      if (!court.dates.includes(local.date)) reason = `court is not available on ${local.date}`;
      else if (local.minutes < court.openMinutes) reason = "starts before the court opens";
      else if (endMinutes > court.closeMinutes) reason = "ends after the court closes";
      if (reason) {
        add("outside_hours", [t.match.id], court.id, `${name(t.match)} on court ${court.id}: ${reason}`);
      }
    }
  }
  return conflicts;
}

interface Placed {
  start: number;
  end: number;
  courtId: string | null;
  entrants: Set<string>;
  players: Set<string>;
  officials: Set<string>;
}

function toPlaced(m: SchedMatch, start: number, courtId: string | null): Placed {
  return {
    start,
    end: start + m.durationMinutes * MINUTE,
    courtId,
    entrants: new Set(m.entrantIds),
    players: new Set(m.playerIds),
    officials: new Set(m.officialIds),
  };
}

function intersects(ids: string[], set: Set<string>): boolean {
  return ids.some((id) => set.has(id));
}

/**
 * Greedy scheduler. Matches are taken by `priority` ascending (missing priority last, ties by
 * input order). For each match the candidate slots are, per court and per available date,
 * start times from the court's opening in steps of (durationMinutes + gapMinutes), plus two
 * kinds of off-grid starts so that irregular bookings and rest periods do not waste a day:
 * right after every already-booked match on that court (+ gap), and the moment a shared
 * entrant/player of this match has finished resting. Candidates are tried by date, then time,
 * then court order; the first one that is free is taken:
 *  - the court is free, keeping `gapMinutes` before and after other matches on it;
 *  - no shared entrant or player within `minRestMinutes` (which also rules out overlaps);
 *  - no shared official in an overlapping match.
 * Matches without entrants (TBD bracket slots) are only bound by the court constraints
 * (plus officials if any are assigned). Already-scheduled `existing` matches are fixed.
 */
export function autoSchedule(
  toSchedule: SchedMatch[],
  existing: SchedMatch[],
  opts: AutoScheduleOptions,
): AutoScheduleResult {
  const tz = opts.tzOffsetMinutes ?? DEFAULT_TZ_OFFSET;
  const gap = opts.gapMinutes * MINUTE;
  const rest = opts.minRestMinutes * MINUTE;
  const movingIds = new Set(toSchedule.map((m) => m.id));
  const placed: Placed[] = toTimed(existing.filter((m) => !movingIds.has(m.id))).map((t) =>
    toPlaced(t.match, t.start, t.match.courtId),
  );

  const queue = toSchedule
    .map((match, index) => ({ match, index }))
    .sort((a, b) => {
      const pa = a.match.priority ?? Infinity;
      const pb = b.match.priority ?? Infinity;
      return pa < pb ? -1 : pa > pb ? 1 : a.index - b.index;
    })
    .map((x) => x.match);

  const fits = (m: SchedMatch, start: number, end: number, courtId: string): boolean => {
    for (const p of placed) {
      if (p.courtId === courtId && start < p.end + gap && p.start < end + gap) return false;
      const overlap = start < p.end && p.start < end;
      if (overlap && intersects(m.officialIds, p.officials)) return false;
      if (intersects(m.entrantIds, p.entrants) || intersects(m.playerIds, p.players)) {
        if (start < p.end + rest && p.start < end + rest) return false;
      }
    }
    return true;
  };

  const candidates = (m: SchedMatch): { start: number; court: CourtAvailability; courtIndex: number }[] => {
    const out: { start: number; court: CourtAvailability; courtIndex: number }[] = [];
    const step = m.durationMinutes + opts.gapMinutes;
    opts.courts.forEach((court, courtIndex) => {
      const lastStart = court.closeMinutes - m.durationMinutes;
      for (const date of new Set(court.dates)) {
        const minutes = new Set<number>();
        if (step > 0) for (let t = court.openMinutes; t <= lastStart; t += step) minutes.add(t);
        else if (court.openMinutes <= lastStart) minutes.add(court.openMinutes);
        for (const p of placed) {
          // Extra off-grid candidates: right after a booking on this court (+ gap), and the
          // moment a shared entrant/player has had its rest after an earlier match.
          const ends: number[] = [];
          if (p.courtId === court.id) ends.push(p.end + gap);
          if (intersects(m.entrantIds, p.entrants) || intersects(m.playerIds, p.players)) ends.push(p.end + rest);
          for (const end of ends) {
            const local = isoToLocal(new Date(end).toISOString(), tz);
            if (local.date === date && local.minutes >= court.openMinutes && local.minutes <= lastStart) {
              minutes.add(local.minutes);
            }
          }
        }
        for (const t of minutes) {
          out.push({ start: Date.parse(localToIso(date, t, tz)), court, courtIndex });
        }
      }
    });
    return out.sort((a, b) => a.start - b.start || a.courtIndex - b.courtIndex);
  };

  const assignments: AutoScheduleResult["assignments"] = [];
  const unscheduled: string[] = [];
  for (const m of queue) {
    const slot = candidates(m).find((c) => fits(m, c.start, c.start + m.durationMinutes * MINUTE, c.court.id));
    if (!slot) {
      unscheduled.push(m.id);
      continue;
    }
    placed.push(toPlaced(m, slot.start, slot.court.id));
    assignments.push({ matchId: m.id, scheduledAt: new Date(slot.start).toISOString(), courtId: slot.court.id });
  }
  return { assignments, unscheduled };
}
