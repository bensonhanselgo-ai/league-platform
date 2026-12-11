"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { friendlyError } from "@/lib/utils";
import {
  addEvent,
  correctResult,
  finalizeMatch,
  loadScoringContext,
  recordForfeit,
  voidEvent,
} from "@/lib/services/scoring";
import { getSportModule } from "@/lib/sports";
import type { ConsoleSnapshot, EventDraft, LockResult, ScoreActionResult } from "@/components/scoring/types";
import { isVersionConflict, rejectedPlayerFromError } from "@/components/scoring/helpers";
import { loadSnapshot, snapshotFromContext } from "./snapshot";

const matchIdSchema = z.uuid();
const versionSchema = z.number().int().min(0);
const reasonSchema = z.string().trim().min(3, "Give a short reason").max(500);
const sideSchema = z.union([z.literal(1), z.literal(2)]);

const eventSchema = z.object({
  type: z.string().min(1).max(40),
  side: sideSchema.nullable(),
  playerId: z.uuid().nullable(),
  value: z.number().nullable().optional(),
  clockSeconds: z.number().int().min(0).max(24 * 3600).nullable().optional(),
  payload: z.record(z.string(), z.unknown()).optional(),
});

/** Event types the "end" action may record, per sport. */
const END_TYPES = ["period_end", "game_end", "match_end", "segment_end", "period_start"] as const;

function paths(matchId: string) {
  revalidatePath(`/score/${matchId}`);
  revalidatePath(`/matches/${matchId}`);
}

async function snapshotOrError(matchId: string): Promise<ConsoleSnapshot | undefined> {
  const supabase = await createClient();
  return (await loadSnapshot(supabase, matchId)) ?? undefined;
}

/** Shared failure path: on a version conflict, hand back the fresh state so the client can recover. */
async function fail(matchId: string, error: string, playerId?: string | null): Promise<ScoreActionResult> {
  const conflict = isVersionConflict(error);
  const data = await snapshotOrError(matchId);
  return {
    ok: false,
    error: conflict ? "Updated by someone else — refreshed" : friendlyError({ message: error }),
    conflict,
    rejectedPlayerId: rejectedPlayerFromError(error) ? (playerId ?? null) : undefined,
    data,
  };
}

async function success(matchId: string, message?: string): Promise<ScoreActionResult> {
  const supabase = await createClient();
  const ctx = await loadScoringContext(supabase, matchId);
  if (!ctx) return { ok: false, error: "Match not found" };
  paths(matchId);
  return { ok: true, data: snapshotFromContext(ctx), message };
}

function invalid(err: z.ZodError): ScoreActionResult {
  return { ok: false, error: err.issues[0]?.message ?? "Invalid input" };
}

/** Current snapshot (used after realtime notifications and for manual refresh). */
export async function refreshSnapshot(matchId: string): Promise<ScoreActionResult> {
  if (!matchIdSchema.safeParse(matchId).success) return { ok: false, error: "Invalid match" };
  const data = await snapshotOrError(matchId);
  return data ? { ok: true, data } : { ok: false, error: "Match not found" };
}

/** Records a scoring event with optimistic concurrency. */
export async function addEventAction(matchId: string, version: number, draft: EventDraft): Promise<ScoreActionResult> {
  const parsed = z.object({ matchId: matchIdSchema, version: versionSchema, draft: eventSchema }).safeParse({ matchId, version, draft });
  if (!parsed.success) return invalid(parsed.error);
  const ev = parsed.data.draft;
  const payload = { ...(ev.payload ?? {}) };
  // Clock events are stamped with the server's time so every device counts down from the same instant.
  if (ev.type === "clock") payload.at = new Date().toISOString();
  const supabase = await createClient();
  const res = await addEvent(supabase, matchId, version, {
    type: ev.type,
    side: ev.side,
    playerId: ev.playerId,
    value: ev.value ?? null,
    clockSeconds: ev.clockSeconds ?? null,
    payload,
  });
  if (!res.ok) {
    const inId = typeof payload.inPlayerId === "string" ? payload.inPlayerId : null;
    return fail(matchId, res.error, ev.playerId ?? inId);
  }
  return success(matchId);
}

/** Period / game / match end (and period start), validated against the sport's vocabulary. */
export async function endAction(matchId: string, version: number, type: (typeof END_TYPES)[number]): Promise<ScoreActionResult> {
  if (!z.enum(END_TYPES).safeParse(type).success) return { ok: false, error: "Unknown action" };
  const supabase = await createClient();
  const ctx = await loadScoringContext(supabase, matchId);
  if (!ctx) return { ok: false, error: "Match not found" };
  const known = getSportModule(ctx.sportKey).eventTypes(ctx.config).some((d) => d.type === type);
  if (!known) return { ok: false, error: "This sport does not use that action" };
  return addEventAction(matchId, version, { type, side: null, playerId: null });
}

/** Undo = void the most recent active event. */
export async function undoAction(matchId: string, version: number): Promise<ScoreActionResult> {
  const parsed = z.object({ matchId: matchIdSchema, version: versionSchema }).safeParse({ matchId, version });
  if (!parsed.success) return invalid(parsed.error);
  const supabase = await createClient();
  const res = await voidEvent(supabase, matchId, version, "last", "Undo");
  if (!res.ok) return fail(matchId, res.error);
  return success(matchId, "Undone");
}

/** Void a specific event from the timeline, with a reason. */
export async function voidEventAction(matchId: string, version: number, eventId: string, reason: string): Promise<ScoreActionResult> {
  const parsed = z
    .object({ matchId: matchIdSchema, version: versionSchema, eventId: z.uuid(), reason: reasonSchema })
    .safeParse({ matchId, version, eventId, reason });
  if (!parsed.success) return invalid(parsed.error);
  const supabase = await createClient();
  const res = await voidEvent(supabase, matchId, version, eventId, parsed.data.reason);
  if (!res.ok) return fail(matchId, res.error);
  return success(matchId, "Event voided");
}

/**
 * Reopen a match awaiting confirmation. The match state is derived from the event log, so the
 * event that completed it is voided: the explicit end event (game_end / match_end) or, for
 * sports that complete on the deciding point, that point. Only when the status and the log
 * disagree (status "completed" but the log is not complete) is the reopen_match RPC used.
 */
export async function reopenAction(matchId: string, version: number): Promise<ScoreActionResult> {
  const parsed = z.object({ matchId: matchIdSchema, version: versionSchema }).safeParse({ matchId, version });
  if (!parsed.success) return invalid(parsed.error);
  const supabase = await createClient();
  const ctx = await loadScoringContext(supabase, matchId);
  if (!ctx) return { ok: false, error: "Match not found" };
  if (ctx.match.version !== version) return fail(matchId, "The match was updated by someone else.");
  const last = ctx.events.filter((e) => !e.voided).at(-1);
  if (ctx.state.status === "complete" && last) {
    const res = await voidEvent(supabase, matchId, version, last.id, "Reopened");
    if (!res.ok) return fail(matchId, res.error);
    const ended = last.type === "game_end" || last.type === "match_end";
    return success(matchId, ended ? "Match reopened" : "Match reopened — the deciding point was removed");
  }
  const { error } = await supabase.rpc("reopen_match", { p_match: matchId });
  if (error) return fail(matchId, error.message);
  return success(matchId, "Match reopened");
}

/** Confirm the official result (derived from the event log by the service). */
export async function finalizeAction(matchId: string, version: number): Promise<ScoreActionResult> {
  const parsed = z.object({ matchId: matchIdSchema, version: versionSchema }).safeParse({ matchId, version });
  if (!parsed.success) return invalid(parsed.error);
  const supabase = await createClient();
  const res = await finalizeMatch(supabase, matchId, version);
  if (!res.ok) return fail(matchId, res.error);
  revalidatePath("/score");
  return success(matchId, "Official result confirmed");
}

/** Staff only (enforced by the RPC): award the match against the forfeiting side. */
export async function forfeitAction(matchId: string, version: number, forfeitSide: 1 | 2, reason: string): Promise<ScoreActionResult> {
  const parsed = z
    .object({ matchId: matchIdSchema, version: versionSchema, forfeitSide: sideSchema, reason: reasonSchema })
    .safeParse({ matchId, version, forfeitSide, reason });
  if (!parsed.success) return invalid(parsed.error);
  const supabase = await createClient();
  const { data: m } = await supabase.from("matches").select("version").eq("id", matchId).maybeSingle();
  if (!m) return { ok: false, error: "Match not found" };
  if (m.version !== version) return fail(matchId, "The match was updated by someone else.");
  const res = await recordForfeit(supabase, matchId, parsed.data.forfeitSide, parsed.data.reason);
  if (!res.ok) return fail(matchId, res.error);
  revalidatePath("/score");
  return success(matchId, "Forfeit recorded");
}

const correctionSchema = z.object({
  score1: z.number().int().min(0).max(100000),
  score2: z.number().int().min(0).max(100000),
  points1: z.number().int().min(0).max(100000).nullable(),
  points2: z.number().int().min(0).max(100000).nullable(),
  reason: reasonSchema,
});

/** Staff only (enforced by the RPC): official correction of a finalized / forfeited result. */
export async function correctResultAction(
  matchId: string,
  version: number,
  input: z.input<typeof correctionSchema>,
): Promise<ScoreActionResult> {
  const parsed = z
    .object({ matchId: matchIdSchema, version: versionSchema, input: correctionSchema })
    .safeParse({ matchId, version, input });
  if (!parsed.success) return invalid(parsed.error);
  const supabase = await createClient();
  const { data: m } = await supabase.from("matches").select("version").eq("id", matchId).maybeSingle();
  if (!m) return { ok: false, error: "Match not found" };
  if (m.version !== version) return fail(matchId, "The match was updated by someone else.");
  const res = await correctResult(supabase, matchId, parsed.data.input);
  if (!res.ok) return fail(matchId, res.error);
  revalidatePath("/score");
  return success(matchId, "Result corrected");
}

/** Claim (or, for staff with force, take over) the scoring lock. */
export async function claimLockAction(matchId: string, force = false): Promise<LockResult> {
  if (!matchIdSchema.safeParse(matchId).success) return { ok: false, error: "Invalid match" };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("claim_scoring_lock", { p_match: matchId, p_force: force });
  const snapshot = await snapshotOrError(matchId);
  if (error) return { ok: false, error: friendlyError(error), data: snapshot };
  const res = (data ?? {}) as { ok?: boolean; holder?: string | null; expires_at?: string | null };
  if (!res.ok) {
    return {
      ok: false,
      error: `${res.holder || "Another scorekeeper"} is scoring this match`,
      holder: res.holder ?? null,
      expiresAt: res.expires_at ?? null,
      data: snapshot,
    };
  }
  if (!snapshot) return { ok: false, error: "Match not found" };
  return { ok: true, data: snapshot };
}

export async function releaseLockAction(matchId: string): Promise<{ ok: boolean; error?: string }> {
  if (!matchIdSchema.safeParse(matchId).success) return { ok: false, error: "Invalid match" };
  const supabase = await createClient();
  const { error } = await supabase.rpc("release_scoring_lock", { p_match: matchId });
  if (error) return { ok: false, error: friendlyError(error) };
  revalidatePath("/score");
  return { ok: true };
}
