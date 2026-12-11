"use client";
import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ArrowLeft, Check, Flag, Loader2, Lock, MoreVertical, RefreshCw, Undo2, Wifi } from "lucide-react";
import type { ScoringEvent } from "@/lib/sports";
import { createClient } from "@/lib/supabase/client";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Alert } from "@/components/ui/misc";
import { BrandStyle } from "@/components/shell/brand-style";
import { cn, formatTime } from "@/lib/utils";
import {
  addEventAction,
  claimLockAction,
  correctResultAction,
  finalizeAction,
  forfeitAction,
  refreshSnapshot,
  releaseLockAction,
  reopenAction,
  undoAction,
  voidEventAction,
} from "@/app/score/[matchId]/actions";
import { ActionQueue, consolePhase, isLockError, optimisticState, PHASE_LABELS, validateDraft, type ConsolePhase, type DescribeContext } from "./helpers";
import { BasketballControls, BasketballScoreboard } from "./basketball-panel";
import { VolleyballControls, VolleyballScoreboard } from "./volleyball-panel";
import { RacketControls, RacketScoreboard } from "./racket-panel";
import { CustomControls, CustomScoreboard } from "./custom-panel";
import { EventTimeline } from "./event-timeline";
import { AwaitingConfirmation, FinalResult } from "./finalize-panel";
import { ConfirmDialog, CorrectionDialog, ForfeitDialog, ReasonDialog } from "./dialogs";
import type { ConfirmOptions, ConsoleMatch, ConsolePermissions, ConsoleSnapshot, EventDraft, LockResult, PanelProps, ScoreActionResult } from "./types";

type SportUi = { Scoreboard: React.ComponentType<PanelProps>; Controls: React.ComponentType<PanelProps> };
const SPORT_UI: Record<string, SportUi> = {
  basketball: { Scoreboard: BasketballScoreboard, Controls: BasketballControls },
  volleyball: { Scoreboard: VolleyballScoreboard, Controls: VolleyballControls },
  badminton: { Scoreboard: RacketScoreboard, Controls: RacketControls },
  pickleball: { Scoreboard: RacketScoreboard, Controls: RacketControls },
  custom: { Scoreboard: CustomScoreboard, Controls: CustomControls },
};

type LockUi =
  | { kind: "none" }
  | { kind: "checking" }
  | { kind: "mine" }
  | { kind: "other"; holder: string | null; expiresAt: string | null };

const SCORABLE: ConsolePhase[] = ["not_started", "live", "awaiting"];
const HEARTBEAT_MS = 4 * 60_000;

const PHASE_BADGE: Record<ConsolePhase, "live" | "warning" | "success" | "secondary"> = {
  not_started: "secondary",
  live: "live",
  awaiting: "warning",
  final: "success",
  forfeit: "success",
  closed: "secondary",
};

type MatchRowUpdate = { version: number; status: string; scoring_lock_user_id: string | null; scoring_lock_expires_at: string | null };

export function ScoringConsole({ match, permissions, initial }: { match: ConsoleMatch; permissions: ConsolePermissions; initial: ConsoleSnapshot }) {
  const router = useRouter();
  const [snapshot, setSnapshot] = React.useState(initial);
  const [skewMs, setSkewMs] = React.useState(0);
  const [drafts, setDrafts] = React.useState<{ key: number; draft: EventDraft }[]>([]);
  const [busy, setBusy] = React.useState(0);
  const [rejected, setRejected] = React.useState<ReadonlySet<string>>(() => new Set());
  const initialPhase = consolePhase(initial.status, initial.state);
  const [lock, setLock] = React.useState<LockUi>(() =>
    permissions.canScore && SCORABLE.includes(initialPhase) ? { kind: "checking" } : { kind: "none" },
  );
  const [confirmOpts, setConfirmOpts] = React.useState<ConfirmOptions | null>(null);
  const [voidTarget, setVoidTarget] = React.useState<ScoringEvent | null>(null);
  const [forfeitOpen, setForfeitOpen] = React.useState(false);
  const [correctOpen, setCorrectOpen] = React.useState(false);
  const [online, setOnline] = React.useState(true);

  const versionRef = React.useRef(initial.version);
  const queueRef = React.useRef<ActionQueue | null>(null);
  const draftKey = React.useRef(0);
  const queue = () => (queueRef.current ??= new ActionQueue());

  const ui = SPORT_UI[match.sportKey] ?? SPORT_UI.custom;
  const displayState = React.useMemo(
    () => optimisticState(match.sportKey, match.config, snapshot.events, drafts.map((d) => d.draft)),
    [match.sportKey, match.config, snapshot.events, drafts],
  );
  const phase = consolePhase(snapshot.status, displayState);
  const canEdit = permissions.canScore && lock.kind === "mine" && SCORABLE.includes(phase);
  const controlsDisabled = !canEdit || phase === "awaiting";

  const applySnapshot = React.useCallback((s: ConsoleSnapshot, force = false) => {
    if (!force && s.version < versionRef.current) return;
    versionRef.current = s.version;
    setSnapshot(s);
    setSkewMs(s.serverNow - Date.now());
    const p = consolePhase(s.status, s.state);
    if (!SCORABLE.includes(p)) setLock({ kind: "none" });
  }, []);

  // ---- scoring lock -----------------------------------------------------------------------
  const handleLock = React.useCallback(
    (res: LockResult, announce: boolean) => {
      if (res.data) applySnapshot(res.data, true);
      if (res.ok) {
        setLock({ kind: "mine" });
        if (announce) toast.success("You're scoring this match");
      } else if (res.holder !== undefined || res.expiresAt !== undefined) {
        setLock({ kind: "other", holder: res.holder ?? null, expiresAt: res.expiresAt ?? null });
      } else {
        setLock({ kind: "none" });
        toast.error(res.error);
      }
    },
    [applySnapshot],
  );

  const claim = React.useCallback(
    async (force: boolean) => {
      const res = await claimLockAction(match.id, force);
      handleLock(res, force);
    },
    [match.id, handleLock],
  );

  React.useEffect(() => {
    if (!permissions.canScore || !SCORABLE.includes(initialPhase)) return;
    let cancelled = false;
    claimLockAction(match.id, false).then((res) => {
      if (!cancelled) handleLock(res, false);
    });
    return () => {
      cancelled = true;
    };
  }, [match.id, permissions.canScore, initialPhase, handleLock]);

  // Keep the lock alive while the console is open (locks expire after 15 idle minutes).
  React.useEffect(() => {
    if (lock.kind !== "mine") return;
    const t = setInterval(() => {
      if (queue().size === 0) void claimLockAction(match.id, false).then((res) => handleLock(res, false));
    }, HEARTBEAT_MS);
    return () => clearInterval(t);
  }, [lock.kind, match.id, handleLock]);

  // ---- actions ------------------------------------------------------------------------------
  const handleResult = React.useCallback(
    (res: ScoreActionResult | undefined, draftKeyToDrop?: number) => {
      if (draftKeyToDrop !== undefined) setDrafts((d) => d.filter((x) => x.key !== draftKeyToDrop));
      if (!res) return;
      if (res.ok) {
        applySnapshot(res.data);
        if (res.message) toast.success(res.message);
        return;
      }
      // Later queued taps were based on a state that did not happen: drop them.
      queue().cancelPending();
      setDrafts([]);
      if (res.data) applySnapshot(res.data, true);
      if (res.conflict) {
        toast.warning(res.error);
        return;
      }
      if (res.rejectedPlayerId) {
        const id = res.rejectedPlayerId;
        setRejected((cur) => new Set(cur).add(id));
      }
      if (isLockError(res.error)) void claim(false);
      toast.error(res.error);
    },
    [applySnapshot, claim],
  );

  const submit = React.useCallback(
    (task: (version: number) => Promise<ScoreActionResult>, draft?: EventDraft) => {
      let key: number | undefined;
      if (draft) {
        key = ++draftKey.current;
        const k = key;
        setDrafts((d) => [...d, { key: k, draft }]);
      }
      setBusy((b) => b + 1);
      void queue()
        .enqueue(async () => {
          const res = await task(versionRef.current);
          handleResult(res, key);
          return res;
        })
        .then((res) => {
          if (res === undefined && key !== undefined) {
            const k = key;
            setDrafts((d) => d.filter((x) => x.key !== k));
          }
        })
        .catch(() => {
          queue().cancelPending();
          setDrafts([]);
          toast.error("Connection problem — the action was not saved. Check your connection and try again.");
          void refreshSnapshot(match.id).then((r) => r.ok && applySnapshot(r.data, true));
        })
        .finally(() => setBusy((b) => b - 1));
    },
    [handleResult, applySnapshot, match.id],
  );

  const onEvent = (draft: EventDraft) => {
    if (!canEdit) return;
    const invalid = validateDraft(match.sportKey, match.config, displayState, draft);
    if (invalid) {
      toast.error(invalid);
      return;
    }
    if (typeof navigator !== "undefined" && "vibrate" in navigator) navigator.vibrate?.(15);
    submit((v) => addEventAction(match.id, v, draft), draft);
  };

  const undo = () => submit((v) => undoAction(match.id, v));

  const refresh = React.useCallback(async () => {
    const r = await refreshSnapshot(match.id);
    if (r.ok) applySnapshot(r.data, true);
  }, [match.id, applySnapshot]);

  // ---- realtime: second devices and lost locks -------------------------------------------
  const onRemote = React.useCallback(
    (row: MatchRowUpdate) => {
      if (row.version > versionRef.current && queue().size === 0) {
        void refreshSnapshot(match.id).then((r) => {
          if (r.ok && r.data.version > versionRef.current) {
            applySnapshot(r.data);
            toast.info("Updated from another device");
          }
        });
      }
      const heldByOther =
        !!row.scoring_lock_user_id &&
        row.scoring_lock_user_id !== permissions.userId &&
        !!row.scoring_lock_expires_at &&
        Date.parse(row.scoring_lock_expires_at) > Date.now();
      if (heldByOther && lock.kind === "mine") {
        toast.warning("Another scorekeeper took over this match");
        void claim(false);
      }
    },
    [match.id, applySnapshot, permissions.userId, lock.kind, claim],
  );
  const onRemoteRef = React.useRef(onRemote);
  React.useEffect(() => {
    onRemoteRef.current = onRemote;
  }, [onRemote]);

  React.useEffect(() => {
    const supabase = createClient();
    const channel = supabase
      .channel(`score-console:${match.id}`)
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "matches", filter: `id=eq.${match.id}` }, (payload) => {
        onRemoteRef.current(payload.new as MatchRowUpdate);
      })
      .subscribe();
    return () => {
      void supabase.removeChannel(channel);
    };
  }, [match.id]);

  // Phone woke up / came back online: catch up.
  React.useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === "visible" && queue().size === 0) void refresh();
    };
    const up = () => {
      setOnline(true);
      void refresh();
    };
    const down = () => setOnline(false);
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("online", up);
    window.addEventListener("offline", down);
    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("online", up);
      window.removeEventListener("offline", down);
    };
  }, [refresh]);

  const done = async () => {
    if (lock.kind === "mine") await releaseLockAction(match.id);
    router.push("/score");
  };

  // ---- render ---------------------------------------------------------------------------------
  const panelProps: PanelProps = {
    match,
    snapshot,
    state: displayState,
    disabled: controlsDisabled,
    skewMs,
    rejected,
    onEvent,
    confirm: setConfirmOpts,
  };
  const describeCtx: DescribeContext = {
    sportKey: match.sportKey,
    sides: match.sides,
    eventTypes: match.eventTypes,
    statColumns: match.statColumns,
    scoringUnit: match.sportKey === "custom" ? ((match.config as { scoringUnit?: string }).scoringUnit ?? "point") : undefined,
  };
  const pending = drafts.length;
  const { Scoreboard, Controls } = ui;
  const venue = [match.courtName, match.venueName].filter(Boolean).join(" · ");
  const officials = match.officials.map((o) => `${o.name} (${o.role || o.kind})`).join(", ");

  return (
    <BrandStyle primary={match.primaryColor} secondary={match.secondaryColor}>
      <div className="flex min-h-dvh flex-col bg-background">
        <div className="sticky top-0 z-30 shadow-sm">
          <header className="border-b bg-card">
            <div className="mx-auto flex h-14 max-w-5xl items-center gap-2 px-2">
              <Button asChild variant="ghost" size="icon" className="size-12 shrink-0" aria-label="Back to my assignments">
                <Link href="/score">
                  <ArrowLeft />
                </Link>
              </Button>
              <div className="min-w-0 flex-1">
                <div className="truncate text-sm font-semibold">
                  {match.sides[0].shortName} vs {match.sides[1].shortName}
                </div>
                <div className="truncate text-xs text-muted-foreground">
                  {match.competitionName} · {match.label}
                </div>
              </div>
              <span className="flex w-5 justify-center" aria-live="polite">
                {busy > 0 ? <Loader2 className="size-4 animate-spin text-muted-foreground" aria-label="Saving" /> : !online ? <Wifi className="size-4 text-destructive" aria-label="Offline" /> : null}
              </span>
              <Badge variant={PHASE_BADGE[phase]} className="hidden shrink-0 sm:inline-flex">
                {PHASE_LABELS[phase]}
              </Badge>
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="ghost" size="icon" className="size-12 shrink-0" aria-label="More actions">
                    <MoreVertical />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="min-w-56">
                  <DropdownMenuLabel>{match.leagueName}</DropdownMenuLabel>
                  <DropdownMenuItem className="min-h-12" disabled={!canEdit} onSelect={undo}>
                    <Undo2 /> Undo last event
                  </DropdownMenuItem>
                  <DropdownMenuItem className="min-h-12" onSelect={() => void refresh()}>
                    <RefreshCw /> Refresh
                  </DropdownMenuItem>
                  {permissions.isStaff && SCORABLE.includes(phase) ? (
                    <>
                      <DropdownMenuSeparator />
                      <DropdownMenuItem className="min-h-12 text-destructive" onSelect={() => setForfeitOpen(true)}>
                        <Flag /> Record forfeit…
                      </DropdownMenuItem>
                    </>
                  ) : null}
                  <DropdownMenuSeparator />
                  <DropdownMenuItem className="min-h-12" onSelect={() => void done()}>
                    <Check /> Done (release lock)
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
              <Button className="hidden h-12 sm:inline-flex" onClick={() => void done()}>
                Done
              </Button>
            </div>
          </header>
          {phase !== "final" && phase !== "forfeit" ? <Scoreboard {...panelProps} /> : null}
          <div className={cn("flex h-7 items-center justify-center gap-2 border-b text-xs font-semibold", phase === "live" ? "bg-live/10" : phase === "awaiting" ? "bg-warning/15" : "bg-muted")}>
            <span className={cn("size-2 rounded-full", phase === "live" ? "animate-pulse bg-live" : phase === "awaiting" ? "bg-warning" : phase === "final" || phase === "forfeit" ? "bg-success" : "bg-muted-foreground")} aria-hidden />
            {PHASE_LABELS[phase]}
            {pending > 0 ? <span className="font-normal text-muted-foreground">· saving…</span> : null}
          </div>
        </div>

        <main className="mx-auto grid w-full max-w-5xl flex-1 content-start gap-4 p-3 pb-24 lg:grid-cols-[minmax(0,1fr)_360px]">
          <div className="grid min-w-0 content-start gap-4">
            {lock.kind === "checking" ? (
              <Alert title="Connecting…">Claiming the scoring lock for this device.</Alert>
            ) : lock.kind === "other" ? (
              <Alert variant="warning" title={`${lock.holder ?? "Another scorekeeper"} is scoring this match`}>
                <p>
                  Their lock {lock.expiresAt ? `expires at ${formatTime(lock.expiresAt, match.timezone)}` : "is active"}. You can watch live; scoring is disabled on this device.
                </p>
                <div className="mt-2 flex flex-wrap gap-2">
                  <Button variant="outline" className="h-12" onClick={() => void claim(false)}>
                    <RefreshCw /> Try again
                  </Button>
                  {permissions.isStaff ? (
                    <Button className="h-12" onClick={() => void claim(true)}>
                      <Lock /> Take over
                    </Button>
                  ) : null}
                </div>
              </Alert>
            ) : null}
            {!permissions.canScore ? <Alert title="Read-only">You can view this match but not score it.</Alert> : null}

            {phase === "closed" ? (
              <Alert title={`This match is ${snapshot.status}`}>It can&apos;t be scored. Contact the organizer if this is wrong.</Alert>
            ) : phase === "final" || phase === "forfeit" ? (
              <FinalResult match={match} snapshot={snapshot} state={displayState} permissions={permissions} onCorrect={() => setCorrectOpen(true)} />
            ) : phase === "awaiting" ? (
              <AwaitingConfirmation
                match={match}
                snapshot={snapshot}
                state={displayState}
                permissions={permissions}
                canEdit={canEdit}
                busy={busy > 0}
                onUndo={undo}
                onReopen={() => submit((v) => reopenAction(match.id, v))}
                onFinalize={() =>
                  setConfirmOpts({
                    title: "Confirm official result?",
                    description:
                      "The result, player stats and bracket progression are committed together. Standings and brackets update only after this confirmation. Corrections afterwards require an organizer.",
                    confirmLabel: "Confirm result",
                    onConfirm: () => submit((v) => finalizeAction(match.id, v)),
                  })
                }
              />
            ) : (
              <Controls {...panelProps} />
            )}

            <div className="text-xs text-muted-foreground">
              {match.sportName}
              {venue ? ` · ${venue}` : ""}
              {officials ? ` · Officials: ${officials}` : ""}
            </div>
          </div>

          <aside className="min-w-0">
            <EventTimeline
              events={snapshot.events}
              segments={displayState.segments}
              ctx={describeCtx}
              pending={pending}
              canEdit={canEdit}
              onUndo={undo}
              onVoid={setVoidTarget}
            />
          </aside>
        </main>
      </div>

      <ConfirmDialog options={confirmOpts} onClose={() => setConfirmOpts(null)} />
      <ReasonDialog
        open={!!voidTarget}
        title="Void this event?"
        description="The event stays in the log (struck through) and the score is recomputed."
        confirmLabel="Void event"
        onClose={() => setVoidTarget(null)}
        onSubmit={(reason) => {
          const target = voidTarget;
          setVoidTarget(null);
          if (target) submit((v) => voidEventAction(match.id, v, target.id, reason));
        }}
      />
      <ForfeitDialog
        open={forfeitOpen}
        sides={match.sides}
        onClose={() => setForfeitOpen(false)}
        onSubmit={(side, reason) => {
          setForfeitOpen(false);
          submit((v) => forfeitAction(match.id, v, side, reason));
        }}
      />
      {correctOpen ? (
        <CorrectionDialog
          open
          sides={match.sides}
          result={snapshot.result}
          hasSecondary={match.hasSecondaryScore}
          scoreLabel={match.sportKey === "basketball" || match.sportKey === "custom" ? "score" : match.sportKey === "volleyball" ? "sets" : "games"}
          onClose={() => setCorrectOpen(false)}
          onSubmit={(input) => {
            setCorrectOpen(false);
            submit((v) => correctResultAction(match.id, v, input));
          }}
        />
      ) : null}
    </BrandStyle>
  );
}
