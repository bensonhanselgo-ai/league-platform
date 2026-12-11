import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export const DEFAULT_TZ = "Asia/Manila";

export function formatDateTime(iso: string | null | undefined, tz = DEFAULT_TZ, opts?: Intl.DateTimeFormatOptions) {
  if (!iso) return "TBD";
  return new Intl.DateTimeFormat("en-PH", {
    timeZone: tz,
    weekday: "short",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    ...opts,
  }).format(new Date(iso));
}

export function formatDate(iso: string | null | undefined, tz = DEFAULT_TZ) {
  if (!iso) return "TBD";
  return new Intl.DateTimeFormat("en-PH", { timeZone: tz, month: "short", day: "numeric", year: "numeric" }).format(new Date(iso));
}

export function formatTime(iso: string | null | undefined, tz = DEFAULT_TZ) {
  if (!iso) return "TBD";
  return new Intl.DateTimeFormat("en-PH", { timeZone: tz, hour: "numeric", minute: "2-digit" }).format(new Date(iso));
}

/** "YYYY-MM-DD" of an instant in the given time zone. */
export function localDateKey(iso: string, tz = DEFAULT_TZ) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(iso));
}

/** Converts a datetime-local input value (in the league time zone) to an ISO string. */
export function localInputToIso(value: string, tzOffsetMinutes = 480) {
  const [d, t] = value.split("T");
  const [y, m, day] = d.split("-").map(Number);
  const [hh, mm] = (t ?? "00:00").split(":").map(Number);
  return new Date(Date.UTC(y, m - 1, day, hh, mm) - tzOffsetMinutes * 60_000).toISOString();
}

/** ISO → value for a datetime-local input in the league time zone. */
export function isoToLocalInput(iso: string | null | undefined, tzOffsetMinutes = 480) {
  if (!iso) return "";
  const d = new Date(new Date(iso).getTime() + tzOffsetMinutes * 60_000);
  return d.toISOString().slice(0, 16);
}

/** Offset (minutes east of UTC) of an IANA zone at a given instant. */
export function tzOffsetMinutes(tz = DEFAULT_TZ, at = new Date()) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit",
  }).formatToParts(at);
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value);
  const asUtc = Date.UTC(get("year"), get("month") - 1, get("day"), get("hour"), get("minute"));
  return Math.round((asUtc - Math.floor(at.getTime() / 60_000) * 60_000) / 60_000);
}

export function initials(name: string) {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((s) => s[0]?.toUpperCase()).join("");
}

export function slugify(s: string) {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
}

/** Readable text color (black/white) on a hex background. */
export function contrastText(hex: string) {
  const h = hex.replace("#", "");
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return lum > 0.4 ? "#0b0f19" : "#ffffff";
}

export type ActionResult<T = undefined> = { ok: true; data?: T; message?: string } | { ok: false; error: string; fieldErrors?: Record<string, string[]> };

/** Maps Postgres / Supabase errors to user-facing messages. */
export function friendlyError(err: { message?: string; code?: string } | null | undefined): string {
  if (!err) return "Something went wrong";
  const m = err.message ?? "Something went wrong";
  if (err.code === "23505") {
    if (m.includes("entrant_players_once_per_competition")) return "This player is already registered on another entry in this competition.";
    if (m.includes("player_contacts_unique_email")) return "A player with this email already exists in this league.";
    if (m.includes("players_unique_user")) return "This account already has a player profile in this league.";
    if (m.includes("entrants_team_once")) return "This team is already registered in this competition.";
    return "That record already exists.";
  }
  if (err.code === "42501" || m.includes("row-level security")) return m.includes("row-level security") ? "You don't have permission to do that." : m;
  return m;
}
